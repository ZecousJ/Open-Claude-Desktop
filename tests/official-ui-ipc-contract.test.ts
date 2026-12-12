import "./support/electron-esm-mock.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {
  ALWAYS_KEEP_PRELOAD_EIPC_DOMAINS,
  SUPPORTED_PRELOAD_EIPC_OPS,
  UNANSWERED_PRELOAD_EIPC_OPS,
} from "../scripts/official-ui-host-ipc-manifest.mjs";

const root = path.resolve("build/official-ui");
const contract = path.join(root, "data/native-ipc-contract.json");
const location = new URL("http://localhost:43123/new");

function loadPreload(
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>,
  sendSync: (channel: string) => unknown,
) {
  const exposed: Record<string, Record<string, Record<string, Function>>> = {};
  const electron = {
    webFrame: { routingId: 1, top: { routingId: 1 } },
    ipcRenderer: Object.assign(new EventEmitter(), { invoke, sendSync }),
    contextBridge: {
      exposeInMainWorld(name: string, value: typeof exposed[string]) {
        exposed[name] = value;
      },
      executeInMainWorld() {},
    },
    sharedTexture: { setSharedTextureReceiver() {} },
  };
  const window = { location, origin: location.origin, addEventListener() {}, removeEventListener() {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, "host/official-preload.cjs"), "utf8"), {
    require: () => electron,
    window: Object.assign(window, { self: window, top: window }),
    document: { hasFocus: () => true, addEventListener() {} },
    process: { isMainFrame: true, argv: ["--app-page-origin=" + location.origin], platform: process.platform, versions: {} },
    location, URL, performance, TextDecoder, TextEncoder, setTimeout() {},
  });
  return exposed;
}

test("the packaged preload and the desktop native host agree on callable operations", {
  skip: !fs.existsSync(contract) && "build/official-ui is not assembled",
}, async (t) => {
  const { createNativeHost } = await import("../electron/official-ui/native/index");
  const { app, BrowserWindow, ipcMain } = await import("electron");
  const handlers = new Map<string, Parameters<typeof ipcMain.handle>[1]>();
  t.mock.method(ipcMain, "handle", (channel: string, fn: Parameters<typeof ipcMain.handle>[1]) => {
    handlers.set(channel, fn);
  });
  const sync = new Map<string, (event: Electron.IpcMainEvent) => void>();
  t.mock.method(ipcMain, "on", (channel: string, fn: (event: Electron.IpcMainEvent) => void) => {
    sync.set(channel, fn);
    return ipcMain;
  });
  let zoom = 1.25;
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: { url: location.href }, getZoomFactor: () => zoom, send() {}, isDestroyed: () => false,
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
  });
  const caller = Object.assign(new EventEmitter(), {
    id: 1, isDestroyed: () => false, isFocused: () => true, webContents: contents,
    isMinimized: () => false, isFullScreen: () => false, close() {}, focus() {}, show() {},
  });
  t.mock.method(BrowserWindow, "fromWebContents", (sender: unknown) => sender === contents ? caller : null);

  const state = fs.mkdtempSync(path.join(os.tmpdir(), "ipc-contract-"));
  t.after(() => fs.rmSync(state, { recursive: true, force: true }));
  t.mock.method(app, "getPath", () => state);
  const quota = {
    state: () => ({ seq: 1, hostOwns: true, windows: [] }),
    subscribe: () => () => {},
    attend: t.mock.fn(),
    arm: t.mock.fn(),
    hold: t.mock.fn(),
    setHeldMaySave: t.mock.fn(),
    setHeldMessages: t.mock.fn(),
    takeHeldMessages: t.mock.fn(() => []),
    release: t.mock.fn(),
  };
  const native = createNativeHost(location.origin, {
    root,
    appVersion: "0.0.0",
    account: () => ({ id: "acct", email: "u@example.com", name: "User" }),
    sessionIdentity: () => "identity",
    stateDirectory: () => state,
    isCurrent: () => true,
    settings: () => ({ providers: [{ id: "p", model: "m", models: ["m"] }], activeProviderId: "p" }),
    log: () => {},
    onEvent: () => () => {},
    call: async () => ({}),
    localCall: async () => ({ approvals: [], schedules: [], hosts: [] }),
    localListConversations: async () => [],
    localLoadConversation: async () => undefined,
    codeLimitAutoResume: quota,
  } as never, {}, {
    availability: () => ({ transcription: false, maxTranscriptionBytes: null, maxSeconds: null }),
    credential: () => null,
  }, {
    showNotification() {}, supportsNotificationActions: () => false, setProjectPromptsWaiting() {},
  }, {
    mainWindow: () => undefined, sessions: () => undefined, commands: () => undefined,
  }, {
    resetZoom: () => { zoom = 1; },
  });
  t.after(() => native.dispose());
  native.host.attach(caller as never);
  const exposed = loadPreload(async (channel, ...args) => {
    if (channel === "artifact-window-open-gate:state") return { active: false };
    const handler = handlers.get(channel);
    assert.ok(handler, channel);
    return handler({ sender: contents, senderFrame: contents.mainFrame } as never, ...args);
  }, channel => {
    const handler = sync.get(channel);
    assert.ok(handler, channel);
    const event = { sender: contents, senderFrame: contents.mainFrame, returnValue: undefined };
    handler(event as never);
    return event.returnValue;
  });

  await t.test("host answers and exposed methods match in both directions", () => {
    const { invokes } = JSON.parse(fs.readFileSync(contract, "utf8"));
    const missing: string[] = [], unsupported: string[] = [], mismatched: string[] = [];
    for (const { channel } of invokes) {
      const [, namespace, domain, method] = channel.split("_$_");
      if (domain === "WindowManager" || method.includes("_$store$_")) continue;
      const op = domain + "." + method;
      const kept = !UNANSWERED_PRELOAD_EIPC_OPS.has(op) &&
        (ALWAYS_KEEP_PRELOAD_EIPC_DOMAINS.has(domain) || SUPPORTED_PRELOAD_EIPC_OPS.has(op));
      let answered = native.host.has(op);
      if (!answered) {
        try {
          native.host.fallback!(op, []);
          answered = true;
        } catch (error) {
          if (!(error instanceof Error && error.message.startsWith("Native host adapter is not configured:"))) throw error;
        }
      }
      if (answered && !kept) missing.push(op);
      if (!answered && kept) unsupported.push(op);
      // Internal preload transports and the standalone artifact window have no main-world binding.
      if (["BuddyBleTransport", "RendererMemoryReporter", "LeanReloadQuery", "ArtifactAppPage"].includes(domain)) continue;
      const callable = typeof exposed[namespace]?.[domain]?.[method] === "function";
      if (callable !== kept) mismatched.push(op);
    }
    assert.deepEqual(missing, [], "registered host methods pruned from the preload");
    assert.deepEqual(unsupported, [], "preload methods without a host answer");
    assert.deepEqual(mismatched, [], "packaged page bindings disagree with the preload manifest");
  });

  await t.test("the browser toolbar and settings see the same unavailable extension service", async () => {
    const { PaneExtensions: pane } = exposed["claude.paneExtensions"];
    const extensionId = "a".repeat(32);
    const previewId = "preview-local_00000000-0000-4000-8000-000000000001";
    const target = { x: 0, y: 0, width: 24, height: 24 };
    await pane.setShowsExtensionTabs(true);
    assert.deepEqual(await pane.getPaneExtensions(previewId), { available: false });
    assert.equal(await pane.activatePaneExtension({ previewId, extensionId, target }), false);
    assert.equal(await pane.setPaneExtensionPinned({ extensionId, pinned: true }), false);
    assert.equal(await pane.removePaneExtension({ previewId, extensionId }), false);
    assert.equal(await pane.choosePaneExtensionMenuItem({ previewId, extensionId, itemId: "item", target }), false);
    assert.equal(await pane.openPaneExtensionOptions({ previewId, extensionId, target }), false);
    assert.deepEqual(await pane.getInstalledExtensions(), { available: false });
    assert.deepEqual(await pane.checkForExtensionUpdates(), { completed: false });
    assert.equal(await pane.setInstalledExtensionEnabled({ extensionId, enabled: true }), "refused");
    assert.equal(await pane.removeInstalledExtension({ extensionId }), "refused");
    assert.equal(await pane.dismissDisabledNotice({ extensionId }), false);
    assert.equal(await pane.answerExtensionAdd({ requestId: "absent", add: true }), "stale");
  });

  await t.test("desktop tools never imply permission to run Science VM plugins", async () => {
    const { PlacedPlugins, PluginResources } = exposed["claude.pluginResources"];
    const plugin = "claude-science@claude-science";
    assert.deepEqual(await PlacedPlugins.list(), []);
    assert.equal(await PlacedPlugins.setAllowed(plugin, true), "refused");
    assert.deepEqual(await PluginResources.readResource({
      chatUuid: "00000000-0000-4000-8000-000000000001", server: plugin, uri: "resource://conversation",
    }), { outcome: "stop" });
    assert.deepEqual(await PlacedPlugins.list(), []);
  });

  await t.test("desktop startup and sign-in fallback agree that custom deployment is inactive", async () => {
    const setup = exposed["claude.settings"].Custom3pSetup;
    const store = setup.bootstrapStateStore as unknown as {
      getState(): Promise<{ login: unknown }>;
      getStateSync(): unknown;
    };
    const bootstrap = await store.getState();
    assert.deepEqual(store.getStateSync(), bootstrap);
    assert.deepEqual(bootstrap.login, {
      enabled: false,
      source: { type: "none", remote: false },
      thirdPartyConfigured: false,
      thirdPartyCanRun: false,
      needsInteractiveAuth: false,
      hybrid: false,
      apiSignInAllowed: false,
    });
    assert.deepEqual(await setup.getLoginDesktop3pStatus(), bootstrap.login);
    assert.equal(await setup.getConfigHealth(), null);
  });

  await t.test("zoom reset applies through the calling window", async () => {
    const { WindowState } = exposed["claude.web"];
    assert.equal(await WindowState.getZoomFactor(), 1.25);
    await WindowState.resetZoom();
    assert.equal(await WindowState.getZoomFactor(), 1);
  });

  await t.test("only work lost by this reload or quit prompts the user", async () => {
    const { WindowControl } = exposed["claude.web"];
    const { unsavedWorkDialog } = await import("../electron/official-ui/native/unsaved-work");
    const warning = (action: "reload" | "quit") => unsavedWorkDialog([caller as never], action, text => text);
    await WindowControl.reportUnsavedWork(true, false, true);
    assert.equal(warning("reload"), undefined);
    assert.equal(warning("quit"), undefined);
    await WindowControl.reportUnsavedWork(true, true, false);
    await WindowControl.reportUnsavedWorkItems([
      { kind: "other", name: "Document", keptAtReload: false },
      { kind: "other", name: "Draft", keptAtReload: true },
    ]);
    assert.match(warning("reload")!.detail!, /Document/);
    assert.doesNotMatch(warning("reload")!.detail!, /Draft/);
    assert.match(warning("quit")!.detail!, /Draft/);
    assert.equal(warning("quit")!.defaultId, warning("quit")!.cancelId);
    assert.equal(unsavedWorkDialog([{} as never], "quit", String), undefined);
    await WindowControl.reportUnsavedWork(false);
    assert.equal(warning("reload"), undefined);
    await WindowControl.reportUnsavedWork(true, true);
    contents.emit("did-start-navigation", {}, location.href, false, true);
    assert.equal(warning("quit"), undefined);
  });

  await t.test("Code can opt out of automatic resume and report pending drafts until navigation", async () => {
    const { LimitAutoResume } = exposed["claude.web"];
    const session = "local_00000000-0000-4000-8000-000000000001";
    assert.deepEqual(await LimitAutoResume.getLimitAutoResumeState(), quota.state());
    assert.deepEqual(quota.attend.mock.calls[0].arguments, [caller]);
    await LimitAutoResume.setLimitAutoResumeArmed(session, false);
    assert.deepEqual(quota.arm.mock.calls[0].arguments, [session, false]);
    await LimitAutoResume.setLimitAutoResumeHeldSessions([session]);
    assert.deepEqual(quota.hold.mock.calls[0].arguments, [caller, [session]]);
    const { organizationUuid } = await import("../electron/official-ui/api/context");
    const entry = {
      sessionId: session, uuid: "11111111-2222-4333-8444-555555555555",
      text: "Follow up", pageState: JSON.stringify({ lane: "live" }),
    };
    await assert.rejects(LimitAutoResume.setLimitHeldMaySave(organizationUuid("foreign"), true));
    await LimitAutoResume.setLimitHeldMaySave(organizationUuid("acct"), true);
    assert.deepEqual(quota.setHeldMaySave.mock.calls[0].arguments, [true]);
    await LimitAutoResume.setLimitHeldMessages(session, [entry]);
    assert.deepEqual(quota.setHeldMessages.mock.calls[0].arguments, [caller, session, [entry]]);
    assert.deepEqual(await LimitAutoResume.takeLimitHeldMessages(), []);
    assert.deepEqual(quota.takeHeldMessages.mock.calls[0].arguments, [caller]);
    contents.emit("did-navigate", {}, location.href);
    assert.deepEqual(quota.release.mock.calls[0].arguments, [caller]);
    await LimitAutoResume.takeLimitHeldMessages();
    assert.equal(quota.attend.mock.callCount(), 2);
    assert.deepEqual(quota.takeHeldMessages.mock.calls[1].arguments, [caller]);
    contents.emit("did-navigate", {}, location.href);
    assert.equal(quota.release.mock.callCount(), 2);
  });
});

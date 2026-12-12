import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import type http from "node:http";
import { createRequire, registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const REPO = process.cwd();
const OFFICIAL_ROOT = path.join(REPO, "build/official-ui");
const ASSETS_DIR = path.join(OFFICIAL_ROOT, "ui/assets/v1");

const sentSyncIpc: Array<{ channel: string; payload: unknown }> = [];
const invokeHandlers = new Map<string, Function>();
const onHandlers = new Map<string, Function[]>();
const openedExternal: string[] = [];
const openedPaths: string[] = [];
const owners = new Map<object, any>();

const previewIpc = new EventEmitter();
const previewWins: any[] = [];
const previewChannels: any[] = [];

class PreviewPort extends EventEmitter {
  closed = false;
  sent: any[] = [];
  start() {}
  close() {
    this.closed = true;
  }
  postMessage(x: any) {
    this.sent.push(x);
  }
}

class MockBrowserWindow extends EventEmitter {
  destroyed = false;
  shown = false;
  id: number;
  options: any;
  webContents: any;
  constructor(options: any = {}) {
    super();
    this.id = previewWins.length + 100;
    this.options = options;
    this.webContents = Object.assign(new EventEmitter(), {
      id: this.id,
      isDestroyed: () => this.destroyed,
      getZoomFactor: () => 1,
      getURL: () => this.webContents.mainFrame.url,
      mainFrame: {
        url: "http://localhost:43123/new",
        routingId: 1,
        processId: 1,
        parent: null,
        frames: [] as any[],
      },
      setWindowOpenHandler() {},
      send() {},
      loadURL: async (u: string) => {
        this.webContents.mainFrame.url = u;
      },
      postMessage: (name: string, value: any, ports: any[]) => {
        this.webContents.transfer = { name, value, ports };
      },
    });
    owners.set(this.webContents, this);
    previewWins.push(this);
  }
  isDestroyed() {
    return this.destroyed;
  }
  isFocused() {
    return true;
  }
  isMaximized() {
    return false;
  }
  isFullScreen() {
    return false;
  }
  isMinimized() {
    return false;
  }
  isVisible() {
    return true;
  }
  destroy() {
    this.destroyed = true;
    this.emit("closed");
  }
  close() {
    this.destroy();
  }
  focus() {}
  restore() {}
  show() {
    this.shown = true;
  }
  async loadURL(url: string) {
    const sessionObj = this.options.webPreferences?.session;
    if (sessionObj?.webRequest?.before) {
      sessionObj.webRequest.before(
        { webContentsId: this.webContents.id, resourceType: "mainFrame", url },
        () => {},
      );
    }
    this.webContents.mainFrame.url = url;
    setImmediate(() => {
      const nonce = "a".repeat(64);
      previewIpc.emit(
        "claudex-static-preview-ready",
        { sender: this.webContents, senderFrame: this.webContents.mainFrame },
        { nonce },
      );
      previewChannels.at(-1)!.port1.emit("message", { data: { type: "ack", nonce } });
    });
  }
}
(MockBrowserWindow as any).fromWebContents = (wc: object) => owners.get(wc) ?? null;
(MockBrowserWindow as any).getAllWindows = () => previewWins;
(MockBrowserWindow as any).getFocusedWindow = () => previewWins[0] ?? null;

const mockElectron: Record<string, any> = {
  BrowserWindow: MockBrowserWindow,
  WebContentsView: class extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      send() {},
      loadURL: async () => {},
      close() {},
      isDestroyed: () => false,
    });
  },
  contextBridge: {
    executeInMainWorld(spec: { func?: Function; args?: unknown[] }) {
      spec.func?.(...(spec.args ?? []));
    },
    exposeInMainWorld(key: string, val: unknown) {
      if ((globalThis as any).window) {
        (globalThis as any).window[key] = val;
      }
    },
  },
  ipcRenderer: {
    send(channel: string, payload: unknown) {
      sentSyncIpc.push({ channel, payload });
    },
    sendSync(channel: string, payload: unknown) {
      sentSyncIpc.push({ channel, payload });
      const fns = onHandlers.get(channel) ?? [];
      const ev: any = {
        returnValue: undefined,
        sender: activeMockWindow?.webContents,
        senderFrame: activeMockWindow?.webContents?.mainFrame,
      };
      for (const fn of fns) fn(ev, payload);
      return ev.returnValue;
    },
    invoke: async () => ({}),
    on() {},
    removeListener() {},
  },
  sharedTexture: {
    setSharedTextureReceiver() {},
  },
  webFrame: {
    frameToken: "top-frame-token",
    routingId: 1,
    top: { frameToken: "top-frame-token", routingId: 1 },
  },
  webUtils: {
    getPathForFile(file: { name: string }) {
      return file?.name ? path.join(tmpWorkspace, file.name) : "";
    },
  },
  ipcMain: {
    handle(ch: string, fn: Function) {
      invokeHandlers.set(ch, fn);
    },
    removeHandler(ch: string) {
      invokeHandlers.delete(ch);
    },
    on(ch: string, fn: any) {
      const list = onHandlers.get(ch) ?? [];
      list.push(fn);
      onHandlers.set(ch, list);
      previewIpc.on(ch, fn);
    },
    removeListener(ch: string, fn: any) {
      const list = (onHandlers.get(ch) ?? []).filter((f) => f !== fn);
      onHandlers.set(ch, list);
      previewIpc.removeListener(ch, fn);
    },
  },
  MessageChannelMain: class {
    port1 = new PreviewPort();
    port2 = new PreviewPort();
    constructor() {
      previewChannels.push(this);
    }
  },
  app: Object.assign(new EventEmitter(), {
    getVersion: () => "0.0.88",
    isPackaged: false,
    getPath: () => tmpWorkspace,
    getAppPath: () => REPO,
    getLocale: () => "en-US",
    getAppMetrics: () => [],
  }),
  dialog: {
    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    showMessageBox: async () => ({ response: 0 }),
  },
  Menu: { getApplicationMenu: () => null, buildFromTemplate: () => ({ popup() {} }) },
  nativeTheme: Object.assign(new EventEmitter(), {
    shouldUseDarkColors: false,
    shouldUseHighContrastColors: false,
    themeSource: "system",
  }),
  powerMonitor: Object.assign(new EventEmitter(), {
    getSystemIdleTime: () => 0,
    isOnBatteryPower: () => false,
  }),
  powerSaveBlocker: { start: () => 1, stop() {}, isStarted: () => false },
  screen: {
    getPrimaryDisplay: () => ({
      workArea: { x: 0, y: 0, width: 1440, height: 900 },
      workAreaSize: { width: 1440, height: 900 },
      scaleFactor: 2,
    }),
    getAllDisplays: () => [],
  },
  shell: {
    openExternal: async (u: string) => {
      openedExternal.push(u);
    },
    openPath: async (p: string) => {
      openedPaths.push(p);
      return "";
    },
    showItemInFolder() {},
  },
  systemPreferences: {
    getMediaAccessStatus: () => "granted",
    isTrustedAccessibilityClient: () => true,
  },
  clipboard: { readText: () => "", writeText() {} },
  session: {
    fromPartition: (partition: string) =>
      Object.assign(new EventEmitter(), {
        partition,
        protocol: { handle() {} },
        setPermissionRequestHandler() {},
        setPermissionCheckHandler() {},
        webRequest: {
          before: undefined as any,
          onBeforeRequest(fn: any) {
            this.before = fn;
          },
          onHeadersReceived() {},
        },
      }),
  },
  net: { fetch },
};

import { pathToFileURL } from "node:url";

const tmpWorkspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "verify-track-a-")));
let activeMockWindow: any = null;

(globalThis as any).__verifyTrackAElectron = mockElectron;
const mockElectronPath = path.join(tmpWorkspace, "mock-electron.mjs");
fs.writeFileSync(
  mockElectronPath,
  Object.keys(mockElectron)
    .map((k) => `export const ${k} = globalThis.__verifyTrackAElectron.${k};`)
    .join("\n") + "\nexport default globalThis.__verifyTrackAElectron;\n",
);
const mockElectronUrl = pathToFileURL(mockElectronPath).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "electron" || specifier === "electron/renderer") {
      return {
        shortCircuit: true,
        url: mockElectronUrl,
      };
    }
    return next(specifier, context);
  },
});

try {
  const origin = "http://localhost:43123";
  const authorizedDir = path.join(tmpWorkspace, "authorized");
  const outsideDir = path.join(tmpWorkspace, "outside");
  fs.mkdirSync(authorizedDir, { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });
  fs.writeFileSync(path.join(authorizedDir, "CLAUDE.md"), "# Initial\n");
  fs.writeFileSync(path.join(authorizedDir, "notes.txt"), "hello world\n");
  fs.writeFileSync(path.join(outsideDir, "secret.txt"), "top secret\n");
  fs.writeFileSync(path.join(tmpWorkspace, "report.pdf"), "%PDF-1.4\n");
  // Minimal valid zip header for .dxt drop check
  const dxtPath = path.join(tmpWorkspace, "demo-server.dxt");
  fs.writeFileSync(dxtPath, Buffer.from("504b0506" + "00".repeat(18), "hex"));

  const { createNativeHost } = await import(path.join(REPO, "electron/official-ui/native/index.ts"));
  const { createApiAdapter } = await import(path.join(REPO, "electron/official-ui/api/index.ts"));
  const { organizationUuid } = await import(path.join(REPO, "electron/official-ui/api/context.ts"));
  const { createRunnerOfficialAdapter } = await import(path.join(REPO, "runner/src/official-ui-adapter.ts"));
  const {
    AttachmentSelectionGrants,
    attachmentSelectionRoute,
    verifyAttachmentSelectionFrame,
  } = await import(path.join(REPO, "electron/official-ui/native/attachment-selection-grants.ts"));
  const {
    isOwnedFrameArtifact,
    officialDesignArtifactRoute,
    officialSlidesType,
    officialWhiteboardType,
  } = await import(path.join(REPO, "shared/official-design-artifacts.ts"));
  const { rewriteRendererReferences } = await import(
    path.join(REPO, "electron/ui-pack/official-renderer.ts")
  );
  const { cookieName, startOfficialUiServer } = await import(
    path.join(REPO, "electron/official-ui/server.ts")
  );
  const { openStaticArtifactPreview } = await import(
    path.join(REPO, "electron/official-ui/preview/static-session.ts")
  );
  const { artifactNoteKey } = await import(path.join(REPO, "shared/artifact-notes.ts"));

  // =========================================================================
  // 1. Preload pruning, DesignSystems xe() on localhost, legacy.ts & native ops
  // =========================================================================
  const scheduleListeners: Array<(ev: any) => void> = [];
  const sharedSchedules: any[] = [
    {
      id: "code-local-1",
      name: "Nightly Code Lint",
      prompt: "npm run lint",
      mode: "code",
      model: "gpt-5.4",
      cwd: authorizedDir,
      frequency: "daily",
      enabled: true,
      nextRunAt: 1765000000000,
      createdAt: 1764000000000,
    },
    {
      id: "cowork-local-valid",
      name: "Morning Briefing",
      prompt: "Summarize news",
      mode: "cowork",
      model: "gpt-5.4",
      cwd: authorizedDir,
      frequency: "daily",
      enabled: true,
      nextRunAt: 1765000000000,
      createdAt: 1764000000000,
    },
    {
      id: "cowork-manual-poison",
      name: "Manual Deck",
      prompt: "Generate weekly deck",
      mode: "cowork",
      model: "gpt-5.4",
      frequency: "weekly",
      repeat: { kind: "manual" },
      enabled: false,
      nextRunAt: 1765000000000,
      createdAt: 1764000000000,
    },
  ];
  const localConversations = new Map<string, any>([
    ["codeA", { id: "codeA", mode: "code", cwd: path.join(tmpWorkspace, "repoA"), environment: { kind: "local" }, turns: [] }],
    ["codeB", { id: "codeB", mode: "code", cwd: path.join(tmpWorkspace, "repoB"), environment: { kind: "local" }, turns: [] }],
    ["coworkC", { id: "coworkC", mode: "cowork", cwd: authorizedDir, environment: { kind: "local" }, turns: [] }],
  ]);

  let emptyChatResearchPassed: boolean | undefined;
  const nativeCtx: any = {
    root: OFFICIAL_ROOT,
    appVersion: "0.0.88",
    account: () => ({ id: "acct-1", email: "dev@example.com", name: "Dev" }),
    sessionIdentity: () => "sess-1",
    stateDirectory: () => tmpWorkspace,
    isCurrent: () => true,
    settings: () => ({
      theme: "light",
      activeProviderId: "p1",
      providers: [{ id: "p1", model: "gpt-5.4", models: ["gpt-5.4"] }],
      coworkTrustedFolders: [authorizedDir],
      mcpServers: {},
    }),
    updateSettings: async () => ({}),
    onEvent: (fn: (ev: any) => void) => {
      scheduleListeners.push(fn);
      return () => {};
    },
    onAccountDeactivating: () => () => {},
    log() {},
    createEmptyChat: async (input: any) => {
      emptyChatResearchPassed = input.research;
      return {
        id: input.id,
        mode: "chat",
        title: input.name || "New chat",
        providerId: "p1",
        model: "gpt-5.4",
        research: Boolean(input.research),
        pinned: false,
        archived: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        turns: [],
      };
    },
    call: async (method: string, arg: any) => {
      if (method === "listPlugins") return { plugins: [], marketplaces: [], loadErrors: [] };
      if (method === "officialMarketplaceState") return { marketplaces: [], available: [], installed: [] };
      if (method === "mcpServers") return { servers: [] };
      if (method === "desktopExtensions") return { extensions: [] };
      if (method === "mentionFiles") {
        return [{ path: `from-${path.basename(arg.folder)}.txt`, kind: "file" }];
      }
      if (method === "searchSessionContent") {
        return { matches: [{ file: `match-${path.basename(arg.folder)}.ts`, line: 1, text: arg.query }], patternRefused: false };
      }
      if (method === "gitBranchSwitchCheck") return "clear";
      return {};
    },
    localLoadConversation: async (id: string) => localConversations.get(id),
    localListConversations: async () => [...localConversations.values()],
    localCall: async (method: string, arg: any) => {
      if (method === "officialCodeRoutineSnapshot" || method === "listSchedules") {
        return sharedSchedules;
      }
      if (method === "officialCodeRoutinePolicy") return true;
      if (method === "deleteSchedule") {
        const idx = sharedSchedules.findIndex((s) => s.id === arg);
        if (idx >= 0) sharedSchedules.splice(idx, 1);
        return true;
      }
      if (method === "removeRoutineApproval") return true;
      if (method === "saveSchedule") {
        const created = {
          id: "cowork-created-1",
          ...arg,
          createdAt: 1764000000000,
        };
        sharedSchedules.push(created);
        return created;
      }
      if (method === "searchProjectFiles") {
        return {
          matches: [
            {
              path: `notes-${path.basename(arg.cwd ?? arg.folder)}.txt`,
              line: 1,
              column: 1,
              preview: "hello world",
            },
          ],
          truncated: false,
          patternRefused: false,
        };
      }
      if (method === "browserState") {
        return { version: 1, tabs: [{ id: "t1", url: "about:blank", title: "" }], activeTabId: "t1", devServers: [], toolsAvailable: false };
      }
      return null;
    },
    listConversations: async () => [],
    loadConversation: async () => undefined,
    snapshot: async () => ({ projects: [], conversations: [] }),
    modelCatalog: async () => ({ items: [{ id: "gpt-5.4" }] }),
    ratings: () => ({}),
  };

  const createdNative = createNativeHost(origin, nativeCtx, {
    desktopHome: { status: "supported" },
    trustedFolders: { status: "supported" },
  });
  const win1: any = new MockBrowserWindow();
  const win2: any = new MockBrowserWindow();
  activeMockWindow = win1;
  createdNative.host.attach(win1, { origin, current: () => true } as any);
  createdNative.host.attach(win2, { origin, current: () => true } as any);
  (createdNative.host as any).caller = win1;

  // Audit legacy.ts verb-regex wildcards: MUST be 0!
  const legacySrc = fs.readFileSync(path.join(REPO, "electron/official-ui/native/legacy.ts"), "utf8");
  let verbWildcards = 0;
  for (const entry of (createdNative.host as any).channels as Array<{ channel: string; op: string }>) {
    if (entry.channel.includes("_$_electron_window_$_WindowManager_$_")) continue;
    if (createdNative.host.has(entry.op)) continue;
    const [domain, ...rest] = entry.op.split(".");
    const rawMethod = rest.join(".");
    const explicitlyNamed =
      legacySrc.includes(`"${entry.op}"`) ||
      legacySrc.includes(`${domain}_$_${rawMethod}`) ||
      entry.op.startsWith("WindowControl.report") ||
      entry.op.startsWith("Buddy.");
    try {
      await (createdNative.host as any).dispatch(entry.op, []);
      if (!explicitlyNamed && !entry.op.includes("_$store$_getState")) {
        verbWildcards++;
      }
    } catch {
      // Unconfigured ops now throw clean NativeHost not-configured error instead of silent undefined!
    }
  }
  assert.equal(verbWildcards, 0, "Zero legacy.ts verb-regex undefined wildcards remain");

  // Execute official-preload.cjs inside JSDOM on http://localhost:43123/new to verify xe() DesignSystems + pruned methods!
  const preloadDom = new JSDOM("<!doctype html><html><body></body></html>", { url: `${origin}/new` });
  (preloadDom.window.location as any).ancestorOrigins = [origin];
  (preloadDom.window as any).performance.mark ??= () => {};
  const prevWin = (globalThis as any).window;
  const prevDoc = (globalThis as any).document;
  const prevLoc = (globalThis as any).location;
  const prevMainFrame = (process as any).isMainFrame;
  const prevArgvLen = process.argv.length;
  (globalThis as any).window = preloadDom.window;
  (globalThis as any).document = preloadDom.window.document;
  (globalThis as any).location = preloadDom.window.location;
  (process as any).isMainFrame = true;
  process.argv.push(`--app-page-origin=${origin}`);
  try {
    const preloadCode = fs.readFileSync(path.join(OFFICIAL_ROOT, "host/official-preload.cjs"), "utf8");
    const preloadModule = { exports: {} };
    const localReq = createRequire(path.join(OFFICIAL_ROOT, "host/official-preload.cjs"));
    const fn = new Function("exports", "require", "module", "__filename", "__dirname", preloadCode);
    fn(
      preloadModule.exports,
      (id: string) => (id === "electron" || id === "electron/renderer" ? mockElectron : localReq(id)),
      preloadModule,
      path.join(OFFICIAL_ROOT, "host/official-preload.cjs"),
      path.join(OFFICIAL_ROOT, "host"),
    );
    const claudeSettings = (preloadDom.window as any)["claude.settings"];
    const claudeWeb = (preloadDom.window as any)["claude.web"];
    assert.ok(claudeSettings?.DesignSystems, "DesignSystems exposed on window['claude.settings'] on http://localhost");
    assert.ok(claudeSettings?.ClaudeAiImport, "ClaudeAiImport exposed on window['claude.settings'] on http://localhost");
    assert.equal(typeof claudeWeb?.CustomPlugins?.updatePlugin, "undefined", "Unimplemented CustomPlugins.updatePlugin pruned from preload");
    assert.equal(typeof claudeWeb?.CustomPlugins?.listRemotePluginsPage, "undefined", "Unimplemented CustomPlugins.listRemotePluginsPage pruned from preload");
    assert.equal(typeof claudeWeb?.CoworkStorage?.getUsage, "undefined", "Unimplemented CoworkStorage.getUsage pruned from preload");
    assert.equal(typeof claudeWeb?.LocalSessions?.updatePrBody, "undefined", "Unimplemented LocalSessions.updatePrBody pruned from preload");
    assert.equal(typeof claudeWeb?.Resources?.searchContents, "function", "Resources.searchContents exposed");
    assert.equal(typeof claudeWeb?.FileSystem?.writeLocalFile, "function", "FileSystem.writeLocalFile exposed");
    assert.equal(typeof claudeWeb?.FileSystem?.listFilesInFolder, "function", "FileSystem.listFilesInFolder exposed");
    assert.equal(typeof claudeWeb?.LocalAgentModeSessions?.browseAndAddTrustedFolder, "function", "Track B LocalAgentModeSessions.browseAndAddTrustedFolder preserved");
    assert.equal(typeof claudeWeb?.LocalAgentModeSessions?.canStartDraftAhead, "function", "Track B LocalAgentModeSessions.canStartDraftAhead preserved");
    assert.equal(typeof claudeWeb?.LocalSessions?.checkBranchSwitch, "function", "LocalSessions.checkBranchSwitch exposed");
    assert.equal(typeof claudeWeb?.ClaudeVM?.checkVirtualMachinePlatform, "function", "Track B ClaudeVM.checkVirtualMachinePlatform preserved");
    assert.equal(typeof claudeSettings?.Startup?.isStartupOnLoginEnabled, "function", "Startup domain preserved");
    assert.equal(typeof (preloadDom.window as any)["claude.hybrid"]?.DesktopIntl?.getInitialLocale, "function", "DesktopIntl domain preserved");
    assert.equal(typeof claudeWeb?.WindowControl?.show, "function", "WindowControl domain preserved");
  } finally {
    process.argv.length = prevArgvLen;
    (globalThis as any).window = prevWin;
    (globalThis as any).document = prevDoc;
    (globalThis as any).location = prevLoc;
    (process as any).isMainFrame = prevMainFrame;
  }

  // =========================================================================
  // 2. Schedules, Resources, FileSystem & Native Handlers
  // =========================================================================
  const dispatch = (op: string, args: unknown[] = []) => (createdNative.host as any).dispatch(op, args);
  const coworkTasks = await dispatch("CoworkScheduledTasks.getAllScheduledTasks");
  assert.equal(coworkTasks.length, 1, "Manual routine filtered cleanly from CoworkScheduledTasks.getAllScheduledTasks");
  assert.equal(coworkTasks[0].id, "cowork-local-valid");

  const fileContent = await dispatch("CoworkScheduledTasks.getScheduledTaskFileContent", ["cowork-local-valid"]);
  assert.equal(typeof fileContent, "string");
  assert.ok(fileContent.includes("Summarize news"));

  const createdTask = await dispatch("CoworkScheduledTasks.createScheduledTask", [
    { name: "Daily Sync", prompt: "Check PRs", cronExpression: "0 9 * * *" },
  ]);
  assert.equal(createdTask.id, "cowork-created-1");
  assert.deepEqual(await dispatch("CoworkScheduledTasks.getWatcherHistory", ["cowork-local-valid"]), []);
  assert.equal(
    await dispatch("CoworkScheduledTasks.removeApprovedPermission", ["cowork-local-valid", "Bash", "npm test"]),
    false,
  );
  await dispatch("CoworkScheduledTasks.updateScheduledTaskStatus", ["cowork-created-1", "deleted", false]);

  const emittedEvents: Array<{ domain: string; event: string }> = [];
  const origEmit = createdNative.host.emit.bind(createdNative.host);
  createdNative.host.emit = ((domain: string, event: string, payload?: unknown) => {
    emittedEvents.push({ domain, event });
    return origEmit(domain, event, payload);
  }) as any;
  sharedSchedules[0] = { ...sharedSchedules[0], name: "Nightly Code Lint v3" };
  sharedSchedules[1] = { ...sharedSchedules[1], name: "Morning Briefing v3" };
  for (const fn of scheduleListeners) fn({ type: "schedules", schedules: sharedSchedules });
  assert.ok(emittedEvents.some((e) => e.domain === "CCDScheduledTasks" && e.event === "onScheduledTaskEvent"));
  assert.ok(emittedEvents.some((e) => e.domain === "CoworkScheduledTasks" && e.event === "onScheduledTaskEvent"));

  // Resources cross-mode + multi-window focus isolation
  (createdNative.host as any).caller = win1;
  await dispatch("LocalSessions.setFocusedSession", ["local_codeA"]);
  const codeAMentions = await dispatch("Resources.fetchMentionOptions", ["readme"]);
  assert.ok(codeAMentions[0].id.includes("from-repoA.txt"));

  await dispatch("Resources.setFocusedCwd", [authorizedDir]);
  const coworkMentions = await dispatch("Resources.fetchMentionOptions", ["readme"]);
  assert.ok(coworkMentions[0].id.includes("from-authorized.txt"), "setFocusedCwd clears stale Code session focus");

  const searchRes = await dispatch("Resources.searchContents", [{ query: "hello", maxResults: 10 }]);
  assert.equal(searchRes.matches[0].relativePath, "notes-authorized.txt");

  (createdNative.host as any).caller = win2;
  await dispatch("LocalSessions.setFocusedSession", ["local_codeB"]);
  (createdNative.host as any).caller = win1;
  await dispatch("LocalSessions.setFocusedSession", [null]); // win1 blur
  (createdNative.host as any).caller = win2;
  const win2Mentions = await dispatch("Resources.fetchMentionOptions", ["readme"]);
  assert.ok(win2Mentions[0].id.includes("from-repoB.txt"), "Window 1 blur does not wipe Window 2 session focus");

  // FileSystem workspace confinement
  (createdNative.host as any).caller = win1;
  const listedFiles = await dispatch("FileSystem.listFilesInFolder", ["local_coworkC", authorizedDir]);
  assert.ok(Array.isArray(listedFiles) && listedFiles.some((f: any) => f.name === "CLAUDE.md"));
  assert.deepEqual(await dispatch("FileSystem.listFilesInFolder", ["local_coworkC", outsideDir]), []);
  await dispatch("FileSystem.writeLocalFile", [
    "local_coworkC",
    encodeURIComponent(path.join(authorizedDir, "CLAUDE.md")),
    "# Updated Memory\n",
  ]);
  assert.equal(fs.readFileSync(path.join(authorizedDir, "CLAUDE.md"), "utf8"), "# Updated Memory\n");
  await assert.rejects(() =>
    dispatch("FileSystem.writeLocalFile", [
      "local_coworkC",
      encodeURIComponent(path.join(outsideDir, "secret.txt")),
      "pwned",
    ]),
  );

  // Git, HistoryTransfer, Device, Auth, Plugins
  assert.equal(await dispatch("LocalSessions.checkBranchSwitch", [authorizedDir, "main"]), "clear");
  assert.deepEqual(await dispatch("LocalPlugins.materializeEnabledPlugins", [{ mode: "ccd" }]), {
    newlyInstalled: [],
    ranAccountPass: true,
    refused: [],
  });
  await dispatch("DesktopInfo.showLogsInFileManager");
  assert.ok(openedPaths.includes(tmpWorkspace));
  await dispatch("Auth.doAuthInBrowser", ["https://claude.ai/oauth/authorize?client_id=test"]);
  assert.ok(openedExternal.includes("https://claude.ai/oauth/authorize?client_id=test"));
  await assert.rejects(() => dispatch("Auth.doAuthInBrowser", ["javascript:alert(1)"]));

  // =========================================================================
  // 3. surfaceGates, Research de-globalization, compass_mode & chunk recovery
  // =========================================================================
  const s18 = fs.readFileSync(path.join(ASSETS_DIR, "shared-18-Bt3NXvw5.js"), "utf8");
  const s19 = fs.readFileSync(path.join(ASSETS_DIR, "shared-19-Cl57LTk8.js"), "utf8");
  const s25 = fs.readFileSync(path.join(ASSETS_DIR, "shared-25-BAC41CMj.js"), "utf8");
  const s45 = fs.readFileSync(path.join(ASSETS_DIR, "shared-45-kbnHPesJ.js"), "utf8");
  const c09 = fs.readFileSync(path.join(ASSETS_DIR, "c09a4f97e-CoM5QrLi.js"), "utf8");
  const cb1 = fs.readFileSync(path.join(ASSETS_DIR, "cb1e253a0-TeMXr2JL.js"), "utf8");

  assert.equal(s18.includes("__claudexUnifiedResearch"), false, "Zero global __claudexUnifiedResearch in shared-18");
  assert.equal(s45.includes("__claudexUnifiedResearch"), false, "Zero global __claudexUnifiedResearch in shared-45");
  assert.equal(s18.includes("__claudexComposerResearch"), true, "Composer-scoped Research reader in shared-18");
  assert.equal(
    s45.includes('!e.startAhead&&!e.scheduledTaskId&&!V&&(typeof e.research=="boolean"?e.research:__claudexComposerResearch("chorus-unified-composer"))'),
    true,
    "Local start guards !e.startAhead && !e.scheduledTaskId && !V and reads composer research",
  );
  assert.equal(
    cb1.includes('{...i,research:typeof c?.research=="boolean"?c.research:__claudexComposerResearch(n),declaredUrls:'),
    true,
    "Cowork Turn-2 sendMessage forwards per-session composer research",
  );
  assert.equal(
    s19.includes(
      "try{window.parent!==window?window.parent.location.reload():window.location.reload()}catch{window.location.reload()}",
    ),
    true,
    "Chunk recovery wraps window.parent.location.reload() in try/catch",
  );
  for (const gate of [
    "narrationTailShownEarly:!0",
    "humanizedToolParams:!0",
    "turnStatusSoleToolCaption:!0",
    "turnStatusActivityMarks:!0",
    "earlierRunKeepsFileCards:!0",
    "textStepsOpenInPlace:!0",
    "stepScreenshotRows:!0",
    "failedSendFooterActions:!0",
  ]) {
    assert.ok(s25.includes(gate), `Chat lC surfaceGates includes ${gate}`);
  }
  for (const gate of ["turnStatusAgentCount:!0", "stepScreenshotRows:!0", "clientToolAppViews:!0", "clientToolApprovalDocked:!1"]) {
    assert.ok(c09.includes(gate), `Cowork Xf/Yf surfaceGates includes ${gate}`);
  }

  // Test chat-creation.ts compass_mode === "advanced" + plugin-read.ts 18.35363.2 params
  const desktopApi = createApiAdapter(nativeCtx, { scoped: true, migrateLegacy: false, restCompletion: "native" });
  const org = organizationUuid("acct-1");
  async function callDesktopApi(method: string, reqUrl: string, bodyObj?: unknown) {
    const payload = bodyObj !== undefined ? Buffer.from(JSON.stringify(bodyObj), "utf8") : Buffer.alloc(0);
    const req = Readable.from(payload.length ? [payload] : []) as http.IncomingMessage;
    req.method = method;
    req.url = reqUrl;
    req.headers = bodyObj !== undefined ? { "content-type": "application/json" } : {};
    let status = 200;
    const chunks: Buffer[] = [];
    const res = new Writable({
      write(c, _e, cb) {
        chunks.push(Buffer.from(c));
        cb();
      },
    }) as unknown as http.ServerResponse;
    (res as any).writeHead = (code: number) => {
      status = code;
      return res;
    };
    (res as any).setHeader = () => res;
    await desktopApi(req, res);
    const raw = Buffer.concat(chunks).toString("utf8");
    return { status, body: raw ? JSON.parse(raw) : null };
  }

  const chatCreateRes = await callDesktopApi("POST", `/api/organizations/${org}/chat_conversations`, {
    uuid: "99999999-9999-4999-8999-999999999999",
    name: "Research Chat",
    model: "gpt-5.4",
    compass_mode: "advanced",
  });
  assert.equal(chatCreateRes.status, 200);
  assert.equal(emptyChatResearchPassed, true, "compass_mode: 'advanced' forwards research: true to createEmptyChat");

  const listPlugins1835 = await callDesktopApi(
    "GET",
    `/api/organizations/${org}/plugins/list-plugins?installation_preference=auto_install&installation_preference=required&installation_preference=available&include_wrapped=true&compact=true&limit=100&offset=0`,
  );
  assert.equal(listPlugins1835.status, 200);
  assert.deepEqual(listPlugins1835.body, { plugins: [], has_more: false });

  // =========================================================================
  // 4. Bare /new file grants, /settings/desktop/extensions .dxt drop & top-up
  // =========================================================================
  let checkoutCount = 0;
  const pageDom = new JSDOM(
    `<!doctype html><html><body><input id="picker" type="file"><div id="dropzone"></div><div id="root"></div></body></html>`,
    { url: `${origin}/new` },
  );
  (globalThis as any).window = pageDom.window;
  (globalThis as any).document = pageDom.window.document;
  (globalThis as any).location = pageDom.window.location;
  (globalThis as any).Element = pageDom.window.Element;
  (globalThis as any).HTMLInputElement = pageDom.window.HTMLInputElement;
  (globalThis as any).File = pageDom.window.File;
  const origFetch = globalThis.fetch;
  (globalThis as any).fetch = async (u: any, init?: RequestInit) => {
    if (u === "/api/__claudex/checkout" && init?.method === "POST") {
      checkoutCount++;
      return { ok: true } as any;
    }
    return origFetch(u, init);
  };

  const pageListeners = new Map<string, Function[]>();
  const origAdd = pageDom.window.addEventListener.bind(pageDom.window);
  pageDom.window.addEventListener = ((type: string, fn: any, opts?: any) => {
    const list = pageListeners.get(type) ?? [];
    list.push(fn);
    pageListeners.set(type, list);
    return origAdd(type, fn, opts);
  }) as any;

  const cjsReq = createRequire(import.meta.url);
  delete cjsReq.cache[cjsReq.resolve(path.join(REPO, "electron/official-ui/page-shim.cjs"))];
  cjsReq(path.join(REPO, "electron/official-ui/page-shim.cjs"));

  // 4A: Trusted file selection on bare /new
  const pageWin: any = new MockBrowserWindow();
  activeMockWindow = pageWin;
  createdNative.host.attach(pageWin, { origin, current: () => true } as any);
  sentSyncIpc.length = 0;
  pageWin.webContents.mainFrame.url = `${origin}/new`;
  const picker = pageDom.window.document.getElementById("picker") as HTMLInputElement;
  const pdfFile = new pageDom.window.File(["%PDF-1.4"], "report.pdf", { type: "application/pdf" });
  Object.defineProperty(picker, "files", { value: [pdfFile], configurable: true });
  for (const fn of pageListeners.get("change") ?? []) {
    fn({ type: "change", isTrusted: true, target: picker });
  }
  assert.equal(
    sentSyncIpc.filter((m) => m.channel === "claudex:trusted-file-selection").length,
    1,
    "page-shim.cjs sends claudex:trusted-file-selection on bare /new",
  );
  verifyAttachmentSelectionFrame({ sender: pageWin.webContents, senderFrame: pageWin.webContents.mainFrame }, origin);
  assert.equal(attachmentSelectionRoute(`${origin}/new`, origin, "new", "task"), "/new");
  assert.equal(attachmentSelectionRoute(`${origin}/new?mode=chat`, origin, "new", "task"), "/new");
  const takenAttachments = createdNative.host.takeSelectedAttachments(
    pageWin,
    [path.join(tmpWorkspace, "report.pdf")],
    undefined,
    "new",
    "task",
  );
  assert.deepEqual(
    takenAttachments.map((f: any) => f.name),
    ["report.pdf"],
    "NativeHost.takeSelectedAttachments consumes grant minted on bare /new",
  );

  // 4B: User-authored titles and links keep their original activation handlers.
  const controls = pageDom.window.document.getElementById("root")!;
  controls.innerHTML = `
    <a href="/chat/9af53f01-3e4d-44a2-bda8-38ed5a15741b">购买额度</a>
    <div data-testid="assistant-message"><a href="https://example.com">Buy more storage</a></div>
    <button>Buy credits</button>`;
  for (const control of controls.querySelectorAll("a, button")) {
    const events = ["pointerdown", "mousedown", "keydown", "click"];
    const received: string[] = [];
    for (const type of events) {
      control.addEventListener(type, (event) => { event.preventDefault(); received.push(event.type); });
      control.dispatchEvent(type === "keydown"
        ? new pageDom.window.KeyboardEvent(type, { bubbles: true, key: "Enter" })
        : new pageDom.window.MouseEvent(type, { bubbles: true, cancelable: true }));
    }
    assert.deepEqual(received, events);
  }
  assert.equal(checkoutCount, 0);

  const quota = fs.readFileSync(path.join(ASSETS_DIR, "shared-22-C1otpUHd.js"), "utf8");
  const actions = quota.slice(quota.indexOf("var TM=[]"), quota.indexOf("var PM=[]"));
  const banner = quota.slice(quota.indexOf("function mI("), quota.indexOf("function hI("));
  const last = (...args: unknown[]) => args.at(-1);
  const renderBanner = vm.runInNewContext(`${actions}${banner};mI`, {
    globalThis: pageDom.window,
    J9: () => [], N0: () => false, N1: last, N3: last, G1: last,
    J: () => ({ track() {} }), rN() {}, wl: {}, eI() {}, Pj: () => false, Us: () => () => {},
    X: "message", G: "button", _: (_tag: string, props: unknown) => props,
  });
  for (const locale of ["zh-Hans", "en-US", "de-DE"]) {
    const catalog = JSON.parse(fs.readFileSync(path.join(OFFICIAL_ROOT, `ui/i18n/${locale}.json`), "utf8"));
    const { children, onClick } = renderBanner({ messageLimit: {} });
    const btn = pageDom.window.document.createElement("button");
    btn.textContent = catalog[children.id];
    assert.ok(btn.textContent);
    btn.addEventListener("click", onClick);
    controls.appendChild(btn);
    for (const detail of [0, 1]) {
      const before: number = checkoutCount;
      btn.dispatchEvent(new pageDom.window.MouseEvent("click", { bubbles: true, detail }));
      assert.equal(checkoutCount, before + 1, `One checkout per ${locale} activation`);
    }
  }

  // 4C: .dxt drop on /settings/desktop/extensions (empty hash)
  pageDom.reconfigure({ url: `${origin}/settings/desktop/extensions` });
  (globalThis as any).location = pageDom.window.location;
  pageWin.webContents.mainFrame.url = `${origin}/settings/desktop/extensions`;
  sentSyncIpc.length = 0;
  const dropzone = pageDom.window.document.getElementById("dropzone")!;
  const dxtDomFile = new pageDom.window.File(["PK"], "demo-server.dxt", { type: "application/octet-stream" });
  for (const fn of pageListeners.get("drop") ?? []) {
    fn({
      type: "drop",
      isTrusted: true,
      target: dropzone,
      dataTransfer: { files: [dxtDomFile], items: [] },
    });
  }
  assert.equal(
    sentSyncIpc.filter((m) => m.channel === "claudex:extension-drop").length,
    1,
    "page-shim.cjs sends claudex:extension-drop on /settings/desktop/extensions",
  );
  const droppedArchive = createdNative.host.takeExtensionDrop(pageWin, dxtPath);
  assert.ok(droppedArchive.data.byteLength > 0, "NativeHost.takeExtensionDrop accepts drop from /settings/desktop/extensions");

  (globalThis as any).fetch = origFetch;
  (globalThis as any).window = prevWin;
  (globalThis as any).document = prevDoc;
  (globalThis as any).location = prevLoc;

  // =========================================================================
  // 5. Unified /api/frame/artifacts, optional ?org=, Web parity, OTA CSS & Static Preview
  // =========================================================================
  const chatId = "33333333-3333-4333-8333-333333333333";
  const whiteboardConvId = "44444444-4444-4444-8444-444444444444";
  const whiteboardId = "55555555-5555-4555-8555-555555555555";
  const snippetCode = "const answer = 42;\n";
  const pinnedIdentity = JSON.stringify([chatId, snippetCode]);
  const notes = { [artifactNoteKey(pinnedIdentity)]: { viewedAt: 5000 } };
  const catalogConversations: any[] = [
    {
      id: chatId,
      mode: "chat",
      title: "Architecture Chat",
      providerId: "p1",
      model: "gpt-5.4",
      pinned: false,
      archived: false,
      createdAt: 100,
      updatedAt: 200,
      turns: [
        {
          id: "turn-1",
          prompt: "Write helper",
          attachments: [],
          status: "completed",
          createdAt: 200,
          items: [
            {
              id: "msg-1",
              type: "agentMessage",
              text:
                "```js\n" +
                snippetCode +
                "```\n\n" +
                '<antArtifact identifier="release-plan" type="text/markdown" title="Release Plan"># v0.0.88</antArtifact>',
            },
          ],
        },
      ],
    },
    {
      id: whiteboardConvId,
      mode: "chat",
      title: "Team Whiteboard",
      providerId: "p1",
      model: "gpt-5.4",
      pinned: false,
      archived: false,
      createdAt: 300,
      updatedAt: 400,
      turns: [],
      blankArtifact: {
        id: whiteboardId,
        kind: "whiteboard",
        ownerAccountUuid: "acct-1",
        organizationUuid: org,
        createdAt: 300,
      },
    },
  ];

  const catalogDesktopAdapter = createApiAdapter(
    {
      ...nativeCtx,
      call: async (m: string) => {
        if (m === "artifactNotes") return notes;
        throw new Error(`unexpected: ${m}`);
      },
      snapshot: async () => ({
        projects: [],
        conversations: catalogConversations,
        artifactLibrary: { version: 1, copies: [], pinned: [pinnedIdentity] },
      }),
      listConversations: async () => catalogConversations,
      loadConversation: async (id: string) => catalogConversations.find((c) => c.id === id),
    },
    { scoped: true, migrateLegacy: false, restCompletion: "native" },
  );
  async function invokeCatalogDesktop(reqPath: string) {
    const req = Readable.from([]) as http.IncomingMessage;
    req.method = "GET";
    req.url = reqPath;
    req.headers = {};
    let status = 200;
    const chunks: Buffer[] = [];
    const res = new Writable({
      write(c, _e, cb) {
        chunks.push(Buffer.from(c));
        cb();
      },
    }) as unknown as http.ServerResponse;
    (res as any).writeHead = (code: number) => {
      status = code;
      return res;
    };
    (res as any).setHeader = () => res;
    await catalogDesktopAdapter(req, res);
    return { status, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  }

  const desktopAll = await invokeCatalogDesktop(`/api/frame/artifacts?org=${org}`);
  assert.equal(desktopAll.status, 200);
  assert.deepEqual(
    desktopAll.body.artifacts.map((a: any) => a.kind).sort(),
    ["snippet", "whiteboard"],
  );
  const desktopSnippets = await invokeCatalogDesktop(`/api/frame/artifacts?org=${org}&kind=snippet`);
  assert.deepEqual(desktopSnippets.body.artifacts.map((a: any) => a.kind), ["snippet"]);
  const desktopFav = await invokeCatalogDesktop(`/api/frame/artifacts?org=${org}&rel=favorited&sort=last_viewed`);
  assert.equal(desktopFav.status, 200);
  assert.equal(desktopFav.body.artifacts.length, 1);
  assert.equal(desktopFav.body.artifacts[0].starred, true);
  const desktopById = await invokeCatalogDesktop(`/api/frame/artifacts?org=${org}&ids=${whiteboardId}`);
  assert.equal(desktopById.body.artifacts.length, 1);
  assert.equal(desktopById.body.artifacts[0].id, whiteboardId);

  let failRunnerHistory = false;
  const runnerAdapter = createRunnerOfficialAdapter(
    {
      account: () => ({ id: "acct-1", email: "dev@example.com", name: "Dev" }),
      settings: () => ({}) as any,
      sessionIdentity: () => 1,
      stateDirectory: () => path.join(tmpWorkspace, "runner"),
      onEvent: () => () => {},
      appVersion: "0.0.88",
      log() {},
    } as any,
    async (method: string, args: unknown[]) => {
      if (method === "snapshot") {
        return {
          projects: [],
          conversations: catalogConversations.map((c) => ({ ...c, turns: [] })),
          artifactLibrary: { version: 1, copies: [], pinned: [pinnedIdentity] },
        };
      }
      if (method === "artifactNotes") return notes;
      if (method === "conversationTurns") {
        if (failRunnerHistory) throw new Error("webstore turns unavailable");
        const found = catalogConversations.find((c) => c.id === args[0]);
        return { turns: found?.turns ?? [], savedBranches: [] };
      }
      throw new Error(`unexpected runner dispatch: ${method}`);
    },
    path.join(tmpWorkspace, "runner"),
    { modes: ["chat"] },
  );
  const parseRunner = (r: { status: number; body: Uint8Array }) => ({
    status: r.status,
    body: JSON.parse(Buffer.from(r.body).toString("utf8")),
  });
  const runnerAll = parseRunner(await runnerAdapter({ method: "GET", path: `/api/frame/artifacts?org=${org}` }));
  assert.equal(runnerAll.status, 200);
  assert.deepEqual(runnerAll.body.artifacts.map((a: any) => a.kind).sort(), ["snippet", "whiteboard"]);
  failRunnerHistory = true;
  const runnerOutage = parseRunner(await runnerAdapter({ method: "GET", path: `/api/frame/artifacts?org=${org}` }));
  assert.equal(runnerOutage.status, 503, "Runner history outage returns HTTP 503 instead of empty/partial 200");

  // Frame route ?org= optionality + Web Slides/Whiteboard parity
  const slidesId = "76001fc5-95ed-4fae-b2ad-b566b38dddbe";
  assert.deepEqual(officialDesignArtifactRoute("/artifact/Fa8XYdTLV2rsWZr9hs2eff", ""), { id: slidesId });
  assert.deepEqual(officialDesignArtifactRoute(`/code/artifact/${slidesId}`, ""), { id: slidesId });
  assert.deepEqual(officialDesignArtifactRoute("/artifact/Fa8XYdTLV2rsWZr9hs2eff", `?org=${org}`), {
    id: slidesId,
    organization: org,
  });
  assert.equal(officialDesignArtifactRoute("/artifact/Fa8XYdTLV2rsWZr9hs2eff", "?org=not-a-uuid"), undefined);
  assert.equal(
    isOwnedFrameArtifact(
      {
        id: "c1",
        mode: "chat",
        archived: false,
        incognito: false,
        turns: [],
        projectOrganizationId: org,
        sessionAuthors: { ownerAccountUuid: "acct-1" },
        blankArtifact: { id: slidesId, kind: "slides", frameTypeSlug: officialSlidesType.slug, createdAt: 1 },
      } as any,
      "acct-1",
      org,
    ),
    true,
  );
  assert.equal(
    isOwnedFrameArtifact(
      {
        id: "c2",
        mode: "chat",
        archived: false,
        incognito: false,
        turns: [],
        projectOrganizationId: org,
        sessionAuthors: { ownerAccountUuid: "acct-1" },
        blankArtifact: { id: whiteboardId, kind: "whiteboard", frameTypeSlug: officialWhiteboardType.slug, createdAt: 1 },
      } as any,
      "acct-1",
      org,
    ),
    true,
  );
  const webSurfaceSrc = fs.readFileSync(path.join(REPO, "src-web/official/OfficialWebSurface.tsx"), "utf8");
  assert.equal(webSurfaceSrc.includes("isOwnedFrameArtifact(conversation, account, org)"), true);
  assert.equal(webSurfaceSrc.includes("target.organization !== undefined && target.organization !== org"), true);

  // OTA CSS bare assets/v1/ rewrite + live server fetch
  const rewrittenCss = rewriteRendererReferences(
    '["assets/v1/c999-OTAONLY1.css","/assets/v1/sub.js"]',
    "18.35363.2-ota",
  );
  assert.equal(
    rewrittenCss,
    '["__claudex_renderer/18.35363.2-ota/assets/v1/c999-OTAONLY1.css","/__claudex_renderer/18.35363.2-ota/assets/v1/sub.js"]',
  );
  const otaUiDir = path.join(tmpWorkspace, "ota-ui");
  fs.mkdirSync(path.join(otaUiDir, "assets/v1"), { recursive: true });
  fs.writeFileSync(path.join(otaUiDir, "assets/v1/c999-OTAONLY1.css"), "body{color:green}\n");
  fs.writeFileSync(
    path.join(otaUiDir, "assets/v1/lazy-ota.js"),
    'const d=["assets/v1/c999-OTAONLY1.css","assets/v1/sub.js"];export default d;\n',
  );
  const otaServer = await startOfficialUiServer({
    root: OFFICIAL_ROOT,
    rendererPacks: {
      root: (v: string) => (v === "18.35363.2-ota" ? otaUiDir : path.join(OFFICIAL_ROOT, "ui")),
      document: () => ({ version: "bundled", root: path.join(OFFICIAL_ROOT, "ui") }),
    } as any,
    desktopStartup: true,
    api: async () => false,
  });
  try {
    const headers = { Cookie: `${cookieName}=${otaServer.token}` };
    const chunkJs = await (
      await fetch(`${otaServer.origin}/__claudex_renderer/18.35363.2-ota/assets/v1/lazy-ota.js`, { headers })
    ).text();
    const match = chunkJs.match(/\["([^"]+\.css)"/);
    assert.ok(match);
    // Vite preload-helper computes `"/" + dep`:
    const vitePreloadUrl = `${otaServer.origin}/${match[1]}`;
    assert.equal(vitePreloadUrl.includes("//__claudex_renderer"), false, "Zero double-slash on Vite preload URL");
    const cssRes = await fetch(vitePreloadUrl, { headers });
    assert.equal(cssRes.status, 200);
    assert.equal(await cssRes.text(), "body{color:green}\n");
  } finally {
    await otaServer.close();
  }

  // Static Preview subframe & in-place guard
  const ownerWin = new MockBrowserWindow();
  await openStaticArtifactPreview({
    document: "<!doctype html><p>Static artifact</p>",
    current: () => true,
    ownerWindow: ownerWin as any,
    preloadPath: path.join(REPO, "electron/official-ui/preview/static-preload.cjs"),
    onRetire: () => () => {},
  });
  const previewWin = previewWins.at(-1)!;
  assert.equal(previewWin.shown, true);
  assert.equal(previewWin.destroyed, false);
  ownerWin.webContents.emit(
    "did-start-navigation",
    { isMainFrame: false, isSameDocument: false },
    "https://www.claudeusercontent.com/?domain=localhost",
    false,
    false,
    2,
    99,
  );
  assert.equal(previewWin.destroyed, false, "Child iframe navigation does not retire static preview");
  ownerWin.webContents.emit(
    "did-start-navigation",
    { isMainFrame: true, isSameDocument: true },
    "http://localhost:43123/chat/conv-1?artifactId=art-1",
    true,
    true,
    1,
    1,
  );
  assert.equal(previewWin.destroyed, false, "Same-page in-place query update does not retire static preview");
  ownerWin.webContents.emit(
    "did-start-navigation",
    { isMainFrame: true, isSameDocument: false },
    "http://localhost:43123/settings",
    false,
    true,
    1,
    1,
  );
  assert.equal(previewWin.destroyed, true, "Real main-frame cross-document navigation retires static preview");

  // Stale build/official-ui.asar vs build/official-ui/manifest.json guard
  const { createPackage } = await import("@electron/asar");
  const { assertFreshOfficialAsars } = await import("../../scripts/verify-official-ui-package.mjs");
  const asarFixture = path.join(tmpWorkspace, "asar-freshness");
  const uiFixtureDir = path.join(asarFixture, "build", "official-ui");
  fs.mkdirSync(uiFixtureDir, { recursive: true });
  fs.writeFileSync(path.join(uiFixtureDir, "manifest.json"), '{"buildId":"fresh-v1"}\n');
  await createPackage(uiFixtureDir, path.join(asarFixture, "build", "official-ui.asar"));
  assert.doesNotThrow(() => assertFreshOfficialAsars(asarFixture));
  fs.writeFileSync(path.join(uiFixtureDir, "manifest.json"), '{"buildId":"fresh-v2"}\n');
  assert.throws(() => assertFreshOfficialAsars(asarFixture), /Stale build\/official-ui\.asar/);

  createdNative.dispose();
  console.log(
    JSON.stringify(
      {
        ok: true,
        verbWildcards,
        coworkTasksCount: coworkTasks.length,
        desktopTopUpActivations: checkoutCount,
        desktopCatalogKinds: desktopAll.body.artifacts.map((a: any) => a.kind).sort(),
        runnerOutageStatus: runnerOutage.status,
      },
      null,
      2,
    ),
  );
} finally {
  fs.rmSync(tmpWorkspace, { recursive: true, force: true });
}

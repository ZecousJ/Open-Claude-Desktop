import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import JSZip from "jszip";
import {
  OfficialRendererPacks,
  officialRendererBridge,
  rewriteRendererReferences,
  rendererDocument,
} from "../electron/ui-pack/official-renderer";
import {
  cookieName,
  injectDesktop3pPublicConfig,
  startOfficialUiServer,
} from "../electron/official-ui/server";
import {
  DEFAULT_EIPC_PREFIX,
  DEFAULT_EIPC_UUID,
  NativeHost,
  NativeRefusal,
} from "../electron/official-ui/native/host";
import { applyOfficial18AppFeatures } from "../electron/official-ui/app-features";
import { legacyAnswers } from "../electron/official-ui/native/legacy";
import { registerWindowActivity } from "../electron/official-ui/native/window-activity";
import { createApiAdapter } from "../electron/official-ui/api/index";
import { bootstrapOf, currentUserAccessOf } from "../electron/official-ui/api/bootstrap";
import { commandDeclineElicitations } from "../electron/official-ui/api/command-decline-projection";
import {
  nativeCatalogExtraKeys,
  nativeTranslator,
  trimCatalogToKeys,
} from "../electron/app/native-i18n";

class ResponseCapture extends EventEmitter {
  status = 0;
  headers: Record<string, string | string[] | number | undefined> = {};
  chunks: Buffer[] = [];
  writableEnded = false;
  destroyed = false;
  setHeader(name: string, value: string | string[]) {
    this.headers[name.toLowerCase()] = value;
  }
  getHeader(name: string) {
    return this.headers[name.toLowerCase()];
  }
  writeHead(status: number, headers?: Record<string, string | string[] | number>) {
    this.status = status;
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        this.headers[k.toLowerCase()] = v;
      }
    }
    return this;
  }
  write(chunk: Uint8Array | string) {
    this.chunks.push(Buffer.from(chunk));
    return true;
  }
  end(chunk?: Uint8Array | string) {
    if (chunk !== undefined) this.chunks.push(Buffer.from(chunk));
    this.writableEnded = true;
    this.emit("finish");
    return this;
  }
  bodyBuffer() {
    return Buffer.concat(this.chunks);
  }
  bodyJson() {
    return JSON.parse(this.bodyBuffer().toString("utf8"));
  }
}

function makeReq(
  url: string,
  method = "GET",
  headers: Record<string, string> = {},
  body?: Buffer | string,
) {
  const req = Readable.from(body !== undefined ? [Buffer.from(body)] : []) as any;
  req.url = url;
  req.method = method;
  req.headers = headers;
  return req;
}

function makeAdapterContext(root: string, overrides: Record<string, unknown> = {}): any {
  const account = {
    id: "367edcec-2d36-41c3-905a-3bffbd567000",
    name: "Test User",
    email: "test@example.invalid",
  };
  const sessionIdentity = { id: "session-1" };
  return {
    root,
    appVersion: "0.0.73",
    account: () => account,
    sessionIdentity: () => sessionIdentity,
    isCurrent: () => true,
    settings: () => ({
      theme: "system",
      locale: "zh-CN",
      providers: [],
      mcpServers: {},
    }),
    localCall: async () => undefined,
    call: async () => undefined,
    listConversations: async () => [],
    loadConversation: async () => undefined,
    modelCatalog: async () => ({ items: [], defaultModel: undefined }),
    onEvent: () => () => {},
    log: () => {},
    ...overrides,
  };
}

test("package.json pins Electron 45.6.1, Codex 0.149.1, and Tier-1 slimming settings", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.devDependencies.electron, "45.6.1");
  assert.equal(pkg.devDependencies["@openai/codex"], "0.149.1");
  assert.equal(pkg.build.compression, "maximum");
  assert.equal(pkg.build.nsis.differentialPackage, false);
  assert.ok(pkg.build.files.includes("!dist-electron/**/*.map"));

  const topExtra = pkg.build.extraResources as Array<{ from: string; to: string }>;
  assert.ok(
    topExtra.some((e) => e.from === "build/packaged-official" && e.to === "."),
    "extraResources should package build/packaged-official for .asar/unpacked fallback",
  );
  assert.ok(
    !topExtra.some((e) => e.from === "build/chrome-native-host"),
    "generic cross-platform build/chrome-native-host must not be in top-level extraResources",
  );
  assert.ok(
    pkg.build.mac.extraResources.some(
      (e: { from: string; to: string }) =>
        e.from === "build/chrome-native-host/darwin-${arch}" &&
        e.to === "chrome-native-host/darwin-${arch}",
    ),
  );
  assert.ok(
    pkg.build.mac.extraResources.some(
      (e: { from: string; to: string }) => e.from === "build/document-runtime",
    ),
    "bundled LibreOffice document-runtime must remain packaged on macOS",
  );
  assert.ok(
    pkg.build.win.extraResources.some(
      (e: { from: string; to: string }) =>
        e.from === "build/chrome-native-host/win32-${arch}" &&
        e.to === "chrome-native-host/win32-${arch}",
    ),
  );
  assert.ok(
    pkg.build.linux.extraResources.some(
      (e: { from: string; to: string }) =>
        e.from === "build/chrome-native-host/linux-${arch}" &&
        e.to === "chrome-native-host/linux-${arch}",
    ),
  );

  const chromeScript = fs.readFileSync("scripts/build-chrome-native-host.mjs", "utf8");
  assert.match(chromeScript, /-ldflags=-s -w/);

  const runtimeScript = fs.readFileSync("scripts/prepare-runtime.mjs", "utf8");
  assert.match(runtimeScript, /codex-code-mode-host/);
  assert.match(runtimeScript, /arch === "arm64" \? \["arm64"\] : \["amd64"\]/);

  const macSignScript = fs.readFileSync("scripts/release/sign-macos.mjs", "utf8");
  assert.match(macSignScript, /--norsrc/);
  assert.match(macSignScript, /COPYFILE_DISABLE/);
  assert.match(macSignScript, /verifyBundledLibreOffice/);
  assert.match(macSignScript, /--verify.*--deep.*--strict/s);
});

test("official-renderer bumps bridge to 3, permits 18.35363.2 roots without app.js, and rewrites monaco/audio/frames", async (t) => {
  assert.equal(officialRendererBridge, 3);

  const rewritten = rewriteRendererReferences(
    `import "/assets/v1/index.js"; new Worker("/monaco-workers/editor.worker.js"); const a="/audio/voice/ding.mp3"; const f="/frame-shell.html"; const c="/client-shell-v1.html";`,
    "18.35363.2-test",
  );
  assert.match(rewritten, /\/__claudex_renderer\/18\.35363\.2-test\/assets\/v1\/index\.js/);
  assert.match(rewritten, /\/__claudex_renderer\/18\.35363\.2-test\/monaco-workers\/editor\.worker\.js/);
  assert.match(rewritten, /\/__claudex_renderer\/18\.35363\.2-test\/audio\/voice\/ding\.mp3/);
  assert.match(rewritten, /\/__claudex_renderer\/18\.35363\.2-test\/frame-shell\.html/);
  assert.match(rewritten, /\/__claudex_renderer\/18\.35363\.2-test\/client-shell-v1\.html/);

  const doc = rendererDocument("<html><head></head><body></body></html>", "18.35363.2-test");
  assert.match(doc, /claudex-renderer-version/);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-renderer-18-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bundled = path.join(root, "bundled");
  fs.mkdirSync(bundled, { recursive: true });
  fs.writeFileSync(path.join(bundled, "index.html"), "<html><head></head></html>");

  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pubDerBase64 = publicKey
    .export({ type: "spki", format: "der" })
    .toString("base64");

  async function buildSignedPack(version: string, bridge: number) {
    const zip = new JSZip();
    const entries: Record<string, Buffer> = {
      "renderer.json": Buffer.from(JSON.stringify({ kind: "official-renderer", version })),
      "index.html": Buffer.from("<html><head></head><body>ok</body></html>"),
      "assets/v1/index-18.js": Buffer.from("export const ok = 1;"),
      "monaco-workers/editor.worker.js": Buffer.from("self.onmessage = () => {};"),
      "audio/voice/ding.mp3": Buffer.from([0x49, 0x44, 0x33]),
      "frame-shell.html": Buffer.from("<html><head></head><body>frame</body></html>"),
      "frame-connect.html": Buffer.from("<html><head></head><body>connect</body></html>"),
      "frame-manage.html": Buffer.from("<html><head></head><body>manage</body></html>"),
      "client-shell-v1.html": Buffer.from("<html><head></head><body>client</body></html>"),
      "custom-3p-gated-imports.json": Buffer.from("{}"),
      "scc.json": Buffer.from("{}"),
    };
    const fileHashes: Record<string, string> = {};
    for (const [name, data] of Object.entries(entries)) {
      fileHashes[name] = createHash("sha256").update(data).digest("hex");
      zip.file(`files/${name}`, data);
    }
    const manifest = {
      format: 1,
      version,
      bridge,
      files: fileHashes,
    };
    const manifestText = JSON.stringify(manifest);
    const sig = sign(null, Buffer.from(manifestText), privateKey).toString("base64");
    zip.file("manifest.json", manifestText);
    zip.file("manifest.sig", sig);
    return zip.generateAsync({ type: "nodebuffer" });
  }

  const packs = new OfficialRendererPacks(root, "0.0.73", bundled);
  await assert.rejects(
    packs.install(await buildSignedPack("0.0.74", 2), "0.0.74", pubDerBase64),
    /compatible desktop renderer/,
  );
  await packs.install(await buildSignedPack("0.0.75", 3), "0.0.75", pubDerBase64);
  assert.ok(packs.root("0.0.75"), "bridge=3 pack without app.js should install cleanly");
});

test("official-ui server serves 18.35363.2 static roots, injects __DESKTOP_3P_PUBLIC_CONFIG__, keeps stop.txt=404 and client-health=410", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-server-18-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ui = path.join(root, "ui");
  fs.mkdirSync(path.join(ui, "monaco-workers"), { recursive: true });
  fs.mkdirSync(path.join(ui, "audio", "voice"), { recursive: true });
  fs.mkdirSync(path.join(ui, "assets", "v1"), { recursive: true });
  fs.writeFileSync(path.join(ui, "index.html"), "<!doctype html><html><head></head><body>app</body></html>");
  fs.writeFileSync(path.join(ui, "monaco-workers", "editor.worker.js"), "console.log('monaco');");
  fs.writeFileSync(path.join(ui, "audio", "voice", "chime.mp3"), Buffer.from([0x49, 0x44, 0x33]));
  fs.writeFileSync(path.join(ui, "assets", "pdfWorker-abc.js"), "console.log('worker');");
  fs.writeFileSync(path.join(ui, "assets", "v1", "stop.txt"), "should-never-be-served");
  fs.writeFileSync(path.join(ui, "frame-shell.html"), "<html><head></head><body>frame-shell</body></html>");
  fs.writeFileSync(path.join(ui, "frame-connect.html"), "<html><head></head><body>frame-connect</body></html>");
  fs.writeFileSync(path.join(ui, "client-shell-v1.html"), "<html><head></head><body>client-shell</body></html>");
  fs.writeFileSync(path.join(ui, "clip.mov"), Buffer.from("ftypqt  "));

  const server = await startOfficialUiServer({
    root,
    api: () => false,
    desktop3pPublicConfig: {
      userContentRendererUrl: "https://www.claudeusercontent.com",
      mcpAppsSandboxProxyUrl: "https://www.claudeusercontent.com/mcp_apps",
      xssGuard: "</script>",
    },
  });
  t.after(() => server.close());

  // Unauthenticated client-health probes (credentials: "omit") must answer 410 Gone.
  for (const healthPath of [
    "/edge-api/client-health/reload-request",
    "/edge-api/client-health/reload-request/unseen",
  ]) {
    const res = await fetch(`${server.origin}${healthPath}`);
    assert.equal(res.status, 410);
  }

  const cookie = { Cookie: `${cookieName}=${server.token}` };

  // /assets/v1/stop.txt MUST stay 404 even if present on disk.
  const stopRes = await fetch(`${server.origin}/assets/v1/stop.txt`, { headers: cookie });
  assert.equal(stopRes.status, 404);

  const monacoRes = await fetch(`${server.origin}/monaco-workers/editor.worker.js`, { headers: cookie });
  assert.equal(monacoRes.status, 200);
  assert.match(monacoRes.headers.get("content-type") ?? "", /text\/javascript/);
  assert.equal(await monacoRes.text(), "console.log('monaco');");

  const audioRes = await fetch(`${server.origin}/audio/voice/chime.mp3`, { headers: cookie });
  assert.equal(audioRes.status, 200);
  assert.equal(audioRes.headers.get("content-type"), "audio/mpeg");

  const workerRes = await fetch(`${server.origin}/assets/pdfWorker-abc.js`, { headers: cookie });
  assert.equal(workerRes.status, 200);
  assert.match(workerRes.headers.get("cache-control") ?? "", /immutable/);

  const movRes = await fetch(`${server.origin}/clip.mov`, { headers: cookie });
  assert.equal(movRes.status, 200);
  assert.equal(movRes.headers.get("content-type"), "video/quicktime");

  for (const htmlPath of ["/frame-shell.html", "/frame-connect.html", "/client-shell-v1.html", "/new"]) {
    const res = await fetch(`${server.origin}${htmlPath}`, { headers: cookie });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /window\.__DESKTOP_3P_PUBLIC_CONFIG__=/);
    assert.match(html, /https:\/\/www\.claudeusercontent\.com\/mcp_apps/);
    assert.ok(!html.includes("</script></script>"), "injected JSON must escape <");
  }

  // Missing dedicated frame HTML must return 404, never fall back to main SPA index.html.
  const missingFrame = await fetch(`${server.origin}/frame-manage.html`, { headers: cookie });
  assert.equal(missingFrame.status, 404);

  // Direct helper test
  assert.equal(injectDesktop3pPublicConfig("<head></head>", undefined), "<head></head>");
});

test("NativeHost resolves 18.35363.2 EIPC UUID dynamically and registers Toast namespace", (t) => {
  assert.equal(DEFAULT_EIPC_UUID, "c7ffe15e-17f6-65bd-8514-a9166dbe74e3");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-host-18-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "data"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "data", "native-ipc-contract.json"),
    JSON.stringify({
      invokes: [
        {
          channel: `${DEFAULT_EIPC_PREFIX}claude.web_$_WindowState_$_getCuDockHolder`,
        },
      ],
      sync: [
        {
          channel: `${DEFAULT_EIPC_PREFIX}claude.web_$_WindowState_$_systemContrast_$store$_getStateSync`,
        },
      ],
    }),
  );

  const host = new NativeHost("http://localhost:12345", makeAdapterContext(root));
  assert.equal(host.eipcPrefix, DEFAULT_EIPC_PREFIX);
  assert.ok(host.namespacesFor("Toast").has("claude.web"));

  const contrastSource = Object.assign(new EventEmitter(), {
    shouldUseHighContrastColors: false,
  });
  const disposeActivity = registerWindowActivity(host, contrastSource);
  assert.equal(typeof disposeActivity, "function");
  assert.ok(host.has("WindowState.getCuDockHolder"));
  assert.ok(host.has("WindowState.systemContrast_$store$_getState"));
  assert.ok(host.has("WindowState.systemContrast_$store$_getStateSync"));
  const contrastStore = host.store<{ more: boolean }>("WindowState", "systemContrast", { more: false });
  assert.deepEqual(contrastStore.get(), { more: false });
  contrastSource.shouldUseHighContrastColors = true;
  contrastSource.emit("updated");
  assert.deepEqual(contrastStore.get(), { more: true });
  disposeActivity();
  assert.equal(contrastSource.listenerCount("updated"), 0);
});

test("legacyAnswers returns exact non-null defaults for all 9 new 18.35363.2 stores, WindowControl/LeanReloadQuery/Auth, and clean Buddy refusals", () => {
  const fakeWindow: any = {
    isDestroyed: () => false,
    isFocused: () => true,
    isFullScreen: () => false,
    isMinimized: () => false,
    close: () => {},
    focus: () => {},
    show: () => {},
    restore: () => {},
    webContents: { getZoomFactor: () => 1 },
  };
  const fallback = legacyAnswers(() => fakeWindow, makeAdapterContext(process.cwd()), {});

  // All 9 new EIPC stores must have exact non-null typed shapes.
  assert.deepEqual(fallback("WindowState.systemContrast_$store$_getState", []), { more: false });
  assert.deepEqual(fallback("WindowState.systemContrast_$store$_getStateSync", []), { more: false });
  assert.deepEqual(fallback("PagePopups.pagePopup_$store$_getState", []), {
    watched: false,
    up: false,
    changes: 0,
  });
  assert.equal(fallback("ClaudeVM.guestDiskFull_$store$_getState", []), false);
  assert.deepEqual(fallback("FizzyFrost.state_$store$_getState", []), { phase: "idle" });
  assert.deepEqual(fallback("FizzyFrost.loginRequests_$store$_getState", []), []);
  assert.deepEqual(fallback("FizzyFrost.connectPrompts_$store$_getState", []), []);
  assert.deepEqual(fallback("Simulator.setupNotice_$store$_getState", []), []);
  assert.deepEqual(fallback("Simulator.debugToolsNotAllowed_$store$_getState", []), []);
  assert.deepEqual(fallback("Simulator.androidCliLicenseNotes_$store$_getState", []), []);

  // New WindowControl, WindowState, LeanReloadQuery, Auth, LateBranchHint and FizzyFrost methods.
  assert.equal(fallback("WindowState.getCuDockHolder", []), null);
  assert.equal(fallback("WindowControl.getPageMemoryMib", []), null);
  assert.equal(fallback("WindowControl.getPageCodeBytes", []), null);
  assert.equal(typeof fallback("WindowControl.getPageProcessAgeMs", []), "number");
  assert.equal(fallback("WindowControl.replacePageProcess", [true]), "busy");
  assert.equal(fallback("WindowControl.replacePageProcessAsAsked", [true, {}]), "busy");
  assert.equal(fallback("WindowControl.replacePageProcessOnShow", [true, {}, {}]), "busy");
  assert.equal(fallback("WindowControl.reportRailPlaceholder", [{}]), undefined);
  assert.equal(fallback("WindowControl.reportHeldThemeMode", [true]), undefined);
  assert.equal(fallback("WindowControl.reportUnsavedWork", [false]), undefined);
  assert.equal(fallback("WindowControl.reportUnsavedWorkItems", [[]]), undefined);
  assert.equal(fallback("WindowControl.reportUnsavedWorkCount", [0]), undefined);
  assert.equal(fallback("WindowControl.reportGoMenuPageItem", [null]), undefined);
  assert.equal(fallback("WindowControl.reportTitleRowCenter", [null]), false);
  assert.equal(fallback("LeanReloadQuery.isDue", []), false);
  assert.equal(fallback("Auth.signInChecksWanted", []), null);
  assert.equal(fallback("Auth.signInCheckDone", [{}]), undefined);
  assert.equal(fallback("LateBranchHint.expectBranchHint", ["id"]), undefined);
  assert.equal(fallback("LateBranchHint.provideBranchHint", ["id", "main"]), undefined);
  assert.deepEqual(fallback("FizzyFrost.start", []), { result: "unavailable" });
  assert.deepEqual(fallback("FizzyFrost.openApproval", ["card"]), { opened: false });
  assert.deepEqual(fallback("FizzyFrost.denyApproval", ["card"]), { denied: false });

  for (const op of [
    "Buddy.status",
    "Buddy.pairDevice",
    "Buddy.scanDevices",
  ]) {
    assert.throws(
      () => fallback(op, []),
      (err: unknown) => err instanceof NativeRefusal && err.code === "unavailable",
    );
  }
  assert.equal(fallback("BuddyBleTransport.reportState", ["idle", null]), undefined);
});

test("API adapter, fixtures, protobuf enums, and GrowthBook gates align with 18.35363.2", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-api-18-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = makeAdapterContext(root);
  const adapter = createApiAdapter(ctx, { scoped: false });

  async function callApi(
    url: string,
    method = "GET",
    headers: Record<string, string> = {},
    body?: Buffer | string,
  ) {
    const res = new ResponseCapture();
    const handled = await adapter(makeReq(url, method, headers, body), res as any);
    assert.equal(handled, true, `Expected ${method} ${url} to be handled`);
    return res;
  }

  assert.equal((await callApi("/edge-api/client-health/reload-request")).status, 410);
  assert.equal((await callApi("/edge-api/client-health/reload-request/unseen")).status, 410);

  const bannersGet = await callApi("/api/banners", "GET");
  assert.equal(bannersGet.status, 200);
  assert.deepEqual(bannersGet.bodyJson(), {});

  const bannersDismiss = await callApi("/api/banners/noble_quasar_1/dismiss", "POST");
  assert.equal(bannersDismiss.status, 204);

  assert.equal((await callApi("/api/account/current_appeal")).status, 404);
  const invites = await callApi("/api/accounts/acc-1/invites");
  assert.equal(invites.status, 200);
  assert.deepEqual(invites.bodyJson(), []);

  for (const proprietaryPath of [
    "/api/organizations/org-1/calm_crystal",
    "/api/organizations/org-1/quizzical_leaf",
    "/api/organizations/org-1/witty_muffin",
    "/api/organizations/org-1/wobbly_eclipse",
    "/api/organizations/org-1/duet_availability",
    "/api/organizations/org-1/linked_banks/unlink_all",
    "/api/organizations/org-1/card_checks",
    "/api/mojito/v1",
    "/api/stripe/org-1/intent",
    "/api/organizations/aws_marketplace_resolve_status",
    "/edge-api/kept-page",
    "/api/claude_code/insights",
    "/api/organizations/org-1/analytics/usage",
    "/v1/code/slack/connection",
  ]) {
    const res = await callApi(proprietaryPath);
    assert.equal(res.status, 404, `Expected ${proprietaryPath} to return honest 404`);
  }

  const noticeJson = await callApi(
    "/claudeai-rpc/anthropic.bard.api.v1alpha.ConversationService/ReportAccountComposerNotice",
    "POST",
    { "content-type": "application/json" },
    "{}",
  );
  assert.equal(noticeJson.status, 200);

  const noticeProto = await callApi(
    "/claudeai-rpc/anthropic.bard.api.v1alpha.ConversationService/ReportAccountComposerNotice",
    "POST",
    { "content-type": "application/proto" },
    Buffer.alloc(0),
  );
  assert.equal(noticeProto.status, 200);
  assert.equal(noticeProto.headers["content-type"], "application/proto");

  const readLinkJson = await callApi(
    "/claudeai-rpc/anthropic.bard.api.v1alpha.ConversationService/ReadLinkImages",
    "POST",
    { "content-type": "application/json" },
    "{}",
  );
  assert.equal(readLinkJson.status, 200);
  assert.deepEqual(readLinkJson.bodyJson(), { imageUrls: [] });

  const autoComplete = await callApi(
    "/api/organizations/org-1/dust/chat_autocomplete",
    "POST",
    { "content-type": "application/json" },
    "{}",
  );
  assert.equal(autoComplete.status, 200);
  assert.deepEqual(autoComplete.bodyJson(), { suggestions: [] });

  // Protobuf enum stability in commandDeclineElicitations
  const [card] = commandDeclineElicitations(
    [
      {
        elicitationId: "el-1",
        askNonce: "nonce-1",
        command: "ls -la",
        state: "pending",
      } as any,
    ],
    "conv-1",
  );
  assert.equal(card.request.status, 1);
  assert.equal(card.request.kind, 1);
  assert.equal(card.request.descriptionFormat.style, 2);
  assert.equal(card.request.requester.kind, 2);
  assert.equal(card.request.fields[0].type, 1);

  // GrowthBook gates & current_user_access
  const bootstrap = await bootstrapOf(ctx);
  const gb = bootstrap.growthbook.features;
  for (const enabled of ["1773133884", "2945647101", "3789909924", "581918024"]) {
    assert.equal(gb[enabled]?.defaultValue, true, `Expected desktop gate ${enabled} enabled`);
  }
  for (const disabled of [
    "4149773716",
    "1975011952",
    "3392204951",
    "1949077749",
    "288297788",
    "claude_for_apple_watch_enabled",
    "personal_finance",
    "google_meet",
    "calm_crystal",
    "wobbly_eclipse",
    "quizzical_leaf",
    "witty_muffin",
  ]) {
    assert.equal(gb[disabled]?.defaultValue, false, `Expected proprietary gate ${disabled} disabled`);
  }
  const access = currentUserAccessOf(ctx);
  for (const blocked of ["google_meet", "personal_finance", "claude_for_apple_watch_enabled", "office_addin",
    "claude_code_fast_mode", "claude_code_security", "cloud_session_sharing", "science_fields_profile_sync",
    "cobalt_plinth_external_sharing", "org_audit_log_export", "member_usage_dashboard"]) {
    const entry = access.features.find((f: { feature: string }) => f.feature === blocked);
    assert.equal(entry?.status, "blocked_by_platform", `Expected ${blocked} blocked_by_platform`);
  }
});

test("native-i18n trims web catalogs cleanly while preserving native keys", async () => {
  const trimmed = trimCatalogToKeys(
    {
      "Quit anyway": "仍然退出",
      "Some unused web landing page promo": "未使用的网页文案",
    },
    new Set(["Quit anyway", ...nativeCatalogExtraKeys]),
  );
  assert.deepEqual(trimmed, { "Quit anyway": "仍然退出" });

  const t = await nativeTranslator("zh-CN");
  assert.equal(t("Quit anyway"), "仍然退出");
  assert.equal(
    t("Extension compatibility has not been verified. Check its runtime and platform requirements before installing."),
    "尚未核验扩展兼容性。安装前请检查其运行时和操作系统要求。",
  );
});

test("desktop flags use the unified home and preserve host platform support", () => {
  const features = applyOfficial18AppFeatures({
    chatTab: { status: "supported" }, rubberDuck: { status: "supported" },
  }, { platform: "win32", multiAccount: true });
  assert.equal(Object.hasOwn(features, "chatTab"), false);
  assert.equal(Object.hasOwn(features, "rubberDuck"), false);
  assert.deepEqual(features.desktopHome, { status: "supported" });
  assert.equal(features.ccdPromptSuggestionsSetting.status, "supported");
  assert.equal(features.multiAccount.status, "supported");
  assert.equal(features.wslPreview.status, "supported");
  for (const feature of ["androidEmulatorDelete", "androidEmulatorErase", "simulatorAndroidQuitShortcut"])
    assert.equal(features[feature].status, "unavailable");
  assert.equal(features.nativeQuickEntry.status, "unavailable");
});

test("main.ts and window.ts wire claude-mcp-app scheme, --artifact-app arg, claudex-official-exports, display-capture, and 18.35363.2 UA", () => {
  const mainSrc = fs.readFileSync("electron/main.ts", "utf8");
  assert.match(mainSrc, /scheme:\s*"claude-mcp-app"/);
  assert.match(mainSrc, /export function parseArtifactAppArg/);
  assert.match(mainSrc, /--artifact-app=/);

  const windowSrc = fs.readFileSync("electron/official-ui/window.ts", "utf8");
  assert.ok(!windowSrc.includes("shared-m-1-Nm0kn4Ee.js"), "legacy hardcoded chunk import must be removed");
  assert.match(windowSrc, /claudex-official-exports\.js/);
  assert.match(windowSrc, /refreshConnectorTools/);
  assert.match(windowSrc, /50fc2efd64d8491fadb361d3b5f5a221916f501706c6dc15e2206c4866840be8/);
  assert.match(windowSrc, /installedDesktopVersion \?\? "18\.35363\.2"/);
  assert.match(windowSrc, /permission === "display-capture"/);
  assert.match(windowSrc, /official-ui\.asar/);
  assert.match(windowSrc, /official-usercontent\.asar/);
  assert.match(windowSrc, /desktop3pPublicConfig:/);
  assert.match(windowSrc, /--app-page-origin=\$\{origin\}/);
});

test("18.35363.2 live-boot regressions: getSSHHostCommands shape, bare MCP channels, /v1/design fixtures, Spark jsx", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-design-fix-"));
  try {
    const fallback = legacyAnswers(
      () => ({ isFullScreen: () => false, webContents: { getZoomFactor: () => 1 } }) as any,
      makeAdapterContext(tempDir),
      {},
    );
    assert.deepEqual(fallback("LocalSessions.getSSHHostCommands", []), { entries: [] });

    const hostSrc = fs.readFileSync("electron/official-ui/native/host.ts", "utf8");
    assert.match(hostSrc, /"list-mcp-servers"/);
    assert.match(hostSrc, /"connect-to-mcp-server"/);

    const codeSrc = fs.readFileSync("electron/official-ui/native/code-sessions.ts", "utf8");
    assert.match(codeSrc, /revision:\s*remoteDownloadsRevision,\s*\n\s*downloads:/);

    const brandSrc = fs.readFileSync("scripts/official-ui-branding.mjs", "utf8");
    assert.ok(!brandSrc.includes("${jsxs}(\"g\","), "Spark markElement must use jsx to avoid {className:r} shadowing");

    const adapter = createApiAdapter(makeAdapterContext(tempDir), { scoped: false });
    for (const p of ["/v1/design/projects?page_size=100", "/v1/design/org/received-projects?totals_only=true"]) {
      const res = new ResponseCapture();
      const handled = await adapter(makeReq(p), res as any);
      assert.equal(handled, true);
      assert.equal(res.status, 200);
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("startup exports barrel pulls zero extra chunks and announcement widget is isolated in a fail-open ErrorBoundary", async () => {
  // @ts-expect-error Untyped ESM build script.
  const { assertCoreExportsBarrelZeroExtraChunks, generateOfficialExportsBarrel } = await import("../scripts/official-ui-resolve.mjs");
  // @ts-expect-error Untyped ESM build script.
  const { resolveOfficial18Root } = await import("../scripts/official-ui-packaged-resources.mjs");
  const ionAssetsDir = path.join(resolveOfficial18Root(process.cwd()), "ion-dist/assets/v1");
  const barrel = generateOfficialExportsBarrel(ionAssetsDir);

  assert.doesNotThrow(() => assertCoreExportsBarrelZeroExtraChunks(ionAssetsDir, barrel));
  assert.deepEqual(Object.keys(barrel.barrels).sort(), [
    "claudex-official-api-exports.js",
    "claudex-official-dispatch-exports.js",
    "claudex-official-exports.js",
    "claudex-official-markdown-exports.js",
    "claudex-official-status-exports.js",
    "claudex-official-usage-exports.js",
  ]);
  assert.ok(!barrel.code.includes("claudexElicitationForm"));
  assert.ok(!barrel.code.includes("HealthMetric"));

  const announcementsSrc = fs.readFileSync("scripts/official-host/announcement-panel.mjs", "utf8");
  const staticImports = [...announcementsSrc.matchAll(/\bfrom\s*["']([^"']+)["']/g)].map((m) => m[1]);
  assert.deepEqual(staticImports, ["./claudex-official-exports.js"]);
  assert.match(announcementsSrc, /import\(["']\.\/claudex-official-markdown-exports\.js["']\)/);

  const hostApiSrc = fs.readFileSync("scripts/official-ui-host-api.mjs", "utf8");
  assert.match(hostApiSrc, /class ClaudexAnnouncementBoundary extends __claudexComponent/);
  assert.match(hostApiSrc, /ClaudexAnnouncementBoundary,\{\s*resetKey:accountId/);
  assert.match(hostApiSrc, /ClaudexAnnouncementBoundary,\{\s*resetKey:notice\.notice\?\.id/);

  const elicitationSrc = fs.readFileSync("scripts/official-ui-host-code-elicitation.mjs", "utf8");
  assert.ok(
    !elicitationSrc.includes("import{claudexElicitationForm,claudexElicitationLink}from"),
    "coworkCards must lazy-load elicitation forms rather than statically pulling cc32965c2",
  );
  assert.match(elicitationSrc, /__claudexLazy\(\(\)=>import\("\.\/\$\{resolvedFormsFile\}"\)/);
});

test("18.35363.2 chat protocol bootstrap gates, model_selector/:surface, feedback types, and Web allowlists", async (t) => {
  const { legacyReplyFeedbackTypes } = await import("../shared/official-reply-feedback");
  const {
    isOfficialUiAction,
    isOfficialUiChatAction,
    isOfficialUiQuery,
    officialUiRequestLimit,
  } = await import("../shared/official-ui-web");
  const { organizationUuid } = await import("../electron/official-ui/api/context");

  // 1. 5 new 18.35363.2 reply feedback types map to exact protobuf enum numbers.
  for (const [key, num] of [
    ["flag/art-audio", 30],
    ["flag/art-pacing", 31],
    ["flag/art-footage", 32],
    ["flag/art-unclear", 33],
    ["flag/art-wordy", 34],
  ] as const) {
    assert.equal(legacyReplyFeedbackTypes.get(key), num);
  }

  // 2. Bootstrap disables gzip completion compression and enables load-shed title generation.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-proto-18-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = makeAdapterContext(root, {
    modelCatalog: async () => ({
      defaultModel: "gpt-6.2-sol",
      items: [{ id: "gpt-6.2-sol", displayName: "Sol", description: "", sort: 0, efforts: ["low", "high"], defaultEffort: "high" }],
    }),
  });
  const boot = await bootstrapOf(ctx);
  const gzipWindow = boot.growthbook.features["1123121231"]?.defaultValue;
  assert.ok(gzipWindow && gzipWindow.min_bytes > gzipWindow.max_bytes);
  assert.equal(gzipWindow.keep_tools, false);
  assert.equal(boot.growthbook.features["2016217141"]?.defaultValue?.claudeai_title_generation, true);

  // 3. GET /api/organizations/:org/model_selector/:surface returns { model_selector_config, model_selector_state }.
  const adapter = createApiAdapter(ctx, { scoped: false });
  const org = organizationUuid(ctx.account().id);
  const environments = new ResponseCapture();
  await adapter(makeReq(`/v1/environment_providers/private/organizations/${org}/environments?limit=1000`), environments as any);
  assert.equal(environments.status, 200);
  assert.deepEqual(environments.bodyJson(), { environments: [], has_more: false });
  const msRes = new ResponseCapture();
  assert.equal(
    await adapter(makeReq(`/api/organizations/${org}/model_selector/chat?locale=zh-CN`), msRes as any),
    true,
  );
  assert.equal(msRes.status, 200);
  const msJson = msRes.bodyJson();
  assert.ok(Array.isArray(msJson.model_selector_config));
  assert.ok(Array.isArray(msJson.model_selector_state));
  assert.equal(msJson.model_selector_state.find((s: { id: string }) => s.id === "chat")?.model, "gpt-6.2-sol");

  const wrongOrgRes = new ResponseCapture();
  assert.equal(
    await adapter(makeReq(`/api/organizations/${organizationUuid("other-account")}/model_selector/chat`), wrongOrgRes as any),
    true,
  );
  assert.equal(wrongOrgRes.status, 404);

  // 4. Web allowlists cover high-frequency 18.35363.2 endpoints and 2 MiB retry limit.
  const convId = "22222222-2222-4222-8222-222222222222";
  assert.equal(isOfficialUiQuery("GET", `/api/organizations/${org}/chat_conversations/${convId}/composer_notices`), true);
  assert.equal(isOfficialUiQuery("GET", `/api/organizations/${org}/notification/preferences`), true);
  assert.equal(isOfficialUiQuery("GET", `/api/organizations/${org}/model_selector/chat`), true);
  assert.equal(isOfficialUiQuery("GET", `/api/organizations/${org}/sync/github/auth`), true);
  assert.equal(isOfficialUiQuery("GET", `/v1/environment_providers/private/organizations/${org}/mcp_servers/tools`), true);
  assert.equal(isOfficialUiAction("POST", `/api/organizations/${org}/reflections/time_spent`), true);
  assert.equal(isOfficialUiChatAction("POST", `/api/organizations/${org}/reflections/time_spent`), true);
  assert.equal(isOfficialUiChatAction("POST", `/api/banners/noble_quasar_1/dismiss`), true);
  assert.equal(isOfficialUiAction("POST", `/api/organizations/${org}/chat_conversations/${convId}/stop_response?via=join`), true);
  assert.equal(isOfficialUiAction("PUT", `/api/organizations/${org}/chat_conversations/${convId}?via=auto`), true);
  assert.equal(
    officialUiRequestLimit("POST", `/api/organizations/${org}/chat_conversations/${convId}/retry_completion`),
    2 * 1024 * 1024,
  );
  assert.equal(
    officialUiRequestLimit("POST", `/api/organizations/${org}/chat_conversations/${convId}/retry_completion2`),
    2 * 1024 * 1024,
  );
});

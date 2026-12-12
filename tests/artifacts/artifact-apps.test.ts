import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BrowserWindow } from "electron";
import {
  ArtifactAppInstaller,
  assertContainedPath,
  buildMacInfoPlist,
  buildMacLauncherScript,
  escapePlistXml,
  sanitizeArtifactAppFilename,
  shellSingleQuote,
  type WindowsShortcutLinkOptions,
} from "../../electron/artifacts/artifact-app-installer";
import {
  ArtifactAppPermissionStore,
  artifactAppCapabilities,
  artifactAppDevicePermissions,
  mapElectronPermissionToDevices,
  type PermissionCapableSession,
} from "../../electron/artifacts/artifact-app-permissions";
import {
  ArtifactAppWindowManager,
  buildArtifactAppWindowOptions,
  launchArtifactAppFromArgs,
  parseArtifactAppLaunchArg,
} from "../../electron/artifacts/artifact-app-window";
import { registerArtifactAppsNative } from "../../electron/official-ui/native/artifact-apps";
import type { NativeHandler, NativeHost } from "../../electron/official-ui/native/host";

const tmpRoot = (t: test.TestContext) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-artifact-apps-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const uuidA = "11111111-2222-4333-8444-555555555555";
const uuidB = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const orgUuid = "99999999-8888-4777-8666-555555555555";

function createMockNativeHost(options?: {
  accountId?: string;
  readOnly?: boolean;
  callerWindow?: BrowserWindow;
}) {
  let accountId = options?.accountId ?? "account-1";
  let identity = { tag: 1 };
  const handlers = new Map<string, NativeHandler>();
  const emitted: { domain: string; event: string; args: unknown[] }[] = [];
  const emittedTo: {
    window: BrowserWindow;
    domain: string;
    event: string;
    args: unknown[];
  }[] = [];

  const host = {
    origin: "http://127.0.0.1:43210",
    caller: options?.callerWindow,
    window: options?.callerWindow,
    ctx: {
      root: "/tmp/claudex-test",
      readOnly: options?.readOnly ?? false,
      account: () => (accountId ? { id: accountId } : undefined),
      sessionIdentity: () => identity,
      isCurrent: () => true,
      listConversations: async () => [],
    },
    on(op: string, handler: NativeHandler) {
      handlers.set(op, handler);
      return host;
    },
    emit(domain: string, event: string, ...args: unknown[]) {
      emitted.push({ domain, event, args });
    },
    emitTo(
      window: BrowserWindow,
      domain: string,
      event: string,
      ...args: unknown[]
    ) {
      emittedTo.push({ window, domain, event, args });
    },
  };

  return {
    host: host as unknown as NativeHost,
    handlers,
    emitted,
    emittedTo,
    call: (op: string, ...args: unknown[]) => {
      const fn = handlers.get(op);
      assert.ok(fn, `Missing handler for ${op}`);
      return fn(...args);
    },
    setCaller: (win: BrowserWindow | undefined) => {
      host.caller = win;
      host.window = win;
    },
    switchAccount: (nextAccountId: string) => {
      accountId = nextAccountId;
      identity = { tag: identity.tag + 1 };
    },
  };
}

function createFakeBrowserWindow(initialUrl = "http://127.0.0.1:43210") {
  let destroyed = false;
  let title = "";
  let alwaysOnTop = false;
  let shown = false;
  let focused = false;
  let loadedUrl = initialUrl;
  const closedListeners: (() => void)[] = [];
  const ipcHandlers = new Map<string, (...args: unknown[]) => unknown>();
  const sentMessages: { channel: string; args: unknown[] }[] = [];

  let permReqHandler: Parameters<
    PermissionCapableSession["setPermissionRequestHandler"]
  >[0] = null;
  let permCheckHandler: Parameters<
    PermissionCapableSession["setPermissionCheckHandler"]
  >[0] = null;

  const fakeSession: PermissionCapableSession = {
    setPermissionRequestHandler(handler) {
      permReqHandler = handler;
    },
    setPermissionCheckHandler(handler) {
      permCheckHandler = handler;
    },
  };

  const win = {
    isDestroyed: () => destroyed,
    setTitle: (next: string) => {
      title = next;
    },
    getTitle: () => title,
    setAlwaysOnTop: (flag: boolean) => {
      alwaysOnTop = flag;
    },
    isAlwaysOnTop: () => alwaysOnTop,
    getBounds: () => ({ x: 0, y: 0, width: 1080, height: 760 }),
    show: () => {
      shown = true;
    },
    hide: () => {
      shown = false;
    },
    focus: () => {
      focused = true;
    },
    setVisibleOnAllWorkspaces: () => {},
    setIgnoreMouseEvents: () => {},
    loadURL: async (url: string) => {
      loadedUrl = url;
    },
    once: (event: string, listener: () => void) => {
      if (event === "closed") closedListeners.push(listener);
    },
    close: () => {
      destroyed = true;
      for (const listener of closedListeners.splice(0)) listener();
    },
    webContents: {
      session: fakeSession,
      on: () => {},
      setWindowOpenHandler: () => {},
      send: (channel: string, ...args: unknown[]) => {
        sentMessages.push({ channel, args });
      },
      ipc: {
        handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
          ipcHandlers.set(channel, fn);
        },
        removeHandler: (channel: string) => {
          ipcHandlers.delete(channel);
        },
      },
    },
  };

  return {
    win: win as unknown as BrowserWindow,
    get state() {
      return { destroyed, title, alwaysOnTop, shown, focused, loadedUrl };
    },
    ipcHandlers,
    sentMessages,
    get permReqHandler() {
      return permReqHandler;
    },
    get permCheckHandler() {
      return permCheckHandler;
    },
  };
}

test("macOS ArtifactAppInstaller creates valid .app bundle, updates title, and uninstalls cleanly", (t) => {
  const root = tmpRoot(t);
  const userDataDir = path.join(root, "userData");
  const macAppsDir = path.join(root, "Applications", "Claudex Apps");
  const perms = new ArtifactAppPermissionStore(
    path.join(userDataDir, "artifact-apps"),
  );
  const hostBin = "/Applications/Claudex's App.app/Contents/MacOS/Claudex";
  let clock = 1000;
  const installer = new ArtifactAppInstaller({
    userDataDir,
    macAppsDir,
    hostExecutablePath: hostBin,
    platform: "darwin",
    permissions: perms,
    now: () => clock++,
  });

  const installed = installer.install({
    artifactUuid: uuidA,
    title: 'Design <Studio> & "Tools"',
    orgUuid,
  });
  assert.equal(installed.status, "installed");
  assert.equal(installed.app.bundleId, `dev.claudex.desktop.artifact-app.${uuidA}`);
  assert.ok(installed.app.installPath.startsWith(macAppsDir));
  assert.ok(installed.app.installPath.endsWith(".app"));
  assert.equal(installer.isInstalled(uuidA), true);

  // Verify Info.plist XML escaping and bundle structure
  const plist = fs.readFileSync(
    path.join(installed.app.installPath, "Contents", "Info.plist"),
    "utf8",
  );
  assert.match(plist, /Design &lt;Studio&gt; &amp; &quot;Tools&quot;/);
  assert.match(plist, new RegExp(`<string>${uuidA}</string>`));
  assert.equal(
    fs.readFileSync(
      path.join(installed.app.installPath, "Contents", "PkgInfo"),
      "utf8",
    ),
    "APPL????",
  );
  assert.ok(
    fs.existsSync(
      path.join(installed.app.installPath, "Contents", "Resources", "app.icns"),
    ),
  );

  // Verify launcher script is executable and safely single-quoted
  const launcherPath = path.join(
    installed.app.installPath,
    "Contents",
    "MacOS",
    "artifact-app",
  );
  const launcherScript = fs.readFileSync(launcherPath, "utf8");
  assert.match(launcherScript, /^#!\/bin\/sh\n/);
  assert.ok(launcherScript.includes(`'--artifact-app=${uuidA}'`));
  assert.ok(launcherScript.includes(shellSingleQuote(hostBin)));
  assert.equal(fs.statSync(launcherPath).mode & 0o111, 0o111);

  // Second install without replace returns alreadyInstalled
  assert.equal(
    installer.install({ artifactUuid: uuidA, title: "Ignored" }).status,
    "alreadyInstalled",
  );

  // Grant a permission then update app title -> old bundle removed, new created
  perms.grant(uuidA, "notifications");
  assert.equal(perms.isGranted(uuidA, "notifications"), true);
  const oldPath = installed.app.installPath;
  const updated = installer.update(uuidA, { title: "Renamed Board" });
  assert.ok(updated);
  assert.equal(updated.version, 2);
  assert.notEqual(updated.installPath, oldPath);
  assert.equal(fs.existsSync(oldPath), false);
  assert.equal(fs.existsSync(updated.installPath), true);

  // Uninstall removes bundle and wipes stored permissions
  assert.equal(installer.uninstall(uuidA), true);
  assert.equal(installer.isInstalled(uuidA), false);
  assert.equal(fs.existsSync(updated.installPath), false);
  assert.equal(perms.isGranted(uuidA, "notifications"), false);
});

test("Windows ArtifactAppInstaller writes manifest, icon, and .lnk shortcuts and cleans up on uninstall", (t) => {
  const root = tmpRoot(t);
  const userDataDir = path.join(root, "userData");
  const startMenuDir = path.join(root, "StartMenu", "Claudex Apps");
  const desktopDir = path.join(root, "Desktop");
  const writtenShortcuts: {
    shortcutPath: string;
    operation: string;
    options: WindowsShortcutLinkOptions;
  }[] = [];

  const installer = new ArtifactAppInstaller({
    userDataDir,
    windowsStartMenuDir: startMenuDir,
    windowsDesktopDir: desktopDir,
    hostExecutablePath: "C:\\Program Files\\Claudex\\Claudex.exe",
    platform: "win32",
    writeShortcutLink: (shortcutPath, operation, options) => {
      writtenShortcuts.push({ shortcutPath, operation, options });
      fs.writeFileSync(shortcutPath, JSON.stringify(options), "utf8");
      return true;
    },
  });

  const result = installer.install({
    artifactUuid: uuidB,
    title: "Weekly Planner",
    places: ["startMenu", "desktop"],
  });
  assert.equal(result.status, "installed");
  assert.equal(writtenShortcuts.length, 2);
  assert.equal(result.app.shortcutPaths.length, 2);
  for (const call of writtenShortcuts) {
    assert.equal(call.options.args, `--artifact-app=${uuidB}`);
    assert.equal(
      call.options.appUserModelId,
      `dev.claudex.desktop.artifact-app.${uuidB}`,
    );
    assert.ok(fs.existsSync(call.shortcutPath));
  }
  const manifestPath = path.join(result.app.installPath, "manifest.json");
  assert.ok(fs.existsSync(manifestPath));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.artifactUuid, uuidB);
  assert.equal(manifest.args, `--artifact-app=${uuidB}`);
  assert.equal(installer.isInstalled(uuidB), true);

  assert.equal(installer.uninstall(uuidB), true);
  assert.equal(installer.isInstalled(uuidB), false);
  assert.equal(fs.existsSync(manifestPath), false);
  for (const p of result.app.shortcutPaths) {
    assert.equal(fs.existsSync(p), false);
  }
});

test("installer rejects path traversal, reserved Windows device names, symlink escapes, and oversized icons", (t) => {
  const root = tmpRoot(t);
  const installer = new ArtifactAppInstaller({
    userDataDir: path.join(root, "userData"),
    macAppsDir: path.join(root, "apps"),
    hostExecutablePath: "/usr/local/bin/claudex",
    platform: "darwin",
  });

  for (const badUuid of [
    "../escape",
    "../../etc/passwd",
    "not-a-uuid",
    `${uuidA}\0evil`,
  ]) {
    assert.throws(() =>
      installer.install({ artifactUuid: badUuid, title: "Bad" }),
    );
  }

  for (const reserved of ["CON", "NUL", "LPT1.app", "AUX", "..", "   "]) {
    const safe = sanitizeArtifactAppFilename(reserved, uuidA);
    assert.equal(safe, `Artifact-${uuidA.slice(0, 8)}`);
  }
  assert.equal(
    sanitizeArtifactAppFilename("Report\u202e/../../evil", uuidA),
    "Report . . evil",
  );
  assert.equal(escapePlistXml(`<a&"'>`), "&lt;a&amp;&quot;&apos;&gt;");
  assert.throws(() =>
    buildMacLauncherScript("/bin/echo\0bad", uuidA),
  );
  assert.match(
    buildMacInfoPlist({
      bundleId: "dev.claudex.test",
      title: "A & B",
      artifactUuid: uuidA,
      version: 1,
    }),
    /<string>A &amp; B<\/string>/,
  );

  // Oversized icon rejected
  assert.throws(
    () =>
      installer.install({
        artifactUuid: uuidA,
        title: "Huge Icon",
        iconBytes: Buffer.alloc(2 * 1024 * 1024 + 1),
      }),
    /2 MiB/,
  );

  // Path containment & symlink escape rejected
  const managed = path.join(root, "managed");
  const outside = path.join(root, "outside");
  fs.mkdirSync(managed, { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  assert.throws(() => assertContainedPath(managed, path.join(managed, "..", "outside")));
  const link = path.join(managed, "evil-link");
  fs.symlinkSync(outside, link);
  assert.throws(() => assertContainedPath(managed, path.join(link, "app.app")));
});

test("ArtifactAppPermissionStore enforces strict default-deny, manifest non-elevation, node API tiers, and Electron 45 display-capture", async (t) => {
  const root = tmpRoot(t);
  const store = new ArtifactAppPermissionStore(root);

  // All capabilities and device permissions default to denied
  const initial = store.getState(uuidA);
  for (const cap of artifactAppCapabilities) {
    assert.equal(initial.capabilities[cap], "denied");
    assert.equal(store.isGranted(uuidA, cap), false);
  }
  for (const dev of artifactAppDevicePermissions) {
    assert.equal(initial.devices[dev], "denied");
    assert.equal(store.isDeviceGranted(uuidA, dev), false);
  }

  // Declaring manifest capabilities MUST NEVER auto-grant them
  const declared = store.declare(
    uuidA,
    JSON.stringify({
      permissions: ["notifications", "menu-bar", "overlay", "full-access"],
    }),
  );
  assert.deepEqual(declared.declared, [
    "notifications",
    "tray",
    "floatingWindow",
    "fullAccess",
  ]);
  for (const cap of artifactAppCapabilities) {
    assert.equal(store.isGranted(uuidA, cap), false);
  }

  // Requesting without prompt or with user denial stays denied
  assert.equal(await store.request(uuidA, "shortcuts"), "denied");
  assert.equal(
    await store.request(uuidA, "shortcuts", async () => false),
    "denied",
  );
  assert.equal(store.isGranted(uuidA, "shortcuts"), false);

  // Explicit user approval grants permission; wire alias maps cleanly
  assert.equal(
    await store.request(uuidA, "overlay", async () => true),
    "granted",
  );
  assert.equal(store.isGranted(uuidA, "floatingWindow"), true);
  assert.equal(store.isGranted(uuidA, "overlay"), true);

  // Node API 3-tier gating
  assert.equal(store.canInvokeNodeApi(uuidA, "os", "platform").allowed, true);
  assert.equal(
    store.canInvokeNodeApi(uuidA, "window", "setVisibleOnAllWorkspaces").allowed,
    true,
  );
  assert.equal(store.canInvokeNodeApi(uuidA, "notification", "show").allowed, false);
  assert.equal(store.canInvokeNodeApi(uuidA, "fs", "readFile").allowed, false);
  assert.equal(store.canInvokeNodeApi(uuidA, "unknown", "hack").allowed, false);

  // Electron 45 "display-capture" vs "media" separation
  assert.deepEqual(mapElectronPermissionToDevices("display-capture"), [
    "display-capture",
  ]);
  assert.deepEqual(
    mapElectronPermissionToDevices("media", { mediaTypes: ["video"] }),
    ["camera"],
  );
  assert.deepEqual(
    mapElectronPermissionToDevices("media", { mediaTypes: ["audio", "video"] }),
    ["microphone", "camera"],
  );
  assert.equal(
    mapElectronPermissionToDevices("media", { mediaTypes: [] }),
    undefined,
  );

  // Session permission handler attachment
  const fakeWin = createFakeBrowserWindow();
  const detach = store.attachSessionPermissions(
    fakeWin.win.webContents.session,
    uuidA,
    {
      allowedOrigins: ["http://127.0.0.1:43210"],
      promptDevicePermission: async (_uuid, perm) => perm === "display-capture",
    },
  );
  const check = fakeWin.permCheckHandler!;
  const request = fakeWin.permReqHandler!;

  // Granting camera does NOT grant Electron 45 display-capture
  store.grantDevice(uuidA, "camera");
  assert.equal(
    check(null, "media", "http://127.0.0.1:43210", { mediaType: "video" }),
    true,
  );
  assert.equal(
    check(null, "display-capture", "http://127.0.0.1:43210", {}),
    false,
  );
  // Foreign origin is ALWAYS denied even for granted camera
  assert.equal(
    check(null, "media", "https://evil.example", { mediaType: "video" }),
    false,
  );

  // Interactive request for display-capture approves and persists
  const displayGranted = await new Promise<boolean>((resolve) => {
    request(null, "display-capture", resolve, {
      requestingUrl: "http://127.0.0.1:43210/code/artifact/" + uuidA,
    });
  });
  assert.equal(displayGranted, true);
  assert.equal(
    check(null, "display-capture", "http://127.0.0.1:43210", {}),
    true,
  );

  // Interactive request for microphone is declined by prompt
  const micGranted = await new Promise<boolean>((resolve) => {
    request(null, "media", resolve, {
      requestingUrl: "http://127.0.0.1:43210/code/artifact/" + uuidA,
      mediaTypes: ["audio"],
    });
  });
  assert.equal(micGranted, false);

  detach();
  assert.equal(fakeWin.permReqHandler, null);
  assert.equal(fakeWin.permCheckHandler, null);
});

test("electron/artifact-app-preload.ts has zero Electron-45-removed Node shims", () => {
  const source = fs.readFileSync(
    path.resolve("electron/artifact-app-preload.ts"),
    "utf8",
  );
  const codeOnly = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
  for (const forbidden of [
    /from\s+["'](?:node:)?(?:events|timers|url|fs|path|buffer)["']/,
    /require\(["'](?:node:)?(?:events|timers|url|fs|path|buffer)["']\)/,
    /\bsetImmediate\b/,
    /\bclearImmediate\b/,
    /\bBuffer\b/,
  ]) {
    assert.doesNotMatch(codeOnly, forbidden);
  }
  assert.match(codeOnly, /claudeDesktopArtifactPane/);
  assert.match(codeOnly, /ArtifactAppPage_\$_reportAbout/);
  assert.match(codeOnly, /claude-page:host-tools-hello/);
  assert.match(codeOnly, /__claudeDesktop/);
});

test("launchArtifactAppFromArgs validates args, checks install & account state, and opens sandboxed window", async (t) => {
  const root = tmpRoot(t);
  const userDataDir = path.join(root, "userData");
  const perms = new ArtifactAppPermissionStore(
    path.join(userDataDir, "artifact-apps"),
  );
  const installer = new ArtifactAppInstaller({
    userDataDir,
    macAppsDir: path.join(root, "apps"),
    hostExecutablePath: "/usr/local/bin/claudex",
    platform: "darwin",
    permissions: perms,
  });

  assert.deepEqual(parseArtifactAppLaunchArg(["electron", "."]), {
    found: false,
  });
  assert.deepEqual(
    parseArtifactAppLaunchArg(["electron", "--artifact-app=../etc/passwd"]),
    { found: true, valid: false },
  );
  assert.deepEqual(
    parseArtifactAppLaunchArg(["electron", `--artifact-app=${uuidA.toUpperCase()}`]),
    { found: true, valid: true, artifactUuid: uuidA },
  );

  let createdOptions: Electron.BrowserWindowConstructorOptions | undefined;
  const fakeWin = createFakeBrowserWindow();
  const windowManager = new ArtifactAppWindowManager({
    getOrigin: () => "http://127.0.0.1:43210",
    preloadPath: "/tmp/artifact-app-preload.cjs",
    permissions: perms,
    getOrgUuid: () => orgUuid,
    createWindow: (opts) => {
      createdOptions = opts;
      return fakeWin.win;
    },
  });

  // Not installed -> refuses launch
  const missing = await launchArtifactAppFromArgs(
    ["claudex", `--artifact-app=${uuidA}`],
    { installer, windowManager, isCurrent: () => true },
  );
  assert.equal(missing.launched, false);
  if (!missing.launched) assert.equal(missing.reason, "not_installed");

  // Install then test retired account check
  const { app } = installer.install({ artifactUuid: uuidA, title: "Canvas App" });
  const retired = await launchArtifactAppFromArgs(
    ["claudex", `--artifact-app=${uuidA}`],
    { installer, windowManager, isCurrent: () => false },
  );
  assert.equal(retired.launched, false);
  if (!retired.launched) assert.equal(retired.reason, "account_unavailable");

  // Verify hardened window options
  const opts = buildArtifactAppWindowOptions({
    app,
    preloadPath: "/tmp/artifact-app-preload.cjs",
    dark: true,
    floating: false,
  });
  assert.equal(opts.webPreferences?.sandbox, true);
  assert.equal(opts.webPreferences?.contextIsolation, true);
  assert.equal(opts.webPreferences?.nodeIntegration, false);
  assert.equal(opts.webPreferences?.webSecurity, true);
  assert.equal(opts.alwaysOnTop, false);

  // Successful launch
  const launched = await launchArtifactAppFromArgs(
    ["claudex", "--artifact-app", uuidA],
    { installer, windowManager, isCurrent: () => true },
  );
  assert.equal(launched.launched, true);
  assert.equal(createdOptions?.webPreferences?.sandbox, true);
  assert.match(fakeWin.state.loadedUrl, new RegExp(`/code/artifact/${uuidA}`));
  assert.equal(fakeWin.state.shown, true);
  windowManager.dispose();
});

test("registerArtifactAppsNative handles ArtifactApps.* and ArtifactAppPage.* EIPC contracts", async (t) => {
  const root = tmpRoot(t);
  const userDataDir = path.join(root, "userData");
  const perms = new ArtifactAppPermissionStore(
    path.join(userDataDir, "artifact-apps"),
  );
  const installer = new ArtifactAppInstaller({
    userDataDir,
    macAppsDir: path.join(root, "apps"),
    hostExecutablePath: "/usr/local/bin/claudex",
    platform: "darwin",
    permissions: perms,
  });
  const callerFake = createFakeBrowserWindow();
  const mock = createMockNativeHost({ callerWindow: callerFake.win });
  let confirmAnswer = false;
  let offeredFromCallback: readonly { artifactUuid: string; label: string }[] = [];

  const controller = registerArtifactAppsNative(mock.host, {
    userDataDir,
    installer,
    permissions: perms,
    confirmInstall: async () => confirmAnswer,
    onMenuOffersChanged: (offers) => {
      offeredFromCallback = offers;
    },
  });

  // Initial state: not installed
  assert.equal(await mock.call("ArtifactApps.isInstalled", uuidA), false);

  // Without caller window, requestInstall returns noGesture
  mock.setCaller(undefined);
  assert.equal(await mock.call("ArtifactApps.requestInstall", uuidA), "noGesture");

  // With caller window, declining confirmation returns cancelled
  mock.setCaller(callerFake.win);
  assert.equal(await mock.call("ArtifactApps.installFromPage", uuidA), "cancelled");
  assert.equal(await mock.call("ArtifactApps.isInstalled", uuidA), false);

  // Offering in menu & picking from menu
  await mock.call("ArtifactApps.offerInMenu", [
    { artifactUuid: uuidA, label: "Budget Tracker" },
    { artifactUuid: "bad-uuid", label: "Ignored" },
  ]);
  assert.deepEqual(offeredFromCallback, [
    { artifactUuid: uuidA, label: "Budget Tracker" },
  ]);
  assert.equal(controller.pickFromMenu(uuidA), true);
  assert.deepEqual(mock.emitted.at(-1), {
    domain: "ArtifactApps",
    event: "pickedInMenu",
    args: [uuidA],
  });

  // Approving confirmation installs and emits installedChanged
  confirmAnswer = true;
  assert.equal(await mock.call("ArtifactApps.requestInstall", uuidA), "installed");
  assert.equal(await mock.call("ArtifactApps.isInstalled", uuidA), true);
  assert.equal(installer.get(uuidA)?.title, "Budget Tracker");
  assert.deepEqual(mock.emitted.at(-1), {
    domain: "ArtifactApps",
    event: "installedChanged",
    args: [],
  });

  // Re-installing returns alreadyInstalled
  assert.equal(
    await mock.call("ArtifactApps.installFromPage", uuidA),
    "alreadyInstalled",
  );

  // ArtifactAppPage.* reporting handlers
  await mock.call("ArtifactAppPage.reportAbout", uuidA, {
    title: "Budget Tracker v2",
    author: { kind: "human", name: "Alice", self: true },
    when: { kind: "updated", at: "2026-12-06T00:00:00Z" },
    notice: "by_author",
  });
  await mock.call("ArtifactAppPage.reportOffered", uuidA, true);
  await mock.call("ArtifactAppPage.reportWork", uuidA, true, true);
  await mock.call("ArtifactAppPage.reportTitleRow", uuidA, true);
  await mock.call("ArtifactAppPage.reportShellDialog", true);
  await mock.call("ArtifactAppPage.reportDialogState", 1, "open");
  await mock.call("ArtifactAppPage.reportArtifactGone", uuidA, false);

  const pageState = controller.getPageState(uuidA);
  assert.equal(pageState?.about?.title, "Budget Tracker v2");
  assert.equal(pageState?.offered, true);
  assert.equal(pageState?.working, true);
  assert.equal(pageState?.asks, true);
  assert.equal(pageState?.titleRowMade, true);
  assert.equal(pageState?.shellDialogOpen, true);
  assert.deepEqual(pageState?.dialogState, { pick: 1, state: "open" });
  assert.equal(pageState?.gone, false);

  // openReport event targets specific window
  controller.openReport(callerFake.win, 2);
  assert.deepEqual(mock.emittedTo.at(-1), {
    window: callerFake.win,
    domain: "ArtifactAppPage",
    event: "openReport",
    args: [2],
  });

  // Uninstall emits installedChanged
  assert.equal(controller.uninstall(uuidA), true);
  assert.equal(await mock.call("ArtifactApps.isInstalled", uuidA), false);
  controller.dispose();
});

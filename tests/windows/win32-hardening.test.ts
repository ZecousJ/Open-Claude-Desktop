import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { Data, NtExecutable, NtExecutableResource, Resource } from "resedit";

import {
  deleteSpawnEnvKey,
  mergeSpawnEnv,
  prepareCrossPlatformSpawn,
  resolveWin32Command,
  setSpawnEnvKey,
} from "../../shared/win32-spawn";
import {
  appKey,
  neverGranted,
  tierFor,
} from "../../electron/computer-use/app-tiers";
import { ComputerUseBroker } from "../../electron/computer-use/broker";
import {
  CuaDriver,
  parseCuaAppList,
} from "../../electron/computer-use/drivers/cua-driver";
import { AppUpdater } from "../../electron/updates/updater";
import { startInstall } from "../../electron/updates/apply";
import { windowsApplyScript } from "../../electron/updates/scripts";
import { writeStaged } from "../../electron/updates/staging";
import { windowsReceiptPowerShellScript } from "../../electron/official-ui/api/windows-rest-receipts";
import { registerCodeTerminals } from "../../electron/official-ui/native/code-terminals";
import { registerCodeDetectedProjects } from "../../electron/official-ui/native/code-detected-projects";
import { TerminalController } from "../../electron/terminal/terminal-controller";
import { EngineRegistry } from "../../electron/engine/engine-registry";
import { Store } from "../../electron/store/store";
import { describeKey } from "../../electron/browser/cdp-support";
import { runOfficeProcess } from "../../electron/workspace/office-conversion";
import { desktopConnectorLink } from "../../shared/connector-links";
import { parseDeepLink } from "../../shared/deep-links";
import { parseEmailLink } from "../../shared/email-link";

registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier === "electron" &&
      context.parentURL?.endsWith("/electron/browser/chrome-extension-install.ts")
    ) {
      return {
        shortCircuit: true,
        url:
          "data:text/javascript," +
          encodeURIComponent(
            "export const app = { isPackaged: false, getAppPath: () => process.cwd(), getPath: () => process.cwd() };",
          ),
      };
    }
    return next(specifier, context);
  },
});

const { isChromeHostRegistered } = await import(
  "../../electron/browser/chrome-extension-install"
);

const sha256 = (value: Buffer | string) =>
  crypto.createHash("sha256").update(value).digest("hex");

test("mergeSpawnEnv deduplicates case-colliding keys into canonical Path on win32 without altering POSIX", () => {
  const merged = mergeSpawnEnv(
    {
      Path: "C:\\Windows\\System32",
      SystemRoot: "C:\\Windows",
      OLD_VAR: "keep",
    },
    {
      PATH: "C:\\Program Files\\nodejs;C:\\Windows\\System32",
      SYSTEMROOT: "D:\\Windows",
      old_var: undefined,
    },
    "win32",
  );
  assert.deepEqual(Object.keys(merged).sort(), ["Path", "SystemRoot"]);
  assert.equal(merged.Path, "C:\\Program Files\\nodejs;C:\\Windows\\System32");
  assert.equal(merged.SystemRoot, "D:\\Windows");

  setSpawnEnvKey(merged, "path", "C:\\Custom", "win32");
  assert.equal(merged.Path, "C:\\Custom");
  assert.equal("path" in merged, false);

  deleteSpawnEnvKey(merged, "systemroot", "win32");
  assert.equal("SystemRoot" in merged, false);

  const posix = mergeSpawnEnv({ PATH: "/usr/bin" }, { Path: "/custom" }, "darwin");
  assert.equal(posix.PATH, "/usr/bin");
  assert.equal(posix.Path, "/custom");
});

test("prepareCrossPlatformSpawn resolves .cmd/.bat shims via ComSpec and skips extensionless POSIX shims on win32", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-win32-spawn-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const binDir = path.join(tmp, "Program Files", "nodejs");
  const localBin = path.join(tmp, "project", "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(localBin, { recursive: true });

  fs.writeFileSync(path.join(binDir, "npx"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(binDir, "npx.cmd"), "@ECHO OFF\r\n");
  fs.writeFileSync(path.join(binDir, "node.exe"), "MZ");
  fs.writeFileSync(path.join(localBin, "mcp-server"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(localBin, "mcp-server.cmd"), "@ECHO OFF\r\n");

  const env = {
    Path: `${localBin};${binDir}`,
    PATHEXT: ".COM;.EXE;.BAT;.CMD",
    ComSpec: "C:\\Windows\\System32\\cmd.exe",
  };

  assert.equal(resolveWin32Command("npx", { env }), path.join(binDir, "npx.cmd"));
  assert.equal(resolveWin32Command("node", { env }), path.join(binDir, "node.exe"));

  const npxSpawn = prepareCrossPlatformSpawn(
    "npx",
    ["-y", "@modelcontextprotocol/server-fs", "C:\\Users\\Alice & Bob\\Docs"],
    { cwd: path.join(tmp, "project"), env, platform: "win32" },
  );
  assert.equal(npxSpawn.command, "C:\\Windows\\System32\\cmd.exe");
  assert.equal(npxSpawn.shell, false);
  assert.equal(npxSpawn.windowsHide, true);
  assert.equal(npxSpawn.windowsVerbatimArguments, true);
  assert.deepEqual(npxSpawn.args.slice(0, 3), ["/d", "/s", "/c"]);
  assert.ok(npxSpawn.args[3].startsWith('"') && npxSpawn.args[3].endsWith('"'));
  assert.match(npxSpawn.args[3], /\^&/);
  assert.match(npxSpawn.args[3], /Program\^ Files/);

  const shimSpawn = prepareCrossPlatformSpawn(
    "mcp-server",
    ["--token=%SECRET%"],
    { env, platform: "win32" },
  );
  assert.equal(shimSpawn.command, "C:\\Windows\\System32\\cmd.exe");
  assert.equal(shimSpawn.windowsVerbatimArguments, true);
  assert.match(shimSpawn.args[3], /\^\^\^%SECRET\^\^\^%/);

  const exeSpawn = prepareCrossPlatformSpawn("node", ["-v"], {
    env,
    platform: "win32",
  });
  assert.equal(exeSpawn.command, path.join(binDir, "node.exe"));
  assert.deepEqual(exeSpawn.args, ["-v"]);
  assert.equal(exeSpawn.windowsVerbatimArguments, undefined);

  assert.throws(
    () =>
      prepareCrossPlatformSpawn("npx", ["bad\r\nwhoami"], {
        env,
        platform: "win32",
      }),
    /NUL, CR, or LF/,
  );

  const darwinSpawn = prepareCrossPlatformSpawn("npx", ["-y", "pkg"], {
    env: { PATH: binDir },
    platform: "darwin",
  });
  assert.equal(darwinSpawn.command, "npx");
  assert.deepEqual(darwinSpawn.args, ["-y", "pkg"]);
  assert.equal(darwinSpawn.windowsVerbatimArguments, undefined);
});

test("parseCuaAppList and app-tiers enforce Windows security tiers on packaged AUMID apps and target Win11 Notepad", () => {
  const apps = parseCuaAppList(
    {
      structuredContent: {
        apps: [
          {
            name: "Notepad",
            bundle_id: "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App",
            launch_path:
              "C:\\Program Files\\WindowsApps\\Microsoft.WindowsNotepad_11.2410.21.0_x64__8wekyb3d8bbwe\\Notepad\\Notepad.exe",
            pid: 3100,
            running: true,
            active: true,
          },
          {
            name: "Windows Terminal",
            bundle_id: "Microsoft.WindowsTerminal_8wekyb3d8bbwe!App",
            launch_path:
              "C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_1.21.3231.0_x64__8wekyb3d8bbwe\\WindowsTerminal.exe",
            pid: 3200,
            running: true,
            active: false,
          },
          {
            name: "Settings",
            bundle_id:
              "windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel",
            launch_path:
              "C:\\Windows\\ImmersiveControlPanel\\SystemSettings.exe",
            pid: 3300,
            running: true,
            active: false,
          },
        ],
      },
    },
    "win32",
  );

  assert.equal(appKey(apps[0].id), "notepad");
  assert.equal(tierFor({ id: apps[0].id, platform: "win32" }), "full");
  assert.equal(neverGranted({ id: apps[0].id, platform: "win32" }), false);

  assert.equal(appKey(apps[1].id), "windowsterminal");
  assert.equal(tierFor({ id: apps[1].id, platform: "win32" }), "click");

  assert.equal(appKey(apps[2].id), "systemsettings");
  assert.equal(neverGranted({ id: apps[2].id, platform: "win32" }), true);

  assert.equal(
    neverGranted({
      id: "windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel",
      platform: "win32",
    }),
    true,
  );
  assert.equal(
    tierFor({
      id: "Microsoft.WindowsTerminal_8wekyb3d8bbwe!App",
      platform: "win32",
    }),
    "click",
  );
  for (const passwordManagerAumid of [
    "AgileBits.1Password_8wekyb3d8bbwe!App",
    "1Password_7.9_x64!App",
    "8bit.bitwarden_h4e7123!App",
    "Bitwarden.Desktop!App",
    "KeePassXC.KeePassXC!App",
    "LastPass.LastPass!App",
    "Dashlane.Dashlane!App",
    "NordPass.NordPass!App",
    "ProtonPass.Desktop!App",
  ]) {
    assert.equal(
      neverGranted({ id: passwordManagerAumid, platform: "win32" }),
      true,
      passwordManagerAumid,
    );
  }
});

test("CuaDriver and ComputerUseBroker deprioritize macOS nested helper bundles while keeping Contents/MacOS apps", async () => {
  const fakeHost = {
    async request(_method: string, params: any) {
      const { name, arguments: args } = params;
      if (name === "list_apps") {
        return {
          content: [{ type: "text", text: "ok" }],
          structuredContent: {
            apps: [
              {
                name: "ChatGPT",
                bundle_id: "com.openai.codex.cli",
                launch_path:
                  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app",
                pid: 36012,
                running: true,
                active: false,
              },
              {
                name: "Docker Desktop",
                bundle_id: "com.electron.dockerdesktop",
                launch_path:
                  "/Applications/Docker.app/Contents/MacOS/Docker Desktop.app",
                pid: 81543,
                running: true,
                active: false,
              },
            ],
          },
        };
      }
      if (name === "list_windows") {
        const windows =
          args.app === "com.electron.dockerdesktop"
            ? [
                {
                  pid: 81543,
                  window_id: 601,
                  app_name: "Docker Desktop",
                  layer: 0,
                  is_on_screen: true,
                  bounds: { width: 1100, height: 750 },
                },
              ]
            : [];
        return {
          content: [{ type: "text", text: "ok" }],
          structuredContent: { windows },
        };
      }
      if (name === "get_window_state") {
        return {
          content: [
            {
              type: "text",
              text: "window_id=601 pid=81543 snapshot_id=s00000009\n- [1] AXButton \"Containers\"",
            },
          ],
          structuredContent: { snapshot_id: "s00000009" },
        };
      }
      return { content: [{ type: "text", text: "ok" }] };
    },
    async stop() {},
  };

  const driver = new CuaDriver(fakeHost as any, undefined, "darwin");
  const broker = new ComputerUseBroker({
    platform: "darwin",
    policy: () => ({
      enabled: true,
      allowFullControl: true,
      deniedApps: [],
      maxActionsPerTurn: null,
    }),
    settings: () =>
      ({
        enabled: true,
        allowBackground: true,
        deniedApps: [],
        grantedApps: [],
      }) as any,
    driverInstalled: () => true,
    permissionsReady: () => true,
    conversation: () => ({
      mode: "cowork",
      incognito: false,
      running: true,
      turnId: "t1",
      remote: false,
      unattended: false,
    }),
    driver,
    screenshots: {
      save: () => ({ id: "1", data: "", mimeType: "image/jpeg", scale: 1 }),
    } as any,
    installedApps: async () => [
      {
        id: "com.openai.codex",
        name: "ChatGPT",
        platform: "darwin",
        path: "/Applications/ChatGPT.app",
      },
    ],
    icon: async () => undefined,
    openApp: async () => {},
    emit: {
      request: (req) =>
        queueMicrotask(() =>
          broker.answer(req.id, {
            allow: req.apps.map((a) => a.app.id),
            deny: [],
          }),
        ),
      resolved: () => {},
      activity: () => {},
    },
    fullControl: { begin: async () => {}, update: () => {}, end: async () => {} },
    clipboard: { read: async () => "", write: async () => {} },
  });

  await broker.run("c1", {
    type: "call",
    id: 1,
    tool: "request_access",
    args: { reason: "Use apps", apps: ["ChatGPT", "Docker Desktop"] },
  });
  const granted = await broker.run("c1", {
    type: "call",
    id: 2,
    tool: "list_granted_applications",
    args: {},
  });
  const text = granted.content[0].type === "text" ? granted.content[0].text : "";
  assert.match(text, /com\.openai\.codex \(/);
  assert.doesNotMatch(text, /com\.openai\.codex\.cli/);
  assert.match(text, /com\.electron\.dockerdesktop/);

  const dockerState = await broker.run("c1", {
    type: "call",
    id: 3,
    tool: "get_app_state",
    args: { app: "Docker Desktop" },
  });
  assert.equal(dockerState.isError, undefined);
});

test("CuaDriver resolves Windows multi-PID windows across windowless siblings, preserves tokens across focus shifts, and omits macOS text on win32 errors", async () => {
  let activePid = 0;
  const clicks: any[] = [];
  let accessibilityCallbackCount = 0;

  const winHost = {
    async request(_method: string, params: any) {
      const { name, arguments: args } = params;
      if (name === "list_apps") {
        return {
          content: [{ type: "text", text: "ok" }],
          structuredContent: {
            apps: [
              {
                name: "Visual Studio Code",
                launch_path:
                  "C:\\Users\\Alice\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe",
                pid: 4100,
                running: true,
                active: activePid === 4100,
              },
              {
                name: "Visual Studio Code",
                launch_path:
                  "C:\\Users\\Alice\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe",
                pid: 8200,
                running: true,
                active: activePid === 8200,
              },
            ],
          },
        };
      }
      if (name === "list_windows") {
        return {
          content: [{ type: "text", text: "ok" }],
          structuredContent: {
            windows:
              args.pid === 8200
                ? [
                    {
                      pid: 8200,
                      window_id: 901,
                      app_name: "Code",
                      layer: 0,
                      is_on_screen: true,
                      bounds: { width: 1280, height: 800 },
                    },
                  ]
                : [],
          },
        };
      }
      if (name === "get_window_state") {
        return {
          content: [
            {
              type: "text",
              text: "window_id=901 pid=8200 snapshot_id=s1234abcd\n- [3] Button \"Explorer\"",
            },
          ],
          structuredContent: { snapshot_id: "s1234abcd" },
        };
      }
      if (name === "click") {
        clicks.push(args);
        return { content: [{ type: "text", text: "clicked" }] };
      }
      return { content: [{ type: "text", text: "ok" }] };
    },
    async stop() {},
  };

  const driver = new CuaDriver(
    winHost as any,
    () => {
      accessibilityCallbackCount++;
    },
    "win32",
  );
  const broker = new ComputerUseBroker({
    platform: "win32",
    policy: () => ({
      enabled: true,
      allowFullControl: true,
      deniedApps: [],
      maxActionsPerTurn: null,
    }),
    settings: () =>
      ({
        enabled: true,
        allowBackground: true,
        deniedApps: [],
        grantedApps: [],
      }) as any,
    driverInstalled: () => true,
    permissionsReady: () => true,
    conversation: () => ({
      mode: "cowork",
      incognito: false,
      running: true,
      turnId: "t1",
      remote: false,
      unattended: false,
    }),
    driver,
    screenshots: {
      save: () => ({ id: "1", data: "", mimeType: "image/jpeg", scale: 1 }),
    } as any,
    installedApps: async () => [
      {
        id: "Code",
        name: "Visual Studio Code",
        platform: "win32",
        path: "C:\\Users\\Alice\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe",
      },
    ],
    icon: async () => undefined,
    openApp: async () => {},
    emit: {
      request: (req) =>
        queueMicrotask(() =>
          broker.answer(req.id, {
            allow: req.apps.map((a) => a.app.id),
            deny: [],
          }),
        ),
      resolved: () => {},
      activity: () => {},
    },
    fullControl: { begin: async () => {}, update: () => {}, end: async () => {} },
    clipboard: { read: async () => "", write: async () => {} },
  });

  await broker.run("c2", {
    type: "call",
    id: 4,
    tool: "request_access",
    args: { reason: "Inspect VS Code", apps: ["Visual Studio Code"] },
  });

  const state = await broker.run("c2", {
    type: "call",
    id: 5,
    tool: "get_app_state",
    args: { app: "Visual Studio Code" },
  });
  assert.equal(state.isError, undefined);

  activePid = 8200;
  const clickRes = await broker.run("c2", {
    type: "call",
    id: 6,
    tool: "click",
    args: { app: "Visual Studio Code", element_index: 3 },
  });
  assert.equal(clickRes.isError, undefined);
  assert.equal(clicks.length, 1);
  assert.equal(clicks[0].element_token, "s1234abcd:3");

  const deniedDriver = new CuaDriver(
    {
      async request(_m: string, params: any) {
        if (params.name === "list_windows") {
          return {
            content: [{ type: "text", text: "ok" }],
            structuredContent: {
              windows: [{ pid: 99, window_id: 1, layer: 0, is_on_screen: true }],
            },
          };
        }
        return {
          isError: true,
          content: [{ type: "text", text: "Accessibility permission denied" }],
          structuredContent: { code: "ax_not_trusted" },
        };
      },
      async stop() {},
    } as any,
    () => {
      accessibilityCallbackCount++;
    },
    "win32",
  );
  const deniedRes = await deniedDriver.call(
    "get_app_state",
    { app: "99" },
    "background",
  );
  assert.equal(deniedRes.isError, true);
  assert.equal(accessibilityCallbackCount, 0);
  const errText =
    deniedRes.content[0].type === "text" ? deniedRes.content[0].text : "";
  assert.match(errText, /Windows UI Automation/);
  assert.doesNotMatch(errText, /macOS/);
});

test("Windows OTA updater falls back from win-app to win-nsis for per-machine installs, launches via Explorer ShellExecute, and refreshes afterSign driver hashes", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-win-ota-"));
  const installDir = path.join(tmp, "ProgramFiles-Claudex");
  t.after(() => {
    try {
      fs.chmodSync(installDir, 0o755);
    } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  fs.mkdirSync(path.join(installDir, "resources"), { recursive: true });
  fs.chmodSync(installDir, 0o555);

  const appZip = Buffer.from("app-pack-payload");
  const nsisExe = Buffer.from("nsis-installer-payload");
  const downloaded: string[] = [];

  const updater = new AppUpdater({
    userData: path.join(tmp, "userData"),
    currentVersion: "0.0.87",
    platform: "win32",
    arch: "x64",
    packaged: true,
    windowsInstallDir: installDir,
    installed: async () => ({ runtime: "45.6.1", keep: "b".repeat(64) }),
    fetchRelease: async () => ({
      latestVersion: "0.0.88",
      downloadUrl: "https://claudex.zecous.cn/downloads/Claudex-Setup-0.0.88.exe",
      sha256: sha256(nsisExe),
      appPack: {
        url: "https://claudex.zecous.cn/downloads/Claudex-0.0.88-x64-app.zip",
        sha256: sha256(appZip),
        runtime: "45.6.1",
        keep: "b".repeat(64),
      },
    }),
    download: async ({ url, file }) => {
      downloaded.push(url);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, url.endsWith(".zip") ? appZip : nsisExe);
    },
  });

  const checked = await updater.check();
  assert.equal(checked.status.phase, "ready");
  assert.equal(updater.staged()?.kind, "win-nsis");
  assert.deepEqual(downloaded, [
    "https://claudex.zecous.cn/downloads/Claudex-Setup-0.0.88.exe",
  ]);

  const writableInstall = path.join(tmp, "WritableThenLocked");
  fs.mkdirSync(path.join(writableInstall, "resources"), { recursive: true });
  const epermUpdater = new AppUpdater({
    userData: path.join(tmp, "userData2"),
    currentVersion: "0.0.87",
    platform: "win32",
    arch: "x64",
    packaged: true,
    windowsInstallDir: writableInstall,
    installed: async () => ({ runtime: "45.6.1", keep: "b".repeat(64) }),
    prepareWindowsAppPack: async () => {
      const err: NodeJS.ErrnoException = new Error("EPERM: operation not permitted");
      err.code = "EPERM";
      throw err;
    },
    fetchRelease: async () => ({
      latestVersion: "0.0.88",
      downloadUrl: "https://claudex.zecous.cn/downloads/Claudex-Setup-0.0.88.exe",
      sha256: sha256(nsisExe),
      appPack: {
        url: "https://claudex.zecous.cn/downloads/Claudex-0.0.88-x64-app.zip",
        sha256: sha256(appZip),
        runtime: "45.6.1",
        keep: "b".repeat(64),
      },
    }),
    download: async ({ url, file }) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, url.endsWith(".zip") ? appZip : nsisExe);
    },
  });
  const epermResult = await epermUpdater.check();
  assert.equal(epermResult.status.phase, "ready");
  assert.equal(epermUpdater.staged()?.kind, "win-nsis");

  assert.doesNotMatch(windowsApplyScript, /Wait-Process/);
  assert.match(windowsApplyScript, /Get-Process -Id \$ProcessId/);
  assert.match(windowsApplyScript, /\[System\.IO\.File\]::WriteAllText\(\$Ready, 'ready'\)/);
  assert.match(windowsApplyScript, /Get-AuthenticodeSignature/);
  assert.match(windowsApplyScript, /Read-PackVersion \(Join-Path \$InstallDir 'resources'\)/);
  assert.match(windowsApplyScript, /\/S \/currentuser \/D=\$InstallDir/);
  assert.match(windowsApplyScript, /\/S \/D=\$InstallDir/);

  const updates = path.join(tmp, "updates");
  fs.mkdirSync(updates, { recursive: true });
  const stagedFile = path.join(updates, "Claudex-Setup-0.0.88.exe");
  fs.writeFileSync(stagedFile, nsisExe);
  const staged = {
    version: "0.0.88",
    kind: "win-nsis" as const,
    file: stagedFile,
    sha256: sha256(nsisExe),
    stagedAt: 1,
    attempts: 0,
  };
  writeStaged(updates, staged);
  const spawns: { command: string; args: string[] }[] = [];
  await startInstall({
    dir: updates,
    staged,
    relaunch: true,
    pid: 4242,
    execPath: "C:\\Program Files\\Claudex\\Claudex.exe",
    platform: "win32",
    env: { SystemRoot: "C:\\Windows" },
    spawnImpl: ((command: string, args: string[]) => {
      spawns.push({ command, args });
      const child: any = new EventEmitter();
      child.stderr = new EventEmitter();
      queueMicrotask(() => child.emit("close", 0));
      return child;
    }) as any,
  });
  assert.equal(spawns.length, 1);
  const decoded = Buffer.from(spawns[0].args.at(-1)!, "base64").toString("utf16le");
  assert.match(decoded, /Document\.Application\.ShellExecute/);
  assert.match(decoded, /-Ready /);

  const appOutDir = path.join(tmp, "win-unpacked");
  const cuDir = path.join(appOutDir, "resources", "computer-use");
  const docDir = path.join(appOutDir, "resources", "document-runtime", "program");
  fs.mkdirSync(cuDir, { recursive: true });
  fs.mkdirSync(docDir, { recursive: true });
  fs.writeFileSync(path.join(docDir, "soffice.exe"), "MZ-soffice");
  fs.writeFileSync(path.join(docDir, "soffice.bin"), "MZ-soffice-bin");

  const reSignedDriver = Buffer.from("MZ-resigned-cua-driver-pe-binary");
  fs.writeFileSync(path.join(cuDir, "cua-driver.exe"), reSignedDriver);
  fs.writeFileSync(
    path.join(cuDir, "manifest.json"),
    JSON.stringify({
      driver: "cua-driver",
      version: "0.73.3",
      platform: "win32",
      executable: "cua-driver.exe",
      executableSha256: "0".repeat(64),
      installedFiles: { "cua-driver.exe": "0".repeat(64) },
      args: ["mcp"],
      env: { base: {}, fullControl: {} },
      tools: [],
    }),
  );

  const iconPath = path.resolve("build/icon.ico");
  const iconBytes = fs.readFileSync(iconPath);
  const iconFile = Data.IconFile.from(iconBytes);
  const pe = NtExecutable.createEmpty();
  const res = NtExecutableResource.from(pe);
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((item) => item.data),
  );
  const vi = Resource.VersionInfo.createEmpty();
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    { ProductName: "Claudex", FileDescription: "Claudex" },
  );
  vi.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(path.join(appOutDir, "Claudex.exe"), Buffer.from(pe.generate()));

  const windowsResourcesModule = "../../scripts/release/windows-resources.mjs";
  const { default: afterSign } = (await import(windowsResourcesModule)) as {
    default: (ctx: unknown) => Promise<void>;
  };
  await afterSign({
    electronPlatformName: "win32",
    appOutDir,
    packager: {
      appInfo: { productFilename: "Claudex", productName: "Claudex" },
      getIconPath: async () => iconPath,
    },
  });

  const refreshedManifest = JSON.parse(
    fs.readFileSync(path.join(cuDir, "manifest.json"), "utf8"),
  );
  const expectedDriverSha = sha256(reSignedDriver);
  assert.equal(refreshedManifest.executableSha256, expectedDriverSha);
  assert.equal(
    refreshedManifest.installedFiles["cua-driver.exe"],
    expectedDriverSha,
  );
});

test("Windows REST receipt script avoids Add-Type C# compilation and flushes via RegistryKey.Flush", () => {
  assert.doesNotMatch(windowsReceiptPowerShellScript, /Add-Type/i);
  assert.doesNotMatch(windowsReceiptPowerShellScript, /DllImport/i);
  assert.match(windowsReceiptPowerShellScript, /\$key\.Flush\(\)/);
  assert.match(windowsReceiptPowerShellScript, /"status":"capacity"/);
});

test("WSL Code interactive terminals work end-to-end in Official UI and TerminalController", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-wsl-term-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const convId = "2f3a06f5-a30a-46a0-a914-5021272f6c23";
  const wslConv = {
    id: convId,
    title: "WSL Ubuntu Session",
    mode: "code" as const,
    cwd: "/home/alice/project",
    environment: { kind: "wsl" as const, distro: "Ubuntu" },
    providerId: "default",
    model: "gpt-6.2-sol",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };

  const store = new Store(tmp);
  store.conversations.push(wslConv as any);

  class FakeRpc extends EventEmitter {
    calls: any[] = [];
    async call(method: string, params: any) {
      this.calls.push({ method, params });
      if (method === "fs/getMetadata") return { isDirectory: true };
      if (method === "command/exec" && !params.tty)
        return { exitCode: 0, stdout: "/bin/bash\n", stderr: "" };
      if (method === "command/exec" && params.tty)
        return new Promise(() => {});
      return {};
    }
  }

  const hostRpc = new FakeRpc();
  const wslRpc = new FakeRpc();
  let wslExecutorQueried = false;
  const localEngine: any = {
    environment: { kind: "local" },
    platform: "win32",
    rpc: hostRpc,
    state: { state: "ready" },
  };
  let activeWslEngine: any = {
    environment: { kind: "wsl", distro: "Ubuntu" },
    platform: "linux",
    launcher: {
      label: "Ubuntu",
      terminalProcessExecutor() {
        wslExecutorQueried = true;
        return async () => {};
      },
    },
    rpc: wslRpc,
    state: { state: "ready" },
  };

  const registry = new EngineRegistry(() => localEngine);
  registry.bind({ onEvent: () => () => {} } as any);
  (registry as any).forConversation = () => activeWslEngine;
  (registry as any).running = () => activeWslEngine;

  const controller = new TerminalController(store, localEngine, () => {}, "win32");
  assert.deepEqual(controller.shellChoices(convId), {
    shells: [],
    defaultId: "",
  });

  const handlers = new Map<string, (...args: any[]) => Promise<any>>();
  registerCodeTerminals({
    ctx: {
      account: () => ({ id: "acct-1" }),
      sessionIdentity: () => "sess-1",
      localLoadConversation: async (id: string) =>
        id === convId ? wslConv : undefined,
      localCall: async (name: string, ...args: any[]) => {
        if (name === "terminalStart")
          return controller.start(args[0], args[1], args[2]);
        if (name === "terminalResize")
          return controller.resize(args[0], args[1], args[2], args[3]);
        if (name === "terminalList") return controller.list(args[0]);
        if (name === "terminalClose") return controller.close(args[0], args[1]);
        throw new Error(`Unexpected localCall: ${name}`);
      },
      onEvent: () => () => {},
    },
    on: (name: string, fn: (...args: any[]) => Promise<any>) =>
      handlers.set(name, fn),
    emit: () => {},
  } as any);

  const started = await handlers.get("LocalSessions.startShellPty")!(
    `local_${convId}`,
    100,
    30,
    "user",
    "/home/alice/project",
    false,
    { shell: "cmd.exe" },
  );
  assert.equal(started.ok, true);
  assert.equal(started.shell, "/bin/bash");
  assert.equal(wslExecutorQueried, true);
  assert.equal(hostRpc.calls.length, 0);
  assert.ok(wslRpc.calls.some((c) => c.method === "fs/getMetadata"));

  activeWslEngine = {
    ...activeWslEngine,
    environment: { kind: "wsl", distro: "Debian" },
  };
  await assert.rejects(
    controller.start(convId),
    /WSL distribution isn't available/,
  );
  await controller.reset();
});

test("registerCodeDetectedProjects reads Windows %APPDATA%/%LOCALAPPDATA% and blocks UNC shares", async (t) => {
  const origPlatform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const prevAppData = process.env.APPDATA;
  const prevLocalAppData = process.env.LOCALAPPDATA;
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-win-proj-"));

  t.after(() => {
    Object.defineProperty(process, "platform", origPlatform);
    if (prevAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = prevAppData;
    if (prevLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  Object.defineProperty(process, "platform", {
    ...origPlatform,
    value: "win32",
  });
  const appData = path.join(tmpHome, "AppData", "Roaming");
  const localAppData = path.join(tmpHome, "AppData", "Local");
  process.env.APPDATA = appData;
  process.env.LOCALAPPDATA = localAppData;

  const vsRepo = path.join(tmpHome, "Documents", "vs-repo");
  const zedRepo = path.join(tmpHome, "Documents", "zed-repo");
  fs.mkdirSync(path.join(vsRepo, ".git"), { recursive: true });
  fs.writeFileSync(path.join(vsRepo, "package.json"), "{}");
  fs.mkdirSync(zedRepo, { recursive: true });
  fs.writeFileSync(path.join(zedRepo, "Cargo.toml"), "");

  const vscdbDir = path.join(appData, "Code", "User", "globalStorage");
  fs.mkdirSync(vscdbDir, { recursive: true });
  const vsDb = new DatabaseSync(path.join(vscdbDir, "state.vscdb"));
  vsDb.exec("CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value BLOB);");
  vsDb
    .prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)")
    .run(
      "history.recentlyOpenedPathsList",
      JSON.stringify({
        entries: [
          { folderUri: pathToFileURL(vsRepo).href },
          { folderUri: "file://remote-server/share/evil-repo" },
        ],
      }),
    );
  vsDb.close();

  const zedDir = path.join(localAppData, "Zed", "db", "0-stable");
  fs.mkdirSync(zedDir, { recursive: true });
  const zedDb = new DatabaseSync(path.join(zedDir, "db.sqlite"));
  zedDb.exec("CREATE TABLE workspaces (paths TEXT, timestamp INTEGER);");
  zedDb
    .prepare("INSERT INTO workspaces VALUES (?, ?)")
    .run([zedRepo, "\\\\remote-server\\share\\unc-repo"].join("\n"), 10);
  zedDb.close();

  let getDetected!: () => Promise<any[]>;
  const isDetected = registerCodeDetectedProjects(
    {
      ctx: { log: () => {} },
      on(_op: string, fn: () => Promise<any[]>) {
        getDetected = fn;
      },
    },
    tmpHome,
  );

  const detected = await getDetected();
  const realVs = fs.realpathSync(vsRepo);
  const realZed = fs.realpathSync(zedRepo);
  assert.deepEqual(
    detected.map((p) => ({ path: p.path, source: p.source })).sort((a, b) => a.source.localeCompare(b.source)),
    [
      { path: realVs, source: "vscode" },
      { path: realZed, source: "zed" },
    ],
  );
  assert.equal(isDetected(realVs), true);
  assert.equal(isDetected(realZed), true);
});

test("Windows Chrome extension registry check, browser cmd key mapping, cold-start protocol links, and LibreOffice tree kill work cleanly", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-张三-profile-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const hostDirectory = path.join(tmp, "chrome-native-host");
  fs.mkdirSync(hostDirectory, { recursive: true });
  const installedBinary = path.join(hostDirectory, "claudex-chrome-host.exe");
  const manifestPath = path.join(hostDirectory, "cn.zecous.claudex.json");
  fs.writeFileSync(installedBinary, "MZ");
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({
      name: "cn.zecous.claudex",
      description: "Claudex Chrome bridge",
      path: installedBinary,
      type: "stdio",
      allowed_origins: [
        "chrome-extension://ihinfgaomlffmklfhabkikjhlbehmekf/",
      ],
    }),
  );

  const regCalls: { cmd: string; args: readonly string[] }[] = [];
  const ok = isChromeHostRegistered(
    {
      hostDirectory,
      manifestPath,
      binaryPath: installedBinary,
      installedBinary,
      bundlePath: tmp,
      registry: true,
    },
    ((cmd: string, args: readonly string[]) => {
      regCalls.push({ cmd, args });
      return Buffer.alloc(0);
    }) as any,
  );
  assert.equal(ok, true);
  assert.equal(regCalls.length, 1);
  assert.equal(regCalls[0].cmd, "reg.exe");
  assert.equal(regCalls[0].args[0], "add");
  assert.ok(regCalls[0].args.includes(manifestPath));
  assert.ok(manifestPath.includes("张三"));

  assert.equal(describeKey("cmd+a", "win32").modifiers, 2);
  assert.equal(describeKey("command+v", "win32").modifiers, 2);
  assert.equal(describeKey("cmd+a", "linux").modifiers, 2);
  assert.equal(describeKey("meta+a", "win32").modifiers, 4);
  assert.equal(describeKey("cmd+a", "darwin").modifiers, 4);
  assert.deepEqual(describeKey("cmd+a", "darwin").commands, ["selectAll"]);

  const emailHref = `claudex://sign-in#email=alice%40example.com&request_id=${"a".repeat(64)}&code=123456`;
  assert.equal(parseEmailLink(emailHref)?.email, "alice@example.com");
  assert.equal(
    desktopConnectorLink("claudex://settings/connectors?connector=github"),
    "github",
  );
  assert.deepEqual(parseDeepLink("claudex://code/new?q=hello"), {
    kind: "new",
    mode: "code",
    prompt: "hello",
  });

  const coldStartProbe = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `
      import fs from "node:fs";
      import { registerHooks } from "node:module";
      Object.defineProperty(process, "platform", { value: "win32" });
      process.argv = ["C:\\\\Program Files\\\\Claudex\\\\Claudex.exe", "claudex://code/new?q=win32-cold-start"];
      const source = fs.readFileSync(new URL("./electron/app/start-app.ts", ${JSON.stringify(pathToFileURL(path.resolve(".") + "/").href)}), "utf8");
      const mocks = {};
      for (const match of source.matchAll(/import\\s*\\{([^}]+)\\}\\s*from\\s*"([^"]+)"/g)) {
        const [, names, specifier] = match;
        if (specifier.startsWith("../../shared/")) continue;
        mocks[specifier] = Object.fromEntries(names.split(",").map((n) => n.trim()).filter(Boolean).map((n) => [n, () => {}]));
      }
      const state = { activeAccount: undefined, accountRetirement: { accountActivationIdentity: 1, accountRetiring: false }, started: false };
      mocks["./main-state"] = { mainState: state };
      mocks.electron = {
        app: { isPackaged: true, isReady: () => false, on: () => {}, whenReady: () => ({ then: () => {} }) },
        dialog: {}, nativeTheme: {}, powerMonitor: {}, protocol: {}, session: {},
      };
      globalThis.__coldMocks = mocks;
      registerHooks({
        resolve(specifier, context, next) {
          if (context.parentURL?.endsWith("/electron/app/start-app.ts") && mocks[specifier]) {
            return {
              shortCircuit: true,
              url: "data:text/javascript," + encodeURIComponent(
                "const m=globalThis.__coldMocks[" + JSON.stringify(specifier) + "];" +
                Object.keys(mocks[specifier]).map((k) => "export const " + k + "=m." + k + ";").join("")
              ),
            };
          }
          return next(specifier, context);
        },
      });
      const { startApp } = await import("./electron/app/start-app.ts");
      startApp();
      process.stdout.write(JSON.stringify(state.pendingDeepLink));
      `,
    ],
    { cwd: path.resolve("."), encoding: "utf8" },
  );
  assert.equal(coldStartProbe.status, 0, coldStartProbe.stderr);
  const recordedDeepLink = JSON.parse(coldStartProbe.stdout);
  assert.equal(recordedDeepLink.href, "claudex://code/new?q=win32-cold-start");
  assert.deepEqual(recordedDeepLink.link, {
    kind: "new",
    mode: "code",
    prompt: "win32-cold-start",
  });

  const spawnedCommands: { file: string; args: string[] }[] = [];
  const controller = new AbortController();
  const fakeExecFile: any = (
    file: string,
    args: string[],
    _opts: any,
    cb: (err: any) => void,
  ) => {
    spawnedCommands.push({ file, args });
    if (file === "taskkill.exe") {
      queueMicrotask(() => cb(null));
      return { pid: 9999 };
    }
    const child = { pid: 5432 };
    controller.signal.addEventListener(
      "abort",
      () => {
        const abortErr: any = new Error("The operation was aborted");
        abortErr.code = "ABORT_ERR";
        cb(abortErr);
      },
      { once: true },
    );
    return child;
  };

  const running = runOfficeProcess(
    "C:\\Program Files\\Claudex\\resources\\document-runtime\\program\\soffice.exe",
    ["--headless"],
    {
      signal: controller.signal,
      platform: "win32",
      execFileImpl: fakeExecFile,
    },
  );
  controller.abort();
  await assert.rejects(running, /aborted/);
  assert.equal(spawnedCommands.length, 2);
  assert.deepEqual(spawnedCommands[1], {
    file: "taskkill.exe",
    args: ["/PID", "5432", "/T", "/F"],
  });
});

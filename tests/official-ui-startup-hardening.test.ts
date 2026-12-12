import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  isRecoverableStablePortError,
  proxyRulesFromResolved,
  savedOfficialLocale,
} from "../electron/official-ui/startup-recovery";
import { startOfficialUiServer } from "../electron/official-ui/server";

const tmpRoots: string[] = [];
test.after(() => {
  for (const root of tmpRoots) fs.rmSync(root, { recursive: true, force: true });
});

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-startup-hardening-"));
  tmpRoots.push(dir);
  return dir;
}

test("savedOfficialLocale defaults to zh-Hans and honors saved profile locale", () => {
  const root = makeRoot();
  const uiRoot = path.join(root, "official-ui");
  const profile = path.join(root, "profile-a");
  fs.mkdirSync(path.join(uiRoot, "ui", "i18n", "dynamic"), { recursive: true });
  fs.mkdirSync(profile, { recursive: true });
  for (const loc of ["en-US", "zh-Hans"]) {
    fs.writeFileSync(path.join(uiRoot, "ui", "i18n", `${loc}.json`), "{}");
    fs.writeFileSync(path.join(uiRoot, "ui", "i18n", "dynamic", `${loc}.json`), "{}");
  }

  // No settings file yet -> zh-Hans default.
  assert.equal(savedOfficialLocale(profile, uiRoot), "zh-Hans");

  // Legacy zh-CN -> maps to zh-Hans.
  fs.writeFileSync(
    path.join(profile, "settings.json"),
    JSON.stringify({ locale: "zh-CN" }),
  );
  assert.equal(savedOfficialLocale(profile, uiRoot), "zh-Hans");

  // Explicit en-US is respected.
  fs.writeFileSync(
    path.join(profile, "settings.json"),
    JSON.stringify({ locale: "en-US" }),
  );
  assert.equal(savedOfficialLocale(profile, uiRoot), "en-US");

  // Corrupt JSON falls back cleanly without throwing.
  fs.writeFileSync(path.join(profile, "settings.json"), "{broken");
  assert.equal(savedOfficialLocale(profile, uiRoot), "zh-Hans");
});

test("isRecoverableStablePortError matches EADDRINUSE, EACCES, and corrupt saved origin only", () => {
  const inUse = Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" });
  const acc = Object.assign(new Error("listen EACCES"), { code: "EACCES" });
  const corrupt = new Error("The saved account interface origin could not be read.");
  const refused = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  const missingUi = new Error("Official UI resources are missing");

  assert.equal(isRecoverableStablePortError(inUse), true);
  assert.equal(isRecoverableStablePortError(acc), true);
  assert.equal(isRecoverableStablePortError(corrupt), true);
  assert.equal(isRecoverableStablePortError(refused), false);
  assert.equal(isRecoverableStablePortError(missingUi), false);
  assert.equal(isRecoverableStablePortError(null), false);
});

test("proxyRulesFromResolved translates Chromium resolveProxy strings into setProxy rules", () => {
  assert.equal(proxyRulesFromResolved("DIRECT"), undefined);
  assert.equal(proxyRulesFromResolved(""), undefined);
  assert.equal(proxyRulesFromResolved("PROXY 127.0.0.1:7890"), "http://127.0.0.1:7890");
  assert.equal(
    proxyRulesFromResolved("PROXY 127.0.0.1:7890; DIRECT"),
    "http://127.0.0.1:7890",
  );
  assert.equal(
    proxyRulesFromResolved("SOCKS5 127.0.0.1:1080; HTTPS proxy.corp:443"),
    "socks5://127.0.0.1:1080,https://proxy.corp:443",
  );
  assert.equal(
    proxyRulesFromResolved("SOCKS 127.0.0.1:1080"),
    "socks4://127.0.0.1:1080",
  );
});

test("startOfficialUiServer falls back cleanly to a fresh port when requireStablePort is false", async () => {
  const root = makeRoot();
  const uiDir = path.join(root, "ui");
  fs.mkdirSync(uiDir, { recursive: true });
  fs.writeFileSync(path.join(uiDir, "index.html"), "<!doctype html><html><body>ok</body></html>");

  // Occupy a loopback port and record it in portFile.
  const blocker = http.createServer((_req, res) => res.end("busy"));
  await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", resolve));
  const blockedPort = (blocker.address() as { port: number }).port;
  const portFile = path.join(root, "official-ui-origin.port");
  fs.writeFileSync(portFile, String(blockedPort));

  try {
    // Stable port required -> throws EADDRINUSE (recoverable by window.ts fallback).
    await assert.rejects(
      () =>
        startOfficialUiServer({
          root,
          portFile,
          requireStablePort: true,
          api: () => false,
        }),
      (err: any) => err?.code === "EADDRINUSE" && isRecoverableStablePortError(err),
    );

    // Fallback without requireStablePort -> succeeds on a fresh loopback port.
    const server = await startOfficialUiServer({
      root,
      portFile,
      requireStablePort: false,
      reusePort: false,
      api: () => false,
    });
    try {
      assert.notEqual(new URL(server.origin).port, String(blockedPort));
      const res = await fetch(`${server.origin}/index.html`, {
        headers: { Cookie: "claudex_official_ui=" + server.token },
      });
      assert.equal(res.status, 200);
    } finally {
      await server.close();
    }
  } finally {
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
  }
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  resolveOfficial18Root,
  stageOfficialUserContent,
  verifyPackagedOfficialResources,
} from "../scripts/official-ui-packaged-resources.mjs";
import { deriveOfficialUiSessionTransferPreload } from "../scripts/official-ui-host-session-export.mjs";

test("native and preview assets are complete and match the 18.35363.2 sources", (t) => {
  const root = process.cwd();
  const source = resolveOfficial18Root();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-packaged-resources-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const officialUi = path.join(temp, "official-ui");
  const userContent = path.join(temp, "official-usercontent");
  for (const name of ["manifest.json", "host", "data", "main-window", "quick-window", "ui/index.html"]) {
    fs.cpSync(path.join("build/official-ui", name), path.join(officialUi, name), { recursive: true });
  }
  const mainView = fs.readFileSync(path.join(source, "app/.vite/build/mainView.js"), "utf8");
  fs.writeFileSync(path.join(officialUi, "host/official-preload.cjs"), deriveOfficialUiSessionTransferPreload(mainView));

  const cache = path.join(temp, "capture");
  fs.cpSync("build/official-usercontent", cache, { recursive: true });
  fs.writeFileSync(path.join(cache, "_next/static/chunks/obsolete.js"), "old");
  stageOfficialUserContent(cache, userContent);
  assert.equal(fs.existsSync(path.join(userContent, "_next/static/chunks/obsolete.js")), false);
  fs.copyFileSync("electron/official-ui/assets/mcp_apps.html", path.join(userContent, "mcp_apps.html"));

  const verify = () => verifyPackagedOfficialResources(root, source, { officialUi, userContent });
  assert.doesNotThrow(verify);
  const ipcFile = path.join(officialUi, "data/native-ipc-contract.json");
  const ipc = fs.readFileSync(ipcFile);
  const channels = JSON.parse(ipc);
  channels.invokes[0].arguments += 1;
  fs.writeFileSync(ipcFile, JSON.stringify(channels));
  assert.throws(verify, /native-ipc-contract/);
  fs.writeFileSync(ipcFile, ipc);

  for (const [file, error] of [
    ["official-ui/data/bootstrap-defaults.json", /bootstrap checksum mismatch/],
    ["official-ui/host/official-preload.cjs", /official-preload.cjs/],
    ["official-ui/host/main-window-preload.cjs", /main-window-preload.cjs/],
    ["official-ui/host/claudex-shim.cjs", /native shim/],
    ["official-ui/main-window/index.html", /main window resource/],
    ["official-ui/main-window/view.html", /desktop startup document/],
    ["official-ui/quick-window/quick-window.html", /Quick Entry resource/],
    ["official-ui/ui/index.html", /desktop startup document/],
    ["official-usercontent/index.html", /preview differs/],
    ["official-usercontent/mcp_apps.html", /MCP App sandbox/],
  ]) {
    const target = path.join(temp, file);
    const bytes = fs.readFileSync(target);
    const modified = Buffer.from(bytes);
    modified[0] ^= 1;
    fs.writeFileSync(target, modified);
    assert.throws(verify, error, file);
    fs.writeFileSync(target, bytes);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(userContent, "manifest.json"), "utf8"));
  const worker = manifest.assets.find(row => row.file.endsWith("/pdf.worker.min.mjs"));
  assert.ok(worker);
  fs.renameSync(path.join(userContent, worker.file), path.join(temp, "worker"));
  assert.throws(verify, /resource set mismatch/);
  fs.renameSync(path.join(temp, "worker"), path.join(userContent, worker.file));
  fs.writeFileSync(path.join(userContent, "unexpected.js"), "extra");
  assert.throws(verify, /resource set mismatch/);
  fs.unlinkSync(path.join(userContent, "unexpected.js"));
  assert.doesNotThrow(verify);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import {
  applyOfficialUiHostSessionExport,
  deriveOfficialUiHostSessionExportModule,
  deriveOfficialUiSessionTransferPreload,
  hostSessionExportTarget,
} from "../scripts/official-ui-host-session-export.mjs";

const official18Root =
  process.env.CLAUDEX_OFFICIAL_18_ROOT ??
  "work/official-18.35363.2";

test("18.35363.2/ion-dist natively includes desktop session export and ZIP picker", () => {
  const v1 = path.join(official18Root, "ion-dist/assets/v1");
  const chunk = fs.readFileSync(path.join(v1, hostSessionExportTarget), "utf8");
  assert.ok(chunk.includes("runSessionExport"));
  assert.ok(chunk.includes("import-zip-choose-file"));
  assert.equal(deriveOfficialUiHostSessionExportModule(hostSessionExportTarget, chunk), chunk);
  const res = applyOfficialUiHostSessionExport(v1);
  assert.equal(res.nativeIn18, true);
  assert.equal(res.file, hostSessionExportTarget);
});

test("the localhost transfer bridge on 18.35363.2 mainView.js preserves app bridge and never exposes remote auth", () => {
  const preload = fs.readFileSync(path.join(official18Root, "app/.vite/build/mainView.js"), "utf8");
  const derived = deriveOfficialUiSessionTransferPreload(preload);
  const match = derived.match(/Ge=(e=>\{[\s\S]*?\}),Ke=/);
  assert.ok(match, "Expected transformed Ge=e=>{...} bridge in derived preload");
  const body = match[1];
  const methods = {
    previewSessionExport() {},
    previewExportKinds() {},
    confirmImportedSessionResume() {},
    startAuth() {},
    fetchRemoteExport() {},
  };
  const expose = (hostname, top, originalApp) => {
    const target = {};
    vm.runInNewContext(`(${body})(target)`, {
      target,
      We: methods,
      window: { location: { hostname } },
      h: () => top,
      xe: () => originalApp,
    });
    return target["claude.settings"]?.ClaudeAiImport;
  };
  const local = expose("localhost", true, false);
  assert.equal(local.previewSessionExport, methods.previewSessionExport);
  assert.equal(local.previewExportKinds, methods.previewExportKinds);
  assert.equal(local.confirmImportedSessionResume, methods.confirmImportedSessionResume);
  assert.equal(local.startAuth, undefined);
  assert.equal(local.fetchRemoteExport, undefined);
  assert.equal(expose("localhost", false, false), undefined);
  assert.equal(expose("claude.ai", true, false), undefined);
  assert.equal(expose("localhost", true, true), methods);
});

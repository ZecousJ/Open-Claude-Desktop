import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { classifyTccFolderKind } from "../electron/official-ui/native/tcc-folder";

test("official folder classification matches protected roots without matching sibling prefixes", () => {
  const home = path.resolve("/tmp/claudex-tcc-test");
  assert.equal(classifyTccFolderKind(path.join(home, "Desktop", "work"), home, "darwin"), "desktop");
  assert.equal(classifyTccFolderKind(path.join(home, "Documents"), home, "darwin"), "documents");
  assert.equal(classifyTccFolderKind(path.join(home, "Downloads", "one"), home, "darwin"), "downloads");
  assert.equal(classifyTccFolderKind(path.join(home, "Library", "Mobile Documents", "com~apple~CloudDocs", "one"), home, "darwin"), "icloud");
  assert.equal(classifyTccFolderKind(path.join(home, "Library", "CloudStorage", "one"), home, "darwin"), "cloudStorage");
  assert.equal(classifyTccFolderKind(path.join(home, "Desktop-other"), home, "darwin"), null);
  assert.equal(classifyTccFolderKind(path.join(home, "Desktop", "..", "elsewhere"), home, "darwin"), null);
});

test("macOS TCC folder classification returns null on Windows and Linux", () => {
  const home = path.resolve("/tmp/claudex-tcc-test");
  for (const platform of ["win32", "linux"] as const) {
    assert.equal(classifyTccFolderKind(path.join(home, "Desktop", "work"), home, platform), null);
    assert.equal(classifyTccFolderKind(path.join(home, "Documents"), home, platform), null);
    assert.equal(classifyTccFolderKind(path.join(home, "Downloads", "one"), home, platform), null);
  }
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { resolveOfficial18Root } from "../../scripts/official-ui-packaged-resources.mjs";
import {
  applyOfficialUiHostCompletion,
  applyOfficialUiParityPostBrand,
  createAssetsChunkIndex,
  parityOwnedAssets,
  verifyStaticNamedImports,
} from "../../scripts/official-ui-parity-pipeline.mjs";

const raw = path.join(resolveOfficial18Root(), "ion-dist/assets/v1");
const assembled = path.resolve("build/official-ui");

test("the production transform sequence also works on the unbranded official modules", () => {
  const index = createAssetsChunkIndex(raw);
  applyOfficialUiHostCompletion(index);
  applyOfficialUiParityPostBrand(index);
  for (const [file, source] of parityOwnedAssets) {
    index.map.set(path.basename(file), fs.readFileSync(source, "utf8"));
  }
  const changed = [...index.dirty].filter((file) => index.has(file));
  for (const name of changed) {
    execFileSync(process.execPath, ["--input-type=module", "--check"], {
      input: index.get(name),
      stdio: "pipe",
    });
  }
  verifyStaticNamedImports(index.map, changed);
});

// An ESM export alias is visible to importers, never to code in its own module.
function unboundHelpers(file) {
  const program = ts.createProgram([file], { allowJs: true, noLib: true, noResolve: true, types: [] });
  const source = program.getSourceFile(file);
  const checker = program.getTypeChecker();
  const missing = new Set();
  function visit(node) {
    if (ts.isIdentifier(node) && /^_*[Cc]laudex\w+/.test(node.text)) {
      const parent = node.parent;
      if (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) return;
      if (parent.propertyName === node || (parent.name === node && !ts.isShorthandPropertyAssignment(parent))) return;
      if (!checker.resolveName(node.text, node, ts.SymbolFlags.Value | ts.SymbolFlags.Alias, true))
        missing.add(node.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return [...missing];
}

test("the shipped renderer resolves its injected helpers in their actual module scopes", () => {
  const directory = path.join(assembled, "ui/assets/v1");
  for (const name of fs.readdirSync(directory)) {
    if (!name.endsWith(".js")) continue;
    const file = path.join(directory, name);
    if (!/\b_*[Cc]laudex\w+/.test(fs.readFileSync(file, "utf8"))) continue;
    assert.deepEqual(unboundHelpers(file), [], name);
  }
});

test("the shipped preload parses as CommonJS", () => {
  execFileSync(process.execPath, ["--check", path.join(assembled, "host/official-preload.cjs")]);
});

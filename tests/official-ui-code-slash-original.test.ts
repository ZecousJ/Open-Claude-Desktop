import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const assets = path.resolve("build/official-ui/ui/assets/v1");
function source(name: string) {
  return ts.createSourceFile(name, fs.readFileSync(path.join(assets, name), "utf8"), ts.ScriptTarget.Latest, true);
}
function declarations(file: ts.SourceFile, names: string[]) {
  return file.statements.flatMap(node => {
    if (ts.isFunctionDeclaration(node) && node.name && names.includes(node.name.text))
      return [node.getText(file)];
    if (ts.isVariableStatement(node))
      return node.declarationList.declarations.filter(d => names.includes(d.name.getText(file)))
        .map(d => "const " + d.getText(file) + ";");
    return [];
  }).join("\n");
}

test("the original menu requests the active folder for a draft and the session id for an existing session", async () => {
  const scopes: unknown[] = [];
  const command = { name: "lint", kind: "skill", description: "Lint", argumentHint: "[path]" };
  const menu = source("cc183b3ab-B8NjHe_7.js");
  const cache = source("vendor-query-PL9KtGLc.js");
  const query = vm.runInNewContext([
    declarations(cache, ["B", "ie", "H", "ae", "re"]),
    "const m=B;",
    declarations(menu, ["W", "U", "G", "q"]),
    "q",
  ].join("\n"), {
    l: (value: unknown) => value,
    i: { getSupportedCommands(scope: { cwd?: string; sessionId?: string }) {
      scopes.push({ ...scope });
      if (scope.cwd === "/unavailable") throw Error("The skill catalog is offline.");
      return scope.cwd || scope.sessionId ? [command] : [];
    } },
  });
  assert.deepEqual(await query(null, null), []);
  assert.deepEqual(await query("/fixture", null), [command]);
  assert.deepEqual(await query("/fixture", "local_fixture"), [command]);
  await assert.rejects(query("/unavailable", null), /catalog is offline/);
  assert.deepEqual(scopes, [
    { cwd: undefined, sessionId: undefined },
    { cwd: "/fixture", sessionId: undefined },
    { cwd: undefined, sessionId: "local_fixture" },
    { cwd: "/unavailable", sessionId: undefined },
  ]);
});

test("the original Code registry supplies saved-only commands and aliases independently of the local skill list", () => {
  const file = source("cabc2328b-0sggmqn_.js");
  const registry = vm.runInNewContext(
    declarations(file, ["i", "a", "o", "s", "c", "l", "u", "d", "f"]) + "\nf",
    { n: (descriptors: unknown) => descriptors },
  ) as { name: string; aliases?: string[]; argumentHint?: string; gate: (capabilities: object) => boolean }[];
  const draft = { hostInterceptSurface: true, isLocalSession: false, hasSession: false, ipc: {} };
  const saved = { ...draft, hasSession: true, isLocalSession: true, canForkSession: true, subtaskCommand: false, ipc: { applyFlagSettings: true } };
  const find = (name: string) => {
    const command = registry.find((entry) => entry.name === name);
    assert.ok(command);
    return command;
  };
  assert.equal(find("model").gate(draft), true);
  assert.equal(find("model").argumentHint, "[model-id]");
  assert.equal(find("permissions").aliases?.includes("allowed-tools"), true);
  for (const name of ["rename", "status", "copy", "autocompact", "output-style"]) {
    assert.equal(find(name).gate(draft), false);
    assert.equal(find(name).gate(saved), true);
  }
  assert.equal(find("tasks").gate({ ...saved, sidePanes: true }), true);
  assert.equal(find("tasks").gate({ ...draft, sidePanes: true }), false);
  assert.equal(find("subtask").gate(saved), false);
});

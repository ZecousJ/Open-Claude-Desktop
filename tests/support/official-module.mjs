import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export function shippedModule(name) {
  const source = fs.readFileSync(path.resolve("build/official-ui/ui/assets/v1", name), "utf8");
  const tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  return {
    source,
    declarations(...names) {
      return names.map(key => {
        const fn = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === key);
        assert.ok(fn, `Missing ${key} in ${name}`);
        return fn.getText(tree);
      }).join("\n");
    },
  };
}

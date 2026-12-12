import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { useId, useRef, useState } from "react";
import { c as useMemoCache } from "react/compiler-runtime";
import { jsx, jsxs } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import {
  applyOfficialUiHostExtensionPreview,
  hostExtensionPreviewFiles,
} from "../scripts/official-ui-host-extension-preview.mjs";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";

const directory = path.join(resolveOfficial18Root(), "ion-dist/assets/v1");
const raw = file => fs.readFileSync(path.join(directory, file), "utf8");
const originals = new Map(hostExtensionPreviewFiles.map(file => [file, raw(file)]));
const patched = new Map(originals);
applyOfficialUiHostExtensionPreview(patched);

function declarations(source, select) {
  const tree = ts.createSourceFile("extension.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  return tree.statements.flatMap(node => {
    if (ts.isFunctionDeclaration(node) && select(node.name.text)) return [node.getText()];
    if (ts.isVariableStatement(node)) {
      return node.declarationList.declarations
        .filter(declaration => select(declaration.name.getText()))
        .map(declaration => "const " + declaration.getText() + ";");
    }
    return [];
  }).join("\n");
}

const memo = declarations(raw("shared-frame-Dx_BMxXU.js"), name => /^[JKIGN][0-9]$/.test(name) && name !== "J9");
function component(file, names, globals) {
  const code = declarations(patched.get(file), name => names.includes(name));
  return vm.runInNewContext(memo + "\n" + code + "\n" + names.at(-1), {
    J8: Symbol.for("react.memo_cache_sentinel"), J9: useMemoCache,
    s: jsx, ...globals,
  });
}

test("the desktop preview installs a selected package without enabling directory installs", () => {
  const Preview = component("c1cbc13cc-d-44vquY.js", ["F"], {
    g: () => true,
    k: () => ({ isDirectoryEnabled: false }),
    P: ({ directoryServer }) => jsx("button", { children: directoryServer.onDiskPath ?? "directory" }),
  });
  const render = directoryServer => renderToStaticMarkup(jsx(Preview, { directoryServer }));
  assert.equal(render({ manifest: {}, onDiskPath: "/selected.mcpb" }), "<button>/selected.mcpb</button>");
  assert.equal(render({ manifest: {} }), "");
  assert.equal(render({ onDiskPath: "/selected.mcpb" }), "");
});

test("all extension roles must be uniquely resolved before any module is written", () => {
  for (const file of originals.keys()) {
    assert.notEqual(patched.get(file), originals.get(file));
    const missing = new Map(originals);
    missing.set(file, "changed source");
    const before = new Map(missing);
    assert.throws(() => applyOfficialUiHostExtensionPreview(missing), /expected 1 match, got 0/);
    assert.deepEqual(missing, before);
  }
  const file = hostExtensionPreviewFiles[0];
  const duplicate = new Map(originals);
  duplicate.set("duplicate.js", originals.get(file));
  assert.throws(() => applyOfficialUiHostExtensionPreview(duplicate), /expected 1 match, got 2/);
});

const missing = component("c8e3f1bbb-PxsxuN0k.js", ["q", "ve"]);

test("a required secret may be left unchanged, but an explicit empty value is missing", () => {
  const manifest = { user_config: { key: { required: true, sensitive: true } } };
  assert.equal(missing({ manifest, userConfig: {} }), true);
  assert.equal(missing({ manifest, userConfig: {}, savedSecrets: ["key"] }), false);
  assert.equal(missing({ manifest, userConfig: { key: "" }, savedSecrets: ["key"] }), true);
  manifest.user_config.key.sensitive = false;
  assert.equal(missing({ manifest, userConfig: {}, savedSecrets: ["key"] }), true);
});

test("an untouched saved secret is masked and clearing its field removes the placeholder", () => {
  const Form = component("cff43335f-BYOTOosD.js", ["k", "j", "M"], {
    n: useId, a: useRef, o: useState,
    v: () => ({ formatMessage: ({ defaultMessage }) => defaultMessage }),
    g: () => ({ addError: assert.fail }),
    C: missing,
    d: "input",
    m: ({ children, disabled }) => jsx("button", { disabled, children }),
    y: ({ defaultMessage }) => defaultMessage,
    t: (...values) => values.filter(Boolean).join(" "),
    r: (type, children) => jsxs(type, { children }),
    c: (type, className, children, key) =>
      (Array.isArray(children) ? jsxs : jsx)(type, { className, children }, key),
    l: (...values) => values,
    e: jsxs,
  });
  const manifest = {
    name: "Demo",
    user_config: { token: { type: "string", title: "Token", sensitive: true, required: true } },
  };
  const render = (userConfig, savedSecrets) => {
    const html = renderToStaticMarkup(jsx(Form, { manifest, settings: { userConfig, savedSecrets } }));
    return JSDOM.fragment(html).querySelector("input");
  };
  const saved = render({}, ["token"]);
  assert.equal(saved.type, "password");
  assert.equal(saved.value, "");
  assert.equal(saved.placeholder, "••••••••");
  assert.equal(render({}, []).placeholder, "");
  assert.equal(render({ token: "" }, ["token"]).placeholder, "");
  assert.equal(render({ token: "replacement" }, ["token"]).value, "replacement");
});

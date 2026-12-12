import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { tsImport } from "tsx/esm/api";
import ts from "typescript";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";

const { injectDesktop3pPublicConfig } = await tsImport("../electron/official-ui/server.ts", import.meta.url);
const configModule = "assets/v1/shared-1-qLGsD3NA.js";

function readConfig(directory, config) {
  const source = fs.readFileSync(path.join(directory, configModule), "utf8");
  const tree = ts.createSourceFile(configModule, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const resolver = tree.statements.find(node =>
    ts.isFunctionDeclaration(node) && node.getText().includes("window.__DESKTOP_3P_PUBLIC_CONFIG__"));
  assert.ok(resolver, "official desktop configuration resolver");
  const html = injectDesktop3pPublicConfig("<head></head>", config);
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  try {
    const context = dom.getInternalVMContext();
    for (const script of dom.window.document.scripts) vm.runInContext(script.textContent, context);
    const { userContentRendererUrl, mcpAppsSandboxProxyUrl, replSandboxUrl, pagesSandboxUrl } =
      vm.runInContext(`(${resolver.getText()})()`, context);
    return { userContentRendererUrl, mcpAppsSandboxProxyUrl, replSandboxUrl, pagesSandboxUrl };
  } finally {
    dom.window.close();
  }
}

test("official preview, REPL, Pages and MCP App endpoints follow the desktop public configuration", () => {
  const official = path.join(resolveOfficial18Root(), "ion-dist");
  const assembled = "build/official-ui/ui";
  const defaults = readConfig(official);
  assert.equal(defaults.userContentRendererUrl, "https://www.claudeusercontent.com");
  assert.equal(defaults.mcpAppsSandboxProxyUrl, "https://sandbox.claudemcpcontent.com/mcp_apps");
  assert.deepEqual(readConfig(assembled), defaults);

  for (const origin of ["http://localhost:5200", "https://www.claudeusercontent.com"]) {
    const configured = {
      userContentRendererUrl: origin,
      mcpAppsSandboxProxyUrl: origin + "/mcp_apps",
    };
    assert.deepEqual(readConfig(assembled, configured), {
      ...configured, replSandboxUrl: origin, pagesSandboxUrl: origin,
    });
  }
});

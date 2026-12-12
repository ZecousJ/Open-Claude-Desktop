import { after } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import { resolveOfficial18Root } from "../../scripts/official-ui-packaged-resources.mjs";

const assets = path.join(resolveOfficial18Root(), "ion-dist/assets/v1");
export const original = file => fs.readFileSync(path.join(assets, file), "utf8");

const page = new JSDOM("<!doctype html><body></body>", { url: "https://projects.invalid/" });
const globals = ["window", "document", "location", "localStorage", "sessionStorage"];
const saved = globals.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
for (const name of globals) globalThis[name] = page.window[name];
after(() => {
  page.window.close();
  globals.forEach((name, index) => {
    if (saved[index]) Object.defineProperty(globalThis, name, saved[index]);
    else delete globalThis[name];
  });
});

const load = name => import(pathToFileURL(path.join(assets, name)));
export const frame = await load("vendor-frame-Dj8s_jIO.js");
export const query = await load("vendor-query-PL9KtGLc.js");
const compiler = await load("shared-frame-Dx_BMxXU.js");

export function rendererImports(source) {
  const bindings = {};
  for (const [, names, file] of source.matchAll(/import\{([^{}]+)\}from"\.\/((?:vendor-frame|vendor-query|shared-frame)-[^"]+\.js)"/g)) {
    const exports = file.startsWith("vendor-frame") ? frame : file.startsWith("vendor-query") ? query : compiler;
    for (const name of names.split(",")) {
      const [exported, local = exported] = name.split(" as ");
      bindings[local] = exports[exported];
    }
  }
  return bindings;
}

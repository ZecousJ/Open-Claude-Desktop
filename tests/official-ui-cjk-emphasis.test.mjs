import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";
import { deriveCjkEmphasisModule, cjkEmphasisTarget } from "../scripts/official-ui-cjk-emphasis.mjs";

const root = path.join(resolveOfficial18Root(), "ion-dist/assets/v1");
const original = fs.readFileSync(path.join(root, cjkEmphasisTarget), "utf8");
const renderer = deriveCjkEmphasisModule(cjkEmphasisTarget, original);

test("the original Markdown processor handles CJK closing punctuation in streaming replies", async t => {
  const dom = new JSDOM("<!doctype html>", { url: "https://fixture.invalid" });
  t.after(() => dom.window.close());
  for (const key of ["window", "document", "navigator", "Element", "Node", "HTMLElement", "MutationObserver"]) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
    t.after(() => saved ? Object.defineProperty(globalThis, key, saved) : delete globalThis[key]);
  }
  const md = await import(path.join(root, "vendor-markdown-CQCC1NNn.js"));
  const visit = await import(path.join(root, "cde743694-D1CUVlIe.js"));
  const create = vm.runInNewContext(
    renderer.slice(renderer.indexOf("function de("), renderer.indexOf("function z(e,t,n,r)")) + ";he",
    { oe: md.r, se: md.u, D: md.a, E: visit.t },
  );
  const processor = create();
  const parse = value => processor.runSync(processor.parse(value), { value }).children[0].children;
  for (const input of ["**型号：**PWM", "**型号： **PWM", "**型号：**中文", "**型号：**"]) {
    const nodes = parse(input);
    assert.equal(nodes[0].tagName, "strong", input);
    assert.equal(nodes[0].children[0].value, "型号：");
    assert.equal(nodes.slice(1).map(node => node.value).join(""), input.replaceAll("**", "").slice(3));
  }
  for (const separator of ["\n", "\r\n"]) {
    const first = "**型号：**PWM" + separator;
    const nodes = parse(first + "**颜色：**红色");
    const bold = nodes.filter(node => node.tagName === "strong");
    assert.deepEqual(Array.from(bold, node => node.children[0].value), ["型号：", "颜色："]);
    assert.deepEqual({ ...bold[1].position.start }, { line: 2, column: 1, offset: first.length });
    assert.equal(bold[1].position.end.offset, first.length + "**颜色：**".length);
  }
  assert.equal(parse("`**型号：**PWM`")[0].tagName, "code");
  assert.equal(parse("\\*\\*型号：**PWM")[0].value, "**型号：**PWM");
  assert.equal(parse("**正常** text")[0].tagName, "strong");
  assert.equal(parse("**型号：")[0].value, "**型号：");
  const [link] = parse("[**型号：**PWM](https://example.com)");
  assert.equal(link.properties.href, "https://example.com");
  assert.equal(link.children[0].tagName, "strong");
});

test("the processor accepts the emphasis extension only once", () => {
  assert.throws(() => deriveCjkEmphasisModule(cjkEmphasisTarget, renderer), /anchor mismatch/);
});

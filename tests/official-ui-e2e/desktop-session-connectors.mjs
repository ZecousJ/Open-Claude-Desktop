import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const knowledge = "Knowledge Fixture";
const docs = "docs-fixture";
const row = (name) => `[...document.querySelectorAll('[role=menuitemcheckbox]')].find(el => el.getBoundingClientRect().width && el.innerText.includes(${JSON.stringify(name)}))`;

async function click(cdp, expression) {
  const [x, y] = await cdp.waitFor(`(async () => {
    const el = ${expression};
    if (!el || el.getAttribute("aria-disabled") === "true") return null;
    const first = el.getBoundingClientRect();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    return r.width && r.height && Math.abs(first.y - r.y) < 0.5 && el.contains(document.elementFromPoint(x, y)) ? [x, y] : null;
  })()`);
  await cdp.mouseClick(x, y);
}

async function open(cdp) {
  await click(cdp, `[...document.querySelectorAll('button')].find(el =>
    el.getBoundingClientRect().width && /^(Add|添加)$|Add files|添加文件/.test(el.getAttribute('aria-label') ?? ''))`);
  const submenu = `[...document.querySelectorAll('[role=menuitem]')].find(el =>
    el.getBoundingClientRect().width && /Connectors|连接器/.test(el.innerText))`;
  await cdp.waitFor(`!!(${submenu})`);
  await cdp.eval(`(${submenu}).focus()`);
  await cdp.pressKey("ArrowRight", "ArrowRight", 39);
  await cdp.waitFor(`!!(${row(knowledge)})`);
}

async function toggle(cdp, name, enabled) {
  const checked = `(${row(name)})?.getAttribute('aria-checked')`;
  assert.equal(await cdp.eval(checked), String(!enabled), name);
  await click(cdp, row(name));
  await cdp.waitFor(`${checked} === '${enabled}'`);
}

export async function selectNewDesktopKnowledge(cdp) {
  await open(cdp);
  await toggle(cdp, knowledge, true);
  await cdp.pressKey("Escape", "Escape", 27);
  await cdp.pressKey("Escape", "Escape", 27);
}

export async function verifyDesktopSessionConnectors(cdp, origin, profile) {
  for (const [mode, id] of [
    ["cowork", "11111111-1111-4111-8111-111111111111"],
    ["epitaxy", "44444444-4444-4444-8444-444444444444"],
  ]) {
    const url = origin + "/" + mode + "/local_" + id;
    for (const enabled of [true, false]) {
      await cdp.send("Page.navigate", { url });
      await cdp.waitFor(`location.href === ${JSON.stringify(url)} && document.querySelector('[contenteditable=true], textarea') !== null`);
      await open(cdp);
      await toggle(cdp, knowledge, enabled);
      await toggle(cdp, docs, !enabled);
      const conversation = JSON.parse(fs.readFileSync(path.join(profile, "conversations.json"), "utf8")).find(c => c.id === id);
      assert.equal(conversation?.connectorOverrides?.knowledge_huaner_tech, enabled, mode + " knowledge");
      assert.equal(conversation?.connectorOverrides?.[docs], !enabled, mode + " connector");
    }
  }
}

import assert from "node:assert/strict";
import { Client } from "./harness.mjs";

const client = await Client.launch();
const page = client.page(0);
const created = [];
const name = `Project boundary ${Date.now().toString(36)}`;
let base;
try {
  const { body: account } = await page.api("/api/account");
  base = `/api/organizations/${account.memberships[0].organization.uuid}/projects`;
  const count = async () => {
    const response = await page.api(base + "/count");
    assert.equal(response.status, 200);
    return response.body.count;
  };
  const starting = await count();
  for (let i = starting; i < 5; i++) {
    const result = await page.api(base, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name + " fixture " + i }),
    });
    assert.equal(result.status, 201);
    created.push(result.body.uuid);
  }
  const before = await count();
  assert.ok(before >= 5);
  await page.goto("/projects");
  await page.waitFor(`__e2e.all('button,a').some(b => __e2e.visible(b) && /^(新建项目|New project|Create project)$/i.test(b.innerText.trim()))`);
  await page.eval(`__e2e.all('button,a').find(b => __e2e.visible(b) && /^(新建项目|New project|Create project)$/i.test(b.innerText.trim())).click()`);
  const screen = await page.waitFor(`document.body.innerText.match(/升级以获得无限项目|Upgrade for unlimited projects/i)?.[0] ||
    ((location.pathname.includes('/create') || document.querySelector('[role=dialog] input')) && __e2e.all('input[name=name]').some(i => __e2e.visible(i)) && 'form')`);
  assert.equal(screen, "form", `new project at ${before} active projects opened ${screen}`);
  await page.eval(`(() => {
    const el = __e2e.all('input[name=name]').find(i => __e2e.visible(i));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(name)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.waitFor(`(() => {
    const b = __e2e.all('[role=dialog] button, form button[type=submit]').find(b => __e2e.visible(b) && !b.disabled && /^(新建项目|创建项目|创建|New project|Create project|Create)$/i.test(b.innerText.trim()));
    if (b) b.click();
    return !!b;
  })()`);
  const uuid = await page.waitFor(`location.pathname.match(/\\/project\\/([a-f0-9-]{36})/i)?.[1]`, 30000);
  created.push(uuid);
  assert.equal((await page.api(base + "/" + uuid)).body.name, name);
  assert.equal(await count(), before + 1);
  console.log(`Projects list button created and saved project ${before + 1}.`);
} finally {
  try {
    for (const id of created.reverse()) await page.api(base + "/" + id, { method: "DELETE" });
  } finally {
    await client.stop();
  }
}

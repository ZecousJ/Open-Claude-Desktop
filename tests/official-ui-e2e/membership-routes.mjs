import assert from "node:assert/strict";
import { Client } from "./harness.mjs";

const client = await Client.launch();
const page = client.page(0);
try {
  const account = (await page.api("/api/account")).body;
  assert.equal(account.claudex_host_authentication?.account_uuid, account.uuid);
  const routes = [
    "/upgrade", "/upgrade/pro", "/upgrade/max/from-existing", "/upgrade/trial",
    "/downgrade", "/pricing", "/gift", "/gift/redeem",
    "/team-promo/fixture/checkout", "/offers/fixture", "/referral/fixture",
    "/create/team", "/create/team/start", "/create/enterprise", "/create/enterprise/start", "/create/enterprise/verify",
    "/create/team/billing", "/create/enterprise/seats", "/create/connectors",
    "/labs-verification/attestation", "/enterprise/order", "/enterprise/order/test-order",
  ];
  for (const route of routes) {
    await page.goto(route);
    await page.waitFor(`/^\\/(?:new|chat|cowork|epitaxy|task)(?:\\/|$)/.test(location.pathname)`);
    await page.waitFor(`!!document.querySelector('[contenteditable="true"]') || !!document.querySelector('main textarea')`);
    assert.doesNotMatch(await page.eval("document.body.innerText"), /This page ran into a problem/);
    console.log(`Redirected ${route}`);
  }

  for (const route of ["/projects", "/artifacts", "/settings/billing", "/settings/usage"]) {
    await page.goto(route);
    const settings = route.startsWith("/settings/");
    if (settings) await page.waitFor(`__e2e.all('[role=dialog],main').some(el => __e2e.visible(el) && ${route.endsWith("billing") ? "/余额|Balance/i" : "/使用情况|Usage/i"}.test(el.innerText))`);
    else assert.equal(await page.eval("location.pathname"), route);
    assert.doesNotMatch(await page.eval("document.body.innerText"), /This page ran into a problem/);
    const offers = await page.eval(`__e2e.all('button,a,[role=menuitem],[role=dialog]').filter(__e2e.visible)
      .filter(el => /^(浏览套餐|升级会员|升级套餐|升级以获得无限项目|Upgrade plan|See plans|Upgrade for unlimited projects)$/i.test(el.innerText.trim())
        || el.matches('a[href^="/upgrade"],a[href^="/pricing"],a[href^="/gift"]'))
      .map(el => el.innerText.trim())`);
    assert.deepEqual(offers, [], route);
    if (route === "/settings/billing") await page.waitFor(`__e2e.all('button,a').some(el => __e2e.visible(el) && /充值|管理账单|Top up|Add funds|Manage billing/i.test(el.innerText))`);
    console.log(`Opened ${route} without a membership action`);
  }
} finally {
  await client.stop();
}

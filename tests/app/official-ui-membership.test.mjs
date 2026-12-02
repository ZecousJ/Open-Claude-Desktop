import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { assertReviewedMembershipSurface, reviewedMembershipBuild } from "../../scripts/official-ui-membership-audit.mjs";
import { hostOfferHook, hostOfferWrapper, membershipRules } from "../../scripts/official-ui-host-membership.mjs";

test("vendor-only panels do not mount for the bound Claudex account", () => {
  const state = { account: { uuid: "a", claudex_host_authentication: { version: 1, status: "authenticated", account_uuid: "a" } } };
  const wrap = vm.runInNewContext((hostOfferHook + hostOfferWrapper).replace(/^import .*;$/gm, "") + "\n__claudexWithoutVendorOffer", {
    __claudexOfferAccount: () => state, __claudexOfferElement: (component, props) => component(props),
  });
  let mounts = 0;
  const panel = wrap(props => { mounts++; return props.name; });
  assert.equal(panel({ name: "membership" }), null);
  assert.equal(mounts, 0);
  state.account.claudex_host_authentication.account_uuid = "b";
  assert.equal(panel({ name: "membership" }), "membership");
});

test("the project list respects explicit creation policy and never assigns a vendor quota to a Claudex account", () => {
  const rule = membershipRules.find(r => r.name === "host-project-count-without-plan-fallback");
  const body = rule.after.slice(rule.after.indexOf("  const host"));
  const refuses = vm.runInNewContext(`(o, r, __claudexHostOffersDisabled) => { ${body} }`);
  for (const count of [0, 4, 5, 6, 50]) {
    assert.equal(refuses({ count }, 5, () => true), false);
    assert.equal(refuses({ count }, 5, () => false), count >= 5);
    assert.equal(refuses({ count, create_limit: { can_create: true } }, 5, () => true), false);
    assert.equal(refuses({ count, create_limit: { can_create: false } }, 5, () => true), true);
  }
});

test("an unreviewed purchase link, membership dialog or promotion fails the release check", () => {
  const review = (before, after) => assertReviewedMembershipSurface(reviewedMembershipBuild, "composer.js", before, after);
  for (const code of [
    'button({href: "/upgrade?from=action"})', 'router.push("/gift")',
    'intl({ defaultMessage: "Upgrade for unlimited projects", id: "offer" })',
    'intl({ defaultMessage: "升级会员", id: "offer" })',
    'lazy({id: "my_subscription_upsell_modal"})',
    "intl({defaultMessage: 'Upgrade to Pro', id: 'offer'})",
    'const checkout = "/upgrade?source=new-button";',
    'intl({defaultMessage: "Unavailable"})',
  ]) {
    assert.throws(() => review("", code), /Unreviewed host presentation/);
    assert.throws(() => review(code, code + ";" + code), /Unreviewed host presentation/);
    assert.doesNotThrow(() => review(code, ""));
  }
  assert.doesNotThrow(() => review("", 'button({href: "/settings/billing"}); navigate("/__claudex/checkout"); show({defaultMessage: "Update available", id: "update"}); rpc("resources/subscribe");'));
  assert.throws(() => assertReviewedMembershipSurface("next", "router.js", "", ""), /Review the membership/);
});

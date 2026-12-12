import fs from "node:fs";
import path from "node:path";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";
import { toolsOfferRules } from "./official-host/vendor-offers-tools.mjs";
import { sessionOfferRules } from "./official-host/vendor-offers-session.mjs";
import { otherOfferRules } from "./official-host/vendor-offers-other.mjs";
import { promotionsOfferRules } from "./official-host/vendor-offers-promotions.mjs";

export const membershipRevision = "claudex-membership-presentation-v2";
const router = "index-D4cbgaZ8.js";

function route(name, component, prefix = "component:") {
  return {
    file: router,
    name,
    before: prefix + component,
    after: prefix + `__claudexSubscriptionRoute(${component})`,
  };
}

const routeRules = [
  route("subscription-gift", 'ZZ("GiftRoute")'),
  route("subscription-gift-redemption", 'ZZ("GiftRedeemRoute")'),
  route("subscription-referral", 'DZ("ReferralRoute")'),
  route("vendor-enterprise-order", 'iQ("EnterpriseOrderRoute",QD("logged-out-entry"))'),
  route("team-promotion", 'qZ("TeamPromoLayoutRoute")'),
  route("organization-plan-wizard", 'qZ("CreateLayoutRoute")'),
  route("team-enrollment", 'qZ("CreateTeamLayoutRoute")', 'path:"create/team",component:'),
  route("team-onboarding-purchase", 'qZ("CreateTeamLayoutRoute")', 'id:"_teamGate",component:'),
  route("enterprise-onboarding-purchase", 'qZ("CreateEnterpriseLayoutRoute")'),
  ...["Index", "Start", "Verify"].map((step) =>
    route(
      "enterprise-enrollment-" + step.toLowerCase(),
      `qZ("CreateEnterprise${step}Route")`,
    ),
  ),
  route(
    "subscription-offer",
    'hN(()=>s(()=>import("./c71860c77-X2cw_3Td.js")))',
    'path:"offers/$offerCode",component:',
  ),
];

const projectRules = [
  {
    file: "shared-48-CmOCSwng.js",
    name: "host-project-count-without-plan-fallback",
    before: "return!r&&o?.create_limit?.can_create===!1}",
    after:
      "const host=__claudexHostOffersDisabled();return!r&&o?.create_limit?.can_create===!1&&(!host||o?.create_limit?.can_create===!1)}",
  },
  {
    file: "shared-48-CmOCSwng.js",
    name: "host-project-plan-dialog",
    before: "function Xm({isOpen:e,onClose:t}){return e?v(Zm,{onClose:t}):null}",
    after:
      "function Xm({isOpen:e,onClose:t}){const host=__claudexHostOffersDisabled();return e&&!host?v(Zm,{onClose:t}):null}",
  },
];

export const membershipRules = [
  ...routeRules,
  ...projectRules,
  ...toolsOfferRules,
  ...sessionOfferRules,
  ...promotionsOfferRules,
  ...otherOfferRules,
];

export const membershipFiles = [
  ...new Set(membershipRules.map((rule) => rule.file)),
];

export const hostOfferHook = `import { Dh as __claudexOfferAccount } from "./shared-0-Bs78JH-j.js";
function __claudexHostOffersDisabled() {
  const e = __claudexOfferAccount()?.account;
  return ${hostAuthenticatedExpression};
}
`;

export const hostOfferWrapper = `import { Qo as __claudexOfferElement } from "./vendor-frame-Dj8s_jIO.js";
function __claudexWithoutVendorOffer(Component) {
  return function ClaudexOffer(props) {
    return __claudexHostOffersDisabled() ? null : __claudexOfferElement(Component, props);
  };
}
`;

export function deriveHostMembership(file, source) {
  const rules = membershipRules.filter((rule) => rule.file === file);
  if (!rules.length) return source;
  let text = source;
  for (const { name, before, after } of rules) {
    const parts = text.split(before);
    if (parts.length !== 2) {
      throw Error(
        `Unexpected membership presentation in ${file} (${name}): expected 1 match, got ${parts.length - 1}`,
      );
    }
    text = parts.join(after);
  }
  const wrapper = rules.some((rule) =>
    rule.after.includes("__claudexWithoutVendorOffer"),
  );
  const hook =
    wrapper ||
    rules.some((rule) => rule.after.includes("__claudexHostOffersDisabled"));
  return (hook ? hostOfferHook : "") + (wrapper ? hostOfferWrapper : "") + text;
}

export function applyHostMembership(directory) {
  for (const file of membershipFiles) {
    const target = path.join(directory, file);
    fs.writeFileSync(
      target,
      deriveHostMembership(file, fs.readFileSync(target, "utf8")),
    );
  }
  return membershipRevision;
}

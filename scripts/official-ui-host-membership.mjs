import fs from "node:fs";
import path from "node:path";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";
import { toolsOfferRules } from "./official-host/vendor-offers-tools.mjs";
import { sessionOfferRules } from "./official-host/vendor-offers-session.mjs";
import { otherOfferRules } from "./official-host/vendor-offers-other.mjs";
import { promotionsOfferRules } from "./official-host/vendor-offers-promotions.mjs";

export const membershipRevision = "claudex-membership-presentation-v1";
const router = "shared-46-BL5bnnMV.js";

function route(name, component, prefix = "component: ") {
  return { file: router, name, before: prefix + component, after: prefix + `__claudexSubscriptionRoute(${component})` };
}

const routeRules = [
  route("subscription-gift", 'rn("GiftRoute")'),
  route("subscription-gift-redemption", 'rn("GiftRedeemRoute")'),
  route("subscription-referral", 'lT("ReferralRoute")'),
  route("vendor-enterprise-order", 'V6("EnterpriseOrderRoute", dE("logged-out-entry"))'),
  route("vendor-enterprise-order-link", 'V6("EnterpriseOrderRoute")'),
  route("discounted-team-enrollment", 'RI("LabsVerificationLayoutRoute")'),
  route("team-promotion", 'j$("TeamPromoLayoutRoute")'),
  route("organization-plan-wizard", 'j$("CreateLayoutRoute")'),
  route("team-enrollment", 'j$("CreateTeamLayoutRoute")', 'path: "create/team",\n    component: '),
  route("team-onboarding-purchase", 'j$("CreateTeamLayoutRoute")', 'id: "_teamGate", component: '),
  route("enterprise-onboarding-purchase", 'j$("CreateEnterpriseLayoutRoute")'),
  ...["Index", "Start", "Verify"].map(step => route("enterprise-enrollment-" + step.toLowerCase(), `j$("CreateEnterprise${step}Route")`)),
  route("subscription-offer", 'gS(() =>\n      Qr(() => import("./c71860c77-TUb4_2kX.js"), __vite__mapDeps([0]), import.meta.url),\n    )', 'path: "offers/$offerCode",\n    component: '),
];

const projectRules = [
  { file: "shared-4-Kt-jV-IU.js", name: "host-project-count-without-plan-fallback",
    before: '    { data: o } = UU(a);\n  if (r === void 0 || o === void 0) return !1;\n  let s = o.create_limit;\n  return s == null ? o.count >= r : !s.can_create;',
    after: '    { data: o } = UU(a);\n  const host = __claudexHostOffersDisabled();\n  if (r === void 0 || o === void 0) return !1;\n  let s = o.create_limit;\n  return s == null ? !host && o.count >= r : !s.can_create;' },
  { file: "shared-3-f8anTwq9.js", name: "host-project-plan-dialog",
    before: 'function QA({ isOpen: e, onClose: t }) {\n  return e ? tT(vq, { onClose: t }) : null;',
    after: 'function QA({ isOpen: e, onClose: t }) {\n  const host = __claudexHostOffersDisabled();\n  return e && !host ? tT(vq, { onClose: t }) : null;' },
];

export const membershipRules = [...routeRules, ...projectRules, ...toolsOfferRules, ...sessionOfferRules, ...promotionsOfferRules, ...otherOfferRules];
export const membershipFiles = [...new Set(membershipRules.map(rule => rule.file))];
export const hostOfferHook = `import { Q6 as __claudexOfferAccount } from "./shared-l-p-m-w-2-BMCa56Vr.js";
function __claudexHostOffersDisabled() {
  const e = __claudexOfferAccount()?.account;
  return ${hostAuthenticatedExpression};
}
`;
export const hostOfferWrapper = `import { qa as __claudexOfferElement } from "./vendor-frame-iz8L1jC9.js";
function __claudexWithoutVendorOffer(Component) {
  return function ClaudexOffer(props) {
    return __claudexHostOffersDisabled() ? null : __claudexOfferElement(Component, props);
  };
}
`;

export function deriveHostMembership(file, source) {
  const rules = membershipRules.filter(rule => rule.file === file);
  if (!rules.length) return source;
  let text = source;
  for (const { name, before, after } of rules) {
    const parts = text.split(before);
    if (parts.length !== 2) throw Error(`Unexpected membership presentation in ${file} (${name})`);
    text = parts.join(after);
  }
  const wrapper = rules.some(rule => rule.after.includes("__claudexWithoutVendorOffer"));
  const hook = wrapper || rules.some(rule => rule.after.includes("__claudexHostOffersDisabled"));
  return (hook ? hostOfferHook : "") + (wrapper ? hostOfferWrapper : "") + text;
}

export function applyHostMembership(directory) {
  for (const file of membershipFiles) {
    const target = path.join(directory, file);
    fs.writeFileSync(target, deriveHostMembership(file, fs.readFileSync(target, "utf8")));
  }
  return membershipRevision;
}

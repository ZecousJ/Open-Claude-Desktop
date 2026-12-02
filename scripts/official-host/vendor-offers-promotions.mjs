export const promotionsOfferRules = [
  {
    file: 'shared-4-Kt-jV-IU.js',
    name: 'exclude-membership-campaigns-before-placement-selection',
    before: 'function Y3(e, t) {\n  let $ = J9(139),',
    after: String.raw`function __claudexMembershipCampaign(e) {
  const content = e.content;
  if (!content) return false;
  const actions = [content.ctaAction, ...(content.ctaActions ?? []).flatMap(e => e.actions ?? [e]), ...[content.buttonHref, content.secondaryButtonHref, content.ctaHref, content.secondaryCtaHref].map(value => ({type: "href", value}))];
  return actions.some(action => {
    if (action?.type === "upgrade") return true;
    if (action?.type !== "href" || typeof action.value !== "string") return false;
    let url;
    try { url = new URL(action.value, globalThis.location?.origin || "https://claude.ai"); }
    catch { return false; }
    const vendor = /^(?:www\.)?(?:claude\.ai|claude\.com|anthropic\.com)$/i.test(url.hostname);
    return (vendor || url.origin === globalThis.location?.origin) &&
      /^\/(?:upgrade|downgrade|pricing|gift|referral|offers|team-promo|labs-verification|create\/(?:team|enterprise)|enterprise\/order)(?:\/|$)/i.test(url.pathname);
  });
}
function Y3(e, t) {
  const __host = __claudexHostOffersDisabled();
  let $ = J9(143),`,
  },
  {
    file: 'shared-4-Kt-jV-IU.js',
    name: 'memoize-membership-campaign-exclusions',
    before: '    k;\n  bb0: {\n    if (!a || a.size === 0) {',
    after: `    k;
  const __excluded = i;
  i = J3($, 139, __host, b, __excluded)
    ? K3($, 139, __host, b, __excluded, __host && b ? new Set([...(i ?? []), ...b.experiences.filter(__claudexMembershipCampaign).map(e => e.id)]) : i)
    : $[142];
  bb0: {
    if (!a || a.size === 0) {`,
  },
  {
    file: 'shared-m-8-CVxtIISM.js',
    name: 'disable-trial-ended-pending-and-modal-eligibility',
    before: 'function pYF(e) {\n  "use no memo";\n  let t = uVV(),',
    after: 'function pYF(e) {\n  "use no memo";\n  const __host = __claudexHostOffersDisabled();\n  let t = uVV(),',
  },
  {
    file: 'shared-m-8-CVxtIISM.js',
    name: 'disable-trial-ended-query-for-host',
    before: '    s = e?.enabled ?? !0,\n    c = mGX(),',
    after: '    s = (e?.enabled ?? !0) && !__host,\n    c = mGX(),',
  },
  {
    file: 'ca43e0c47-BSsEci2H.js',
    name: 'disable-post-checkout-annual-offer-eligibility',
    before: 'function le({ product: e, allowed: t, blocked: n }) {\n  let a = L(),',
    after: 'function le({ product: e, allowed: t, blocked: n }) {\n  const __host = __claudexHostOffersDisabled();\n  t = t && !__host;\n  let a = L(),',
  },
  {
    file: 'shared-6-abVJ5RR0.js',
    name: 'disable-tawny-offer-registration-eligibility',
    before: 'function Sa(e, t) {\n  let $ = J9(2),',
    after: 'function Sa(e, t) {\n  const __host = __claudexHostOffersDisabled();\n  e = e && !__host;\n  let $ = J9(2),',
  },
  {
    file: 'ca43e0c47-BSsEci2H.js',
    name: 'withdraw-armed-annual-offer-on-host-authentication',
    before: '      arm: F?.arm ?? "control",\n      prices: F !== null && F.arm !== "control" ? F.prices : null,',
    after: '      arm: __host ? "control" : F?.arm ?? "control",\n      prices: !__host && F !== null && F.arm !== "control" ? F.prices : null,',
  },
  {
    file: 'cae5cdd4d-DjAmk65I.js',
    name: 'suppress-dedicated-tawny-offer-component',
    before: 'var Qa = e({ TawnyPipitOffer: () => $a });\nfunction $a(e) {\n  return qa(e);\n}',
    after: 'const $a = __claudexWithoutVendorOffer(qa);\nvar Qa = e({ TawnyPipitOffer: () => $a });',
  },
  {
    file: 'c62e545cb-DwhTxA2O.js',
    name: 'identify-paid-home-model-promo-with-catalog',
    before: 'function st(e, t) {\n  let $ = J9(44),',
    after: 'function st(e, t) {\n  const __host = __claudexHostOffersDisabled(), __requiresPlan = Se();\n  let $ = J9(44),',
  },
  {
    file: 'c62e545cb-DwhTxA2O.js',
    name: 'exclude-paid-model-promo-before-home-placement',
    before: '    _(X, Z),\n    G\n  );\n}\nvar ct = J["tile-card-v1"],',
    after: '    _(X, Z),\n    __host && e.template_key === "promo-card-v1" && e.content?.ctaAction?.type === "model" && __requiresPlan(e.content.ctaAction.value) ? false : G\n  );\n}\nvar ct = J["tile-card-v1"],',
  },
  {
    file: 'shared-6-abVJ5RR0.js',
    name: 'identify-membership-composer-campaigns',
    before: 'function sQ(e) {\n  let $ = J9(97),',
    after: 'function sQ(e) {\n  const __host = __claudexHostOffersDisabled(), __officeAvailable = O5(), __codeInstalled = hA(), __codeAvailable = rZ();\n  let $ = J9(97),',
  },
  {
    file: 'shared-6-abVJ5RR0.js',
    name: 'exclude-membership-only-composer-campaigns',
    before: '  return Ie;\n}\nfunction Tb(e) {',
    after: '  return __host && Ie && ((Ie.def.cta.kind === "office-addin" && !__officeAvailable) || (Ie.def.cta.kind === "claude-code" && s && !__codeInstalled && !__codeAvailable)) ? null : Ie;\n}\nfunction Tb(e) {',
  },
  {
    file: 'c0c371a67-BPrGW0ul.js',
    name: 'disable-science-membership-cta-preserve-download-and-permission',
    before: 'function ei() {\n  let $ = J9(1),',
    after: 'function ei() {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(1),',
  },
  {
    file: 'c0c371a67-BPrGW0ul.js',
    name: 'science-tier-block-is-not-a-host-membership-offer',
    before: '    case "blocked_by_org_tier":\n      return "upgrade";',
    after: '    case "blocked_by_org_tier":\n      return __host ? null : "upgrade";',
  },
  {
    file: 'shared-19-DSOWNXOA.js',
    name: 'disable-gift-membership-menu-entry',
    before: '    N = b && n,',
    after: '    N = b && n && !__claudexNoVendorSubscription(u),',
  },
  {
    file: 'shared-19-DSOWNXOA.js',
    name: 'disable-guest-pass-membership-referral-eligibility',
    before: 'function fD(e, t) {\n  let $ = J9(20),',
    after: 'function fD(e, t) {\n  const __host = __claudexHostOffersDisabled();\n  e = e && !__host;\n  let $ = J9(20),',
  },
  {
    file: 'shared-18-BX5JXrGK.js',
    name: 'disable-cowork-referral-share-entry',
    before: 'function Im(e) {\n  let $ = J9(8),',
    after: 'function Im(e) {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(8),',
  },
  {
    file: 'shared-18-BX5JXrGK.js',
    name: 'disable-cowork-referral-query-and-pending-state',
    before: '    r = Bz("cowork_referrals"),\n    i = jQ(),\n    a = n && r,',
    after: '    r = Bz("cowork_referrals"),\n    i = jQ(),\n    a = n && r && !__host,',
  },
  {
    file: 'shared-6-abVJ5RR0.js',
    name: 'disable-cowork-guest-pass-chat-banner',
    before: 'function aZ(e) {\n  let $ = J9(18),',
    after: 'function aZ(e) {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(18),',
  },
  {
    file: 'shared-6-abVJ5RR0.js',
    name: 'disable-cowork-guest-pass-query-and-banner-eligibility',
    before: '    i = a9("cowork_referrals"),\n    a = m7(),',
    after: '    i = a9("cowork_referrals") && !__host,\n    a = m7(),',
  },
  {
    file: 'c10bf8b47-B-CLUGKi.js',
    name: 'skip-membership-onboarding-plan-choice',
    before: 'function pf(e, t, n, r, i, a, c, l, u, d, f, p, m, h, g, y, b, x, S, C) {\n  let { account: w,',
    after: 'function pf(e, t, n, r, i, a, c, l, u, d, f, p, m, h, g, y, b, x, S, C) {\n  const __host = __claudexHostOffersDisabled();\n  t = t || __host;\n  let { account: w,',
  },
  {
    file: 'c10bf8b47-B-CLUGKi.js',
    name: 'identify-host-onboarding-completion',
    before: 'function df() {\n  let {\n      activeOrganization: e,',
    after: 'function df() {\n  const __host = __claudexHostOffersDisabled();\n  let {\n      activeOrganization: e,',
  },
  {
    file: 'c10bf8b47-B-CLUGKi.js',
    name: 'complete-onboarding-without-membership-redirect',
    before: '        } else Ee || P ? n() : (a(), Le.replace("/upgrade"));',
    after: '        } else __host || Ee || P ? n() : (a(), Le.replace("/upgrade"));',
  },
];

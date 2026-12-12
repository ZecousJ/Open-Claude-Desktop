export const promotionsOfferRules = [
  {
    file: "shared-26-X6pccS4w.js",
    name: "exclude-membership-campaigns-before-placement-selection",
    before: "function Ck(e,t){let $=J9(98),",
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
function Ck(e,t){const __host=__claudexHostOffersDisabled();let $=J9(102),`,
  },
  {
    file: "shared-26-X6pccS4w.js",
    name: "memoize-membership-campaign-exclusions",
    before: "N;bb1:{if(!i||i.size===0){",
    after: `N;const __excluded=h;h=J3($,98,__host,C,__excluded)?K3($,98,__host,C,__excluded,__host&&C?new Set([...(h??[]),...C.experiences.filter(__claudexMembershipCampaign).map(e=>e.id)]):h):$[101];bb1:{if(!i||i.size===0){`,
  },
  {
    file: "index-D4cbgaZ8.js",
    name: "disable-trial-ended-pending-and-modal-eligibility",
    before: 'function i4t(e){"use no memo";let t=El(),',
    after:
      'function i4t(e){"use no memo";const __host=__claudexHostOffersDisabled();let t=El(),',
  },
  {
    file: "index-D4cbgaZ8.js",
    name: "disable-trial-ended-query-for-host",
    before: "s=e?.enabled??!0,c=_u(),",
    after: "s=(e?.enabled??!0)&&!__host,c=_u(),",
  },
  {
    file: "c7d31fc5c-HLBwBRpu.js",
    name: "disable-post-checkout-annual-offer-eligibility",
    before: "function qe(e,t,n){let $=J9(44),",
    after:
      "function qe(e,t,n){const __host=__claudexHostOffersDisabled();t=t&&!__host;let $=J9(44),",
  },
  {
    file: "c7d31fc5c-HLBwBRpu.js",
    name: "withdraw-armed-annual-offer-on-host-authentication",
    before: 'ne=I?.arm??"control",re=I!==null&&I.arm!=="control"?I.prices:null;',
    after:
      'ne=__host?"control":I?.arm??"control",re=!__host&&I!==null&&I.arm!=="control"?I.prices:null;',
  },
  {
    file: "shared-34-9ixXn1w2.js",
    name: "disable-tawny-offer-registration-eligibility",
    before: "function AR(e){let $=J9(2),",
    after:
      "function AR(e){const __host=__claudexHostOffersDisabled();e=e&&!__host;let $=J9(2),",
  },
  {
    file: "cae5cdd4d-vamYqudu.js",
    name: "suppress-dedicated-tawny-offer-component",
    before: "function Rs(e){return As(e)}export{Rs as TawnyPipitOffer};",
    after:
      "const Rs=__claudexWithoutVendorOffer(As);export{Rs as TawnyPipitOffer};",
  },
  {
    file: "shared-34-9ixXn1w2.js",
    name: "identify-membership-composer-campaigns",
    before: "function eL(e,t,n,r,i){let $=J9(69),",
    after:
      "function eL(e,t,n,r,i){const __host=__claudexHostOffersDisabled();let $=J9(69),",
  },
  {
    file: "shared-34-9ixXn1w2.js",
    name: "exclude-membership-only-composer-campaigns",
    before: "return ke}function tL(e){",
    after:
      'return __host&&ke&&(ke.def?.cta?.kind==="office-addin"||ke.def?.cta?.kind==="claude-code")?null:ke}function tL(e){',
  },
  {
    file: "c0c371a67-l5tImtIi.js",
    name: "disable-science-membership-cta-preserve-download-and-permission",
    before: "function fr(){let $=J9(1),",
    after: "function fr(){const __host=__claudexHostOffersDisabled();let $=J9(1),",
  },
  {
    file: "c0c371a67-l5tImtIi.js",
    name: "science-tier-block-is-not-a-host-membership-offer",
    before: 'case"blocked_by_org_tier":return"upgrade";',
    after: 'case"blocked_by_org_tier":return __host?null:"upgrade";',
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "disable-cowork-referral-share-entry",
    before: "function sQ(e){let $=J9(8),",
    after:
      "function sQ(e){const __host=__claudexHostOffersDisabled();let $=J9(8),",
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "disable-cowork-referral-query-and-pending-state",
    before: 'r=kn("cowork_referrals"),i=Hr(),a=n&&r,',
    after: 'r=kn("cowork_referrals"),i=Hr(),a=n&&r&&!__host,',
  },
  {
    file: "c79197f2b-DTEGCbRC.js",
    name: "disable-cowork-guest-pass-chat-banner",
    before: "function Tt(){let $=J9(8),",
    after:
      "function Tt(){const __host=__claudexHostOffersDisabled();let $=J9(8),",
  },
  {
    file: "c79197f2b-DTEGCbRC.js",
    name: "disable-cowork-guest-pass-query-and-banner-eligibility",
    before: 't=F("cowork_referrals"),n=N1($,0,t,0)',
    after: 't=F("cowork_referrals")&&!__host,n=N1($,0,t,0)',
  },
  {
    file: "c10bf8b47-PS2LK6UW.js",
    name: "skip-membership-onboarding-plan-choice",
    before:
      "function ic(e,t,n,r,i,a,o,s,c,l,u,d,m,h,g,_,y,b,x,S,w,T,E,D,O,k){",
    after:
      "function ic(e,t,n,r,i,a,o,s,c,l,u,d,m,h,g,_,y,b,x,S,w,T,E,D,O,k){const __host=__claudexHostOffersDisabled();t=t||__host;",
  },
  {
    file: "c10bf8b47-PS2LK6UW.js",
    name: "identify-host-onboarding-completion",
    before: "function js(){",
    after: "function js(){const __host=__claudexHostOffersDisabled();",
  },
  {
    file: "c10bf8b47-PS2LK6UW.js",
    name: "complete-onboarding-without-membership-redirect",
    before: '}else ot||M?r():(a(),q.replace("/upgrade"))}',
    after: '}else __host||ot||M?r():(a(),q.replace("/upgrade"))}',
  },
];

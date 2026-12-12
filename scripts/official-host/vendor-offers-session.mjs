const wrap = (file, name, component, render, body) => ({
  file,
  name,
  before: `function ${component}(${body ?? "e"}){`,
  after: `function ${component}(${body ?? "e"}){
  const host = __claudexHostOffersDisabled();
  return ${render};
}
function __claudexVendor${component}(${body ?? "e"}){`,
});

// Chat, Code and the usage ring share the credit dialog. Settings also has
// local drill-in actions that bypass that dialog.
const desktopCheckout = "globalThis.__claudexInlineBilling===true";
const topUp = "globalThis.__claudexTopUp()";

export const sessionOfferRules = [
  {
    file: "shared-22-C1otpUHd.js",
    name: "host-credit-purchase",
    before: "function NM(e){let t=jM.at(-1);return t?.(e),t!==void 0}",
    after: `function NM(e){if(${desktopCheckout}){${topUp};return true}let t=jM.at(-1);return t?.(e),t!==void 0}`,
  },
  {
    file: "shared-22-C1otpUHd.js",
    name: "host-usage-banner-purchase",
    before: "function DM(e,t,n){TM.at(-1)?.(e,t,n)}",
    after: `function DM(e,t,n){if(${desktopCheckout}&&(n?.entryPoint==="limit_banner_cta"||n?.entryPoint==="code_usage_band_cta")){${topUp};return}TM.at(-1)?.(e,t,n)}`,
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-model-selector-purchase",
    before: 'if(!f&&e.cta.intent==="upgrade"||r(),f){f(e);return}',
    after: `if(${desktopCheckout}&&e.cta.intent==="buy_credit"){${topUp};return}if(!f&&e.cta.intent==="upgrade"||r(),f){f(e);return}`,
  },
  {
    file: "c1fdbb156-CqDdPVxG.js",
    name: "host-settings-purchase",
    before: 'J?q("buy-credits"):rt(!0)',
    after: `${desktopCheckout}?${topUp}:J?q("buy-credits"):rt(!0)`,
  },
  {
    file: "cbbbe68ed-BSLTlbTH.js",
    name: "host-billing-purchase",
    before: 'fe?Y("buy-credits"):le(!0)',
    after: `${desktopCheckout}?${topUp}:fe?Y("buy-credits"):le(!0)`,
  },
  {
    file: "cbd002ec3-C8GUiIRT.js",
    name: "host-usage-hero-purchase",
    before: 'x?S("buy-credits"):T(!0)',
    after: `${desktopCheckout}?${topUp}:x?S("buy-credits"):T(!0)`,
  },
  {
    file: "cbd002ec3-C8GUiIRT.js",
    name: "host-usage-link-purchase",
    before: 'b?x("buy-credits"):d()',
    after: `${desktopCheckout}?${topUp}:b?x("buy-credits"):d()`,
  },
  {
    file: "cce6219ff-CtNVoax-.js",
    name: "host-usage-purchase",
    before: 'un?pn("buy-credits"):an(!0)',
    after: `${desktopCheckout}?${topUp}:un?pn("buy-credits"):an(!0)`,
  },
  {
    file: "cce6219ff-CtNVoax-.js",
    name: "host-usage-notice-purchase",
    before: "onAction:()=>d?u.buyCredits():u.autoReload(",
    after: `onAction:()=>d?${desktopCheckout}?${topUp}:u.buyCredits():u.autoReload(`,
  },
  {
    file: "c93abf261-DRDoUdix.js",
    name: "host-add-credits-purchase",
    before: 'onBuyCredits:()=>P("credits"),',
    after: `onBuyCredits:()=>${desktopCheckout}?${topUp}:P("credits"),`,
  },
  {
    file: "c267d3c1f-BWyQow_C.js",
    name: "host-overages-purchase",
    before: "buttonText:f,pictogramAsset:Fe,onClick:Ht,",
    after: `buttonText:f,pictogramAsset:Fe,onClick:${desktopCheckout}&&!M?globalThis.__claudexTopUp:Ht,`,
  },
  {
    file: "cbd002ec3-C8GUiIRT.js",
    name: "host-usage-metadata-unavailable-without-plan-offer",
    before:
      'p.formatMessage({defaultMessage:"Usage settings are only available on Pro and Max plans. Upgrade to view your usage.",id:"d316b7D82O"})',
    after:
      'p.formatMessage(__claudexHostOffersDisabled()?{defaultMessage:"Not available",id:"7pxoBBVYxQ"}:{defaultMessage:"Usage settings are only available on Pro and Max plans. Upgrade to view your usage.",id:"d316b7D82O"})',
  },
  {
    file: "shared-22-C1otpUHd.js",
    name: "host-limit-actions-preserve-billing-and-requests",
    before: "function XF(e,t){",
    after: `function XF(e,t){
  const host = __claudexHostOffersDisabled(), action = __claudexVendorLimitAction(e, t);
  return host && ["contact-sales", "subscribe", "subscribe-pro-only", "subscribe-max", "subscribe-max-20x"].includes(action) ? "none" : action;
}
function __claudexVendorLimitAction(e,t){`,
  },
  wrap(
    "shared-22-C1otpUHd.js",
    "host-limit-dialog-no-pro-arm",
    "zY",
    "_( __claudexVendorzY, host ? {...e, proOffer: void 0, exposedArm: void 0, winback: void 0} : e)",
  ),
  wrap(
    "shared-22-C1otpUHd.js",
    "host-limit-dialog-title",
    "VY",
    `host ? d(f, x(_(L.Title, {render: _("h1", {className: "pe-8 font-voice text-balance"}), children: _(X, {...dE[uY().modelDisplayName ? "model" : uY().windowName === "5h" ? "session" : uY().windowName === "7d" || uY().windowName === "7d_cowork" ? "weekly" : "generic"], values: {model: uY().modelDisplayName}})}), _(dY, {}), _(cY, {onClose: e.onClose, onDismiss: e.onDismiss, upgradeClickExtra: e.upgradeClickExtra}))) : _(__claudexVendorVY, e)`,
  ),
  wrap(
    "shared-22-C1otpUHd.js",
    "host-limit-dialog-reset-facts",
    "fY",
    `host ? _(X, {...(e.facts.modelDisplayName ? yE.model.hintWithoutComposer : e.facts.windowName === "5h" ? yE.session.hint : e.facts.windowName === "7d" || e.facts.windowName === "7d_cowork" ? yE.weekly.hint : yE.generic.hint)[e.facts.resetTime ? e.facts.resetDay ? "on" : "at" : "none"], values: {model: e.facts.modelDisplayName, time: e.facts.resetTime, day: e.facts.resetDay}}) : _(__claudexVendorfY, e)`,
  ),
  {
    file: "shared-22-C1otpUHd.js",
    name: "host-limit-dialog-description",
    before: "function dY(){",
    after: `function dY(){
  const host = __claudexHostOffersDisabled();
  return host ? b("p", "text-secondary text-body-regular font-sans", _(fY, {facts: uY()})) : _(__claudexVendordY, {});
}
function __claudexVendordY(){`,
  },
  wrap(
    "shared-22-C1otpUHd.js",
    "host-limit-dialog-close-action",
    "cY",
    'host ? _(G, {variant: "secondary", onClick: e.onDismiss ?? e.onClose, children: _(X, {defaultMessage: "Close", id: "rbrahOGMC3"})}) : _(__claudexVendorcY, e)',
  ),
  {
    file: "c267d3c1f-BWyQow_C.js",
    name: "host-overages-dialog-preserve-credit-purchase",
    before: "function tt(u){let $=J9(230),{overagesEnabled:f,",
    after: `function tt(props){
  const host = __claudexHostOffersDisabled();
  return s(__claudexVendorOveragesDialog, host ? {...props, canUpgradeToPro: false, canUpgradeToMax: false, canUpgradeToMax20x: false, canUpgradeToTeam: false} : props);
}
function __claudexVendorOveragesDialog(u){let $=J9(230),{overagesEnabled:f,`,
  },
  {
    file: "cb0e1fa87-DH1vOwcb.js",
    name: "host-spend-limit-preserve-billing-controls",
    before: "function u(Ee){let $=J9(131),{messageLimit:l,",
    after: `function u(props){
  const host = __claudexHostOffersDisabled();
  return r(__claudexVendorSpendLimit, host ? {...props, canUpgradeToMax: false, canUpgradeToMax20x: false} : props);
}
function __claudexVendorSpendLimit(Ee){let $=J9(131),{messageLimit:l,`,
  },
  {
    file: "cabc35be4-CXBFCZYe.js",
    name: "host-cowork-blocked-modal",
    before: "var s=n(function(n){let $=J9(45),",
    after: `var s=function(props){const host=__claudexHostOffersDisabled();return host?null:e(__claudexVendorCoworkModal,props)},__claudexVendorCoworkModal=n(function(n){let $=J9(45),`,
  },
  {
    file: "ca5811b6a-qZpEM1uM.js",
    name: "host-folder-unavailable-context",
    before: "function K(e){let $=J9(77),",
    after: `function __claudexFolderUpsellButton(props) {
  const host = __claudexHostOffersDisabled();
  return o(_, {...props, icon: "FolderPlus", variant: "ghost", disabled: host, onClick: host ? void 0 : props.onClick});
}
function K(e){let $=J9(77),`,
  },
  {
    file: "ca5811b6a-qZpEM1uM.js",
    name: "host-folder-upsell-retains-disabled-control",
    before: 'b?o(_,{icon:"FolderPlus",variant:"ghost",onClick:B,children:nt}):',
    after: "b?o(__claudexFolderUpsellButton,{onClick:B,children:nt}):",
  },
  {
    file: "shared-47-C_RIhYCN.js",
    name: "host-sidebar-no-code-purchase-context",
    before: "function QR(e){",
    after:
      "function QR(e){const __hostOffers=__claudexHostOffersDisabled();",
  },
  {
    file: "shared-47-C_RIhYCN.js",
    name: "host-sidebar-no-code-purchase-entry",
    before: 'de&&(ee&&U.upsellEligible||ue)&&X.add("code-upsell-chorus"),',
    after:
      'de&&!__hostOffers&&(ee&&U.upsellEligible||ue)&&X.add("code-upsell-chorus"),',
  },
  {
    file: "c9500abe8-C7i0RFaM.js",
    name: "host-code-family-unavailable",
    before: "function bc(){let $=J9(38),",
    after: `function bc(){
  const host=__claudexHostOffersDisabled(),paid=De(),enterprise=Se(),code=Zt(),raven=gr();
  return host&&(!paid||(enterprise&&!code&&!raven))?c("p",{className:"text-secondary text-body-regular",children:c(I,{defaultMessage:"Not available",id:"7pxoBBVYxQ"})}):c(__claudexVendorCodeFamily,{});
}
function __claudexVendorCodeFamily(){let $=J9(38),`,
  },
  {
    file: "c9b66a03b-C6LenVM3.js",
    name: "host-readonly-code-no-purchase-action",
    before: 'l=!o,u=R(),d=l||u,f=T("ccr_support_share",',
    after:
      'l=!o,__hostOffers=__claudexHostOffersDisabled(),u=R(),d=l||u,f=T("ccr_support_share",',
  },
  {
    file: "c9b66a03b-C6LenVM3.js",
    name: "host-readonly-code-action-disabled",
    before: 'onClick:e=>l?s.push("/upgrade?feature=code"):c(e),',
    after:
      'disabled:__hostOffers&&l,onClick:e=>l?(__hostOffers?void 0:s.push("/upgrade?feature=code")):c(e),',
  },
  {
    file: "c9b66a03b-C6LenVM3.js",
    name: "host-readonly-code-unavailable-label",
    before:
      'children:l?a(U,{defaultMessage:"Upgrade to start coding",id:"V3OnXyyJkf"}):',
    after:
      'children:__hostOffers&&l?a(U,{defaultMessage:"Unavailable",id:"UpwcFdTuii"}):l?a(U,{defaultMessage:"Upgrade to start coding",id:"V3OnXyyJkf"}):',
  },
  {
    file: "cc5a23dc4-Dh71nNaw.js",
    name: "host-recommendations-no-code-cowork-purchase",
    before: "function J(e,{platform:t,isDesktopApp:n,hasClaudeCodeAccess:r}){",
    after: `function J(e,opts){
  const host=__claudexHostOffersDisabled(),entry=__claudexVendorAppRegistry(e,opts);
  return host&&entry?.href?.startsWith("/upgrade")?{...entry,href:"/code"}:entry;
}
function __claudexVendorAppRegistry(e,{platform:t,isDesktopApp:n,hasClaudeCodeAccess:r}){`,
  },
];

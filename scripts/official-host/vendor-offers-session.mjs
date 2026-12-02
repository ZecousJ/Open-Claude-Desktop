const wrap = (file, name, component, render, body) => ({
  file,
  name,
  before: `function ${component}(${body ?? 'e'}) {`,
  after: `function ${component}(${body ?? 'e'}) {
  const host = __claudexHostOffersDisabled();
  return ${render};
}
function __claudexVendor${component}(${body ?? 'e'}) {`,
});

export const sessionOfferRules = [
  {
    file: 'c71860c77-CWz32m5o.js', name: 'host-usage-metadata-unavailable-without-plan-offer',
    before: 'function hs() {',
    after: `function hs() {
  const host = __claudexHostOffersDisabled();
  return host ? g("p", {className: "text-secondary text-body-regular", children: g(X, {defaultMessage: "Not available", id: "cPhKTw"})}) : g(__claudexVendorUsageSettings, {});
}
function __claudexVendorUsageSettings() {`,
  },
  {
    file: 'shared-28-CcQ2xpO-.js', name: 'host-limit-actions-preserve-billing-and-requests',
    before: 'function tK(e, t) {',
    after: `function tK(e, t) {
  const host = __claudexHostOffersDisabled(), action = __claudexVendorLimitAction(e, t);
  return host && ["contact-sales", "subscribe", "subscribe-pro-only", "subscribe-max", "subscribe-max-20x"].includes(action) ? "none" : action;
}
function __claudexVendorLimitAction(e, t) {`,
  },
  wrap('shared-3-f8anTwq9.js', 'host-limit-dialog-no-pro-arm', 'rQ',
    'tT(__claudexVendorrQ, host ? {...e, proOffer: void 0, exposedArm: void 0} : e)'),
  wrap('shared-3-f8anTwq9.js', 'host-limit-dialog-title', 'TB',
    'host ? tT(gZ, {...eB[e.facts.modelDisplayName ? "model" : e.facts.windowName === "5h" ? "session" : e.facts.windowName === "7d" || e.facts.windowName === "7d_cowork" ? "weekly" : "generic"], values: {model: e.facts.modelDisplayName}}) : tT(__claudexVendorTB, e)'),
  wrap('shared-3-f8anTwq9.js', 'host-limit-dialog-reset-facts', 'GR',
    `host ? tT(gZ, {...zq[(e.facts.modelDisplayName ? "model" : e.facts.windowName === "5h" ? "session" : e.facts.windowName === "7d" || e.facts.windowName === "7d_cowork" ? "weekly" : "generic") + (e.facts.resetTime ? e.facts.resetDay ? "On" : "At" : "") + (e.facts.modelDisplayName ? "WithoutComposer" : "")], values: {model: e.facts.modelDisplayName, time: e.facts.resetTime, day: e.facts.resetDay}}) : tT(__claudexVendorGR, e)`),
  wrap('shared-3-f8anTwq9.js', 'host-limit-dialog-description', 'Qb',
    'host ? tT("p", {className: "text-secondary text-body-regular font-sans", children: tT(GR, e)}) : tT(__claudexVendorQb, e)'),
  wrap('shared-3-f8anTwq9.js', 'host-limit-dialog-close-action', 'mQ',
    'host ? tT(tw, {variant: "secondary", onClick: e.onDismiss, children: tT(gZ, {defaultMessage: "Close", id: "rbrahOGMC3"})}) : tT(__claudexVendormQ, e)'),
  {
    file: 'shared-3-f8anTwq9.js', name: 'host-rate-limit-no-membership-offer',
    before: 'function Pj(e) {',
    after: `function Pj(e) {
  const host = __claudexHostOffersDisabled(), offer = __claudexVendorRateLimitOffer(e);
  return host ? null : offer;
}
function __claudexVendorRateLimitOffer(e) {`,
  },
  wrap('shared-3-f8anTwq9.js', 'host-limit-panel-retains-standard-quota-composer', 'SC',
    'host ? tT(PF.Provider, {value: Ku, children: tT($h.Provider, {value: Yf, children: e.children})}) : tT(__claudexVendorSC, e)'),
  {
    file: 'shared-3-f8anTwq9.js', name: 'host-opus-limit-dialog',
    before: 'function Ob({ isOpen: e, onClose: t, onUpgradeClick: n }) {',
    after: `function Ob(e) {
  const host = __claudexHostOffersDisabled();
  return host ? tT(__claudexHostOpusLimit, e) : tT(__claudexVendorOpusLimit, e);
}
function __claudexHostOpusLimit(e) {
  const facts = sN();
  return tT(Ft.Root, {open: e.isOpen, onOpenChange: open => {if (!open) e.onClose();}, children: UK(Ft.Popup, {size: "sm", children: [tT(Ft.CloseButton, {}), tT(Ft.Title, {children: tT(gZ, {defaultMessage: "Usage limit reached", id: "7w3FHl"})}), tT(GR, {facts}), tT(tw, {variant: "secondary", onClick: e.onClose, children: tT(gZ, {defaultMessage: "Close", id: "rbrahOGMC3"})})]})});
}
function __claudexVendorOpusLimit({ isOpen: e, onClose: t, onUpgradeClick: n }) {`,
  },
  {
    file: 'c267d3c1f-B_qzz0oG.js', name: 'host-overages-dialog-preserve-credit-purchase',
    before: 'function W({\n  overagesEnabled: c,',
    after: `function W(props) {
  const host = __claudexHostOffersDisabled();
  return a(__claudexVendorOveragesDialog, host ? {...props, canUpgradeToPro: false, canUpgradeToMax: false, canUpgradeToMax20x: false, canUpgradeToTeam: false} : props);
}
function __claudexVendorOveragesDialog({
  overagesEnabled: c,`,
  },
  {
    file: 'cb0e1fa87-DnQyjf2W.js', name: 'host-spend-limit-preserve-billing-controls',
    before: 'function l(he) {',
    after: `function l(props) {
  const host = __claudexHostOffersDisabled();
  return r(__claudexVendorSpendLimit, host ? {...props, canUpgradeToMax: false, canUpgradeToMax20x: false} : props);
}
function __claudexVendorSpendLimit(he) {`,
  },
  {
    file: 'shared-5-DQLFfFYX.js', name: 'host-unavailable-feature-context',
    before: '    o = Ql();\n  if (o && t === "Cowork"',
    after: '    o = Ql(),\n    __hostOffers = __claudexHostOffersDisabled();\n  if (__hostOffers && (n === "upgrade_required" || n === "no_entitlement")) return {title: e.formatMessage({defaultMessage: "Unavailable", id: "UpwcFd"}), description: e.formatMessage({defaultMessage: "Your current seat doesn’t include access to {featureName}.", id: "RuTRmk"}, {featureName: t}), button: null};\n  if (o && t === "Cowork"',
  },
  {
    file: 'cabc35be4-CNAXiRR8.js', name: 'host-cowork-blocked-modal',
    before: '  S = a(function (e) {',
    after: `  S = function (e) {
    const host = __claudexHostOffersDisabled(), intl = d();
    return host ? i(s.Root, {open: true, onOpenChange: open => {if (!open) e.onDismiss();}, children: i(s.Popup, {size: "sm", children: [i(s.CloseButton, {}), i(s.Title, {children: intl.formatMessage({defaultMessage: "Cowork", id: "+MH0Vd"})}), i("p", {children: intl.formatMessage({defaultMessage: "Couldn’t start the Cowork task. Cowork isn’t available for this org yet.", id: "YS8I5d"})})]})}) : i(__claudexVendorCoworkModal, e);
  },
  __claudexVendorCoworkModal = a(function (e) {`,
  },
  {
    file: 'shared-19-DSOWNXOA.js', name: 'host-cowork-submit-retains-block',
    before: 'function u2(e, t, n, r) {\n  let $ = J9(28),',
    after: 'function u2(e, t, n, __vendorBlocked) {\n  const __hostOffers = __claudexHostOffersDisabled();\n  let $ = J9(28),',
  },
  {
    file: 'shared-19-DSOWNXOA.js', name: 'host-cowork-submit-explains-unavailable',
    before: '    u = Kj(),\n    d = n?.spaceId,',
    after: '    u = Kj(),\n    r = __hostOffers && __vendorBlocked ? () => s(i.formatMessage(PA.coworkUnavailableForOrg), {messageForLogging: "cowork_unavailable"}) : __vendorBlocked,\n    d = n?.spaceId,',
  },
  {
    file: 'ca5811b6a-Ckd0-TS5.js', name: 'host-folder-unavailable-context',
    before: 'function O(r) {',
    after: `function __claudexFolderUpsellButton(props) {
  const host = __claudexHostOffersDisabled();
  return i(u, {...props, icon: "FolderPlus", variant: "ghost", disabled: host, onClick: host ? void 0 : props.onClick});
}
function O(r) {`,
  },
  {
    file: 'ca5811b6a-Ckd0-TS5.js', name: 'host-folder-upsell-retains-disabled-control',
    before: '                      ? i(u, { icon: "FolderPlus", variant: "ghost", onClick: Ce, children: Ke })',
    after: '                      ? i(__claudexFolderUpsellButton, {onClick: Ce, children: Ke})',
  },
  {
    file: 'shared-20-C2JgSgMH.js', name: 'host-sidebar-no-code-purchase-entry',
    before: '  let te = ee,\n    ne = Qqp(),',
    after: '  const __hostOffers = __claudexHostOffersDisabled();\n  let te = __hostOffers ? ee.filter(entry => entry.id !== "code-upsell-chorus") : ee,\n    ne = Qqp(),',
  },
  {
    file: 'c71726b67-TGSlB2CV.js', name: 'host-code-settings-unavailable',
    before: 'var m = r((r) => {',
    after: `var m = function (props) {
  const host = __claudexHostOffersDisabled();
  return host && props.variant === "upgrade" ? n("p", {className: "text-secondary text-body-regular", children: n(l, {defaultMessage: "Not available", id: "cPhKTw"})}) : n(__claudexVendorCodeOverview, props);
};
var __claudexVendorCodeOverview = r((r) => {`,
  },
  {
    file: 'c9500abe8-CRS6YI1t.js', name: 'host-code-family-unavailable',
    before: 'function Ta() {',
    after: `function Ta() {
  const host = __claudexHostOffersDisabled(), paid = rt(), enterprise = Je(), code = he(), raven = le();
  return host && (!paid || (enterprise && !code && !raven)) ? f("p", {className: "text-secondary text-body-regular", children: f(Q, {defaultMessage: "Not available", id: "cPhKTw"})}) : f(__claudexVendorCodeFamily, {});
}
function __claudexVendorCodeFamily() {`,
  },
  {
    file: 'c9b66a03b-DVADRITb.js', name: 'host-readonly-code-no-purchase-action',
    before: '      f = !r,\n      p = u("ccr_support_share",',
    after: '      f = !r,\n      __hostOffers = __claudexHostOffersDisabled(),\n      p = u("ccr_support_share",',
  },
  {
    file: 'c9b66a03b-DVADRITb.js', name: 'host-readonly-code-action-disabled',
    before: '                  onClick: (e) => (f ? a.push("/upgrade?feature=code") : o(e)),',
    after: '                  disabled: __hostOffers && f,\n                  onClick: (e) => (f ? (__hostOffers ? void 0 : a.push("/upgrade?feature=code")) : o(e)),',
  },
  {
    file: 'c9b66a03b-DVADRITb.js', name: 'host-readonly-code-unavailable-label',
    before: '                  children: f\n                    ? i(x, { defaultMessage: "Upgrade to start coding", id: "V3OnXy" })',
    after: '                  children: __hostOffers && f\n                    ? i(x, {defaultMessage: "Unavailable", id: "UpwcFd"}) : f\n                    ? i(x, { defaultMessage: "Upgrade to start coding", id: "V3OnXy" })',
  },
  {
    file: 'cc5a23dc4-B2uyy8eL.js', name: 'host-recommendations-no-code-cowork-purchase',
    before: 'function ue(e) {',
    after: `function ue(e) {
  const host = __claudexHostOffersDisabled(), entries = __claudexVendorAppRegistry(e);
  return host ? Object.fromEntries(Object.entries(entries).filter(([, value]) => !value?.href?.startsWith("/upgrade"))) : entries;
}
function __claudexVendorAppRegistry(e) {`,
  },
  {
    file: 'cc20c35ef-BByxoJKF.js', name: 'host-install-hub-no-plan-actions',
    before: 'function za() {',
    after: `function za() {
  const host = __claudexHostOffersDisabled(), cards = __claudexVendorInstallHubCards();
  return host ? Object.fromEntries(Object.entries(cards).map(([key, card]) => [key, {...card, upgradeAction: void 0}])) : cards;
}
function __claudexVendorInstallHubCards() {`,
  },
];

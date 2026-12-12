export const toolsOfferRules = [
  {
    file: "c147e6f61-BGRatV-m.js",
    name: "host-artifact-share-offer-status",
    before: "function xe(r){let $=J9(43),",
    after:
      "function xe(r){const __host=__claudexHostOffersDisabled();let $=J9(43),",
  },
  {
    file: "c147e6f61-BGRatV-m.js",
    name: "hide-artifact-publishing-team-offer",
    before:
      'T=te(),{handleUpgradeClick:E,handleOptionSelected:D}=Y("artifact",T),',
    after:
      '__vendorShareOffer=te(),T=!__host&&__vendorShareOffer,{handleUpgradeClick:E,handleOptionSelected:D}=Y("artifact",T),',
  },
  {
    file: "cb8fc7ae7-bP6AuiJg.js",
    name: "show-neutral-unavailable-skill-permission",
    before:
      'case"not-available":return i.reason==="plan"?{state:"withheld",reason:"plan"}:{state:"withheld"};',
    after:
      'case"not-available":return i.reason==="plan"&&!__claudexHostOffersDisabled()?{state:"withheld",reason:"plan"}:{state:"withheld"};',
  },
  {
    file: "c00ee8fcb-DF9AS8Sx.js",
    name: "connector-form-limit-copy-component",
    before: "function tE(e){",
    after: `function __claudexConnectorFormLimitCopy() {
  const __host = __claudexHostOffersDisabled(), __intl = X();
  return __host ? __intl.formatMessage({id: "claudex.connectors.limit-reached", defaultMessage: /^zh(?:-|$)/i.test(__intl.locale ?? "") ? "已达到自定义连接器数量上限。请先移除一个现有连接器。" : "The custom connector limit has been reached. Remove an existing connector first."}) : y(Z, {defaultMessage: "Free plan allows 1 custom connector. Upgrade for more, or remove an existing connector first.", id: "Gdht4KU6H8"});
}
function tE(e){`,
  },
  {
    file: "c00ee8fcb-DF9AS8Sx.js",
    name: "connector-form-no-plan-offer",
    before:
      'y(Z,{defaultMessage:"Free plan allows 1 custom connector. Upgrade for more, or remove an existing connector first.",id:"Gdht4KU6H8"})',
    after: "y(__claudexConnectorFormLimitCopy,{})",
  },
  {
    file: "c00ee8fcb-DF9AS8Sx.js",
    name: "directory-neutral-blocked-heading",
    before: "function nE(e){let $=J9(6),",
    after: `function nE(e) {
  const __host = __claudexHostOffersDisabled();
  return __host && e.reason === "free_upsell" ? y(Z, {defaultMessage: "Directory submissions aren’t available here", id: "8/fPcLQFEt"}) : y(__claudexVendorDirectoryHeading, e);
}
function __claudexVendorDirectoryHeading(e){let $=J9(6),`,
  },
  {
    file: "c00ee8fcb-DF9AS8Sx.js",
    name: "directory-preserve-permissions-without-paid-promotion",
    before: "function rE(e){let $=J9(9),",
    after: `function rE(e) {
  const __host = __claudexHostOffersDisabled();
  if (__host && e.reason === "free_upsell") return y("p", {className: "text-body text-secondary", children: y(Z, {defaultMessage: "This account can’t submit to the directory yet", id: "EDdSBuuxNJ"})});
  if (__host && e.reason === "no_permission") return y("p", {className: "text-body text-secondary", children: e.isPersonalOrg ? y(Z, {defaultMessage: "This account can’t submit to the directory yet", id: "EDdSBuuxNJ"}) : y(Z, {defaultMessage: "Ask an organization owner for access.", id: "h0z5KIEBtv"})});
  return y(__claudexVendorDirectoryDescription, e);
}
function __claudexVendorDirectoryDescription(e){let $=J9(9),`,
  },
  {
    file: "c00ee8fcb-DF9AS8Sx.js",
    name: "directory-no-commercial-cta",
    before: "function iE(e){let $=J9(23),",
    after: `function iE(e) {
  const __host = __claudexHostOffersDisabled();
  return __host && e.reason === "free_upsell" ? y(sE, {onClick: () => e.onCta("developer_docs")}) : y(__claudexVendorDirectoryActions, e);
}
function __claudexVendorDirectoryActions(e){let $=J9(23),`,
  },
  {
    file: "cc20c35ef-BeLyrSnI.js",
    name: "feature-preview-strip-commercial-action",
    before: "la=h(e=>{let $=J9(60),",
    after: `la=h(function(e){const __host=__claudexHostOffersDisabled();return u(__claudexFeaturePreviewCard,__host&&e.card?.upgradeAction?{...e,card:{...e.card,upgradeAction:void 0}}:e)}),__claudexFeaturePreviewCard=h(e=>{let $=J9(60),`,
  },
  {
    file: "frame-shell-chrome-Cv-Qx3Po.js",
    name: "artifact-frame-no-commercial-action",
    before:
      'children:n==="owner"&&!s&&g(J,{"data-plan-upgrade":"",variant:"secondary",size:"sm",href:"/upgrade?from=artifact_page",target:"_top",children:t.formatMessage(ab.upgrade)})',
    after: "children:null",
  },
];

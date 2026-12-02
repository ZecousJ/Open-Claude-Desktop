export const toolsOfferRules = [
  {
    "file": "c60ea2d4f-81qPfv8x.js",
    "name": "hide-team-sharing-offer-row",
    "before": "function _r(e) {",
    "after": "var _r = __claudexWithoutVendorOffer(__claudexVendor__r);\nfunction __claudexVendor__r(e) {"
  },
  {
    "file": "ca198b05a-BuFw1oGv.js",
    "name": "hide-skill-plugin-sharing-offer-dialog",
    "before": "function g(n) {",
    "after": "var g = __claudexWithoutVendorOffer(__claudexVendorSharingOfferDialog);\nfunction __claudexVendorSharingOfferDialog(n) {"
  },
  {
    "file": "c334c9fcc-C0Mgyc9z.js",
    "name": "hide-plugin-sharing-offer-dialog",
    "before": "function G(e) {",
    "after": "var G = __claudexWithoutVendorOffer(__claudexVendor_G);\nfunction __claudexVendor_G(e) {"
  },
  {
    "file": "c8cba5cdc-B45Vl3wA.js",
    "name": "hide-skill-sharing-offer-dialog",
    "before": "function it(e) {",
    "after": "var it = __claudexWithoutVendorOffer(__claudexVendor_it);\nfunction __claudexVendor_it(e) {"
  },
  {
    "file": "c8cba5cdc-B45Vl3wA.js",
    "name": "skip-skill-and-plugin-share-offer-mode",
    "before": "function pt(e) {\n  let $ = J9(8),",
    "after": "function pt(e) {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(8),"
  },
  {
    "file": "c8cba5cdc-B45Vl3wA.js",
    "name": "keep-sharing-capability-without-commercial-option",
    "before": "    l = !o && !i.isAvailable && s && c;",
    "after": "    l = !__host && !o && !i.isAvailable && s && c;"
  },
  {
    "file": "c8cba5cdc-B45Vl3wA.js",
    "name": "show-neutral-unavailable-skill-permission",
    "before": "function Pe(e) {\n  let $ = J9(17),",
    "after": "function Pe(e) {\n  const __host = __claudexHostOffersDisabled();\n  return o(__claudexVendorUnavailableSkill, __host && e.reason === \"plan\" ? {...e, reason: \"unavailable\"} : e);\n}\nfunction __claudexVendorUnavailableSkill(e) {\n  let $ = J9(17),"
  },
  {
    "file": "shared-120-CuvT_xum.js",
    "name": "host-sharing-offer-status",
    "before": "function SD(e) {\n  let $ = J9(116),",
    "after": "function SD(e) {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(116),"
  },
  {
    "file": "shared-120-CuvT_xum.js",
    "name": "hide-conversation-sharing-team-offer",
    "before": "    P = !b && x,",
    "after": "    P = !__host && !b && x,"
  },
  {
    "file": "shared-120-CuvT_xum.js",
    "name": "hide-team-plan-sharing-badge",
    "before": "function n1() {",
    "after": "var n1 = __claudexWithoutVendorOffer(__claudexVendorTeamSharingBadge);\nfunction __claudexVendorTeamSharingBadge() {"
  },
  {
    "file": "c147e6f61-DfwDuN_w.js",
    "name": "host-artifact-share-offer-status",
    "before": "function te(t) {\n  let $ = J9(51),",
    "after": "function te(t) {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(51),"
  },
  {
    "file": "c147e6f61-DfwDuN_w.js",
    "name": "hide-artifact-publishing-team-offer",
    "before": "    v = P(),\n    { handleUpgradeClick: y, handleOptionSelected: b } = N(\"artifact\", v),",
    "after": "    __vendorShareOffer = P(),\n    v = !__host && __vendorShareOffer,\n    { handleUpgradeClick: y, handleOptionSelected: b } = N(\"artifact\", v),"
  },
  {
    "file": "c230724a2-BwFktAUZ.js",
    "name": "artifact-read-only-without-subscription-offer",
    "before": "function Zr(e) {\n  let $ = J9(21),",
    "after": "function Zr(e) {\n  const __host = __claudexHostOffersDisabled();\n  return __host ? e.shown ? d(\"div\", {className: e.className, role: \"status\", children: d(Q, {defaultMessage: \"Read-only\", id: \"djNL6DWBKa\"})}) : null : d(__claudexVendorArtifactPlanBanner, e);\n}\nfunction __claudexVendorArtifactPlanBanner(e) {\n  let $ = J9(21),"
  },
  {
    "file": "ca537d078-BYmGN8oW.js",
    "name": "computer-use-unavailable-without-commercial-cta",
    "before": "function ae(e) {\n  let $ = J9(31),",
    "after": "function ae(e) {\n  const __host = __claudexHostOffersDisabled();\n  return o(__claudexVendorComputerUseReason, __host && e.reason.kind === \"plan\" ? {...e, reason: {...e.reason, kind: \"account\"}} : e);\n}\nfunction __claudexVendorComputerUseReason(e) {\n  let $ = J9(31),"
  },
  {
    "file": "shared-m-8-CVxtIISM.js",
    "name": "connector-limit-neutral-copy",
    "before": "function D_T() {\n  let $ = J9(2),",
    "after": "function D_T() {\n  const __host = __claudexHostOffersDisabled();\n  const __intl = pQ(), __vendor = __claudexVendorConnectorLimit();\n  return __host ? __intl.formatMessage({id: \"claudex.connectors.limit-reached\", defaultMessage: /^zh(?:-|$)/i.test(__intl.locale ?? \"\") ? \"已达到自定义连接器数量上限。请先移除一个现有连接器。\" : \"The custom connector limit has been reached. Remove an existing connector first.\"}) : __vendor;\n}\nfunction __claudexVendorConnectorLimit() {\n  let $ = J9(2),"
  },
  {
    "file": "ca00fcdfd-B-Qw7-FD.js",
    "name": "connector-form-limit-copy-component",
    "before": "function ph(e) {",
    "after": "function __claudexConnectorFormLimitCopy() {\n  const __host = __claudexHostOffersDisabled(), __intl = Ot();\n  return __host ? __intl.formatMessage({id: \"claudex.connectors.limit-reached\", defaultMessage: /^zh(?:-|$)/i.test(__intl.locale ?? \"\") ? \"已达到自定义连接器数量上限。请先移除一个现有连接器。\" : \"The custom connector limit has been reached. Remove an existing connector first.\"}) : S(Z, {defaultMessage: \"Free plan allows 1 custom connector. Upgrade for more, or remove an existing connector first.\", id: \"Gdht4K\"});\n}\nfunction ph(e) {"
  },
  {
    "file": "ca00fcdfd-B-Qw7-FD.js",
    "name": "connector-form-no-plan-offer",
    "before": "S(Z, {\n                                                  defaultMessage:\n                                                    \"Free plan allows 1 custom connector. Upgrade for more, or remove an existing connector first.\",\n                                                  id: \"Gdht4K\",\n                                                })",
    "after": "S(__claudexConnectorFormLimitCopy, {})"
  },
  {
    "file": "c214ec848-Df6UAUUH.js",
    "name": "directory-neutral-blocked-heading",
    "before": "function gn(e) {\n  let $ = J9(6),",
    "after": "function gn(e) {\n  const __host = __claudexHostOffersDisabled();\n  return __host && e.reason === \"free_upsell\" ? c(K, {defaultMessage: \"Directory submissions aren’t available here\", id: \"8/fPcLQFEt\"}) : c(__claudexVendorDirectoryHeading, e);\n}\nfunction __claudexVendorDirectoryHeading(e) {\n  let $ = J9(6),"
  },
  {
    "file": "c214ec848-Df6UAUUH.js",
    "name": "directory-preserve-permissions-without-paid-promotion",
    "before": "function _n(e) {\n  let $ = J9(11),",
    "after": "function _n(e) {\n  const __host = __claudexHostOffersDisabled();\n  if (__host && e.reason === \"free_upsell\") return c(\"p\", {className: \"text-body text-secondary\", children: c(K, {defaultMessage: \"This account can’t submit to the directory yet\", id: \"EDdSBuuxNJ\"})});\n  if (__host && e.reason === \"no_permission\") return c(\"p\", {className: \"text-body text-secondary\", children: e.isPersonalOrg ? c(K, {defaultMessage: \"This account can’t submit to the directory yet\", id: \"EDdSBuuxNJ\"}) : c(K, {defaultMessage: \"Ask an organization owner for access.\", id: \"h0z5KIEBtv\"})});\n  return c(__claudexVendorDirectoryDescription, e);\n}\nfunction __claudexVendorDirectoryDescription(e) {\n  let $ = J9(11),"
  },
  {
    "file": "c214ec848-Df6UAUUH.js",
    "name": "directory-no-commercial-cta",
    "before": "function vn(e) {\n  let $ = J9(31),",
    "after": "function vn(e) {\n  const __host = __claudexHostOffersDisabled();\n  return __host && e.reason === \"free_upsell\" ? c(xn, {onClick: () => e.onCta(\"developer_docs\")}) : c(__claudexVendorDirectoryActions, e);\n}\nfunction __claudexVendorDirectoryActions(e) {\n  let $ = J9(31),"
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "directory-api-refusal-without-upgrade-advice",
    "before": "defaultMessage:\n        \"Managing directory submissions needs a paid Claudex plan. Switch to an organization on a paid plan, or ask an admin to upgrade this one.\",\n      id: \"TWv0qkxcQ6\",",
    "after": "defaultMessage: \"Directory submissions aren’t available here\",\n      id: \"8/fPcLQFEt\","
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "directory-api-refusal-neutral-title",
    "before": "defaultMessage: \"This organization isn’t on a paid plan\",\n      id: \"kPV9pNyzCQ\",",
    "after": "defaultMessage: \"Directory submissions aren’t available here\",\n      id: \"8/fPcLQFEt\","
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "verified-requirement-copy-component",
    "before": "function Yh(e) {",
    "after": "function __claudexVerifiedRequirementCopy(e) {\n  const __host = __claudexHostOffersDisabled();\n  return __host ? y(X, {defaultMessage: \"Eligibility\", id: \"fKCtzEzbXd\"}) : y(X, {defaultMessage: \"A paid plan\", id: \"MOdgy6fAUE\"});\n}\nfunction __claudexVerifiedUnavailableCopy(e) {\n  const __host = __claudexHostOffersDisabled();\n  return __host ? y(X, {defaultMessage: \"Unavailable\", id: \"UpwcFdTuii\"}) : y(X, {defaultMessage: \"Verified needs a paid plan. Upgrade your organization’s plan to request it.\", id: \"a0gat8MFGD\"});\n}\nfunction Yh(e) {"
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "verified-no-plan-badge",
    "before": "y(X, { defaultMessage: \"A paid plan\", id: \"MOdgy6fAUE\" })",
    "after": "y(__claudexVerifiedRequirementCopy, {})"
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "verified-no-upgrade-advice",
    "before": "y(X, {\n                  defaultMessage:\n                    \"Verified needs a paid plan. Upgrade your organization’s plan to request it.\",\n                  id: \"a0gat8MFGD\",\n                })",
    "after": "y(__claudexVerifiedUnavailableCopy, {})"
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "directory-primary-plugin-offer-component",
    "before": "function pK(e) {",
    "after": "var __claudexPrimaryPluginUpgrade = __claudexWithoutVendorOffer(function () { return y(G, {href: _o, children: y(X, {...tK.upgrade})}); });\nfunction pK(e) {"
  },
  {
    "file": "9cc321a7bf5ab7afaf651b6dadcd8ade18a2589bdd18253f-D0CaVTdB.js",
    "name": "directory-primary-plugin-no-upgrade-link",
    "before": "y(G, { href: _o, children: y(X, { ...tK.upgrade }) })",
    "after": "y(__claudexPrimaryPluginUpgrade, {})"
  },
  {
    "file": "ca89a7211-CGoTqmNs.js",
    "name": "waitlist-no-plan-offer-button",
    "before": "function Pe(e) {",
    "after": "var Pe = __claudexWithoutVendorOffer(__claudexVendor_Pe);\nfunction __claudexVendor_Pe(e) {"
  },
  {
    "file": "ca89a7211-CGoTqmNs.js",
    "name": "waitlist-neutral-plan-block-explanation",
    "before": "              className: \"text-body text-primary\",\n              children: c(I, { id: at, dangerouslyVisiblePublicValues: Z }),",
    "after": "              className: \"text-body text-primary\",\n              children: c(__claudexWaitlistAvailabilityCopy, {}),"
  },
  {
    "file": "ca89a7211-CGoTqmNs.js",
    "name": "waitlist-neutral-stacked-plan-explanation",
    "before": "              ...$e(u && n === \"plan\"),\n              children: c(I, { id: at, dangerouslyVisiblePublicValues: Z }),",
    "after": "              ...$e(u && n === \"plan\"),\n              children: c(__claudexWaitlistAvailabilityCopy, {}),"
  },
  {
    "file": "ca89a7211-CGoTqmNs.js",
    "name": "waitlist-availability-copy-component",
    "before": "function ht(e) {",
    "after": "function __claudexWaitlistAvailabilityCopy() {\n  const __host = __claudexHostOffersDisabled();\n  return __host ? c(z, {defaultMessage: \"Not available\", id: \"7pxoBBVYxQ\"}) : c(I, {id: at, dangerouslyVisiblePublicValues: Z});\n}\nfunction ht(e) {"
  },
  {
    "file": "cde573968-yf15yBON.js",
    "name": "feature-preview-strip-commercial-action",
    "before": "var B = o((o) => {",
    "after": "var B = o(function (e) {\n  const __host = __claudexHostOffersDisabled();\n  return a(__claudexFeaturePreviewCard, __host && e.card.upgradeAction ? {...e, card: {...e.card, upgradeAction: undefined}} : e);\n});\nvar __claudexFeaturePreviewCard = o((o) => {"
  },
  {
    "file": "cf683581d-BrmNIozc.js",
    "name": "hide-design-and-model-commercial-heading",
    "before": "function Zg({",
    "after": "var Zg = __claudexWithoutVendorOffer(__claudexVendorUpgradeHeading);\nfunction __claudexVendorUpgradeHeading({"
  },
  {
    "file": "frame-shell-chrome-1CV0h_Rn.js",
    "name": "artifact-frame-no-commercial-action",
    "before": "          children:\n            n === \"owner\" &&\n            !a &&\n            S(U, {\n              \"data-plan-upgrade\": \"\",\n              variant: \"secondary\",\n              size: \"sm\",\n              href: \"/upgrade?from=artifact_page\",\n              target: \"_top\",\n              children: t.formatMessage(vp.upgrade),\n            }),",
    "after": "          children: null,"
  },
  {
    "file": "shared-12-Dk64PZOo.js",
    "name": "host-plugin-sharing-offer-status",
    "before": "function R3(e, t) {\n  let $ = J9(10),",
    "after": "function R3(e, t) {\n  const __host = __claudexHostOffersDisabled();\n  let $ = J9(10),"
  },
  {
    "file": "shared-12-Dk64PZOo.js",
    "name": "hide-plugin-share-offer-mode",
    "before": "    p = vn(i && !f && !u && e);",
    "after": "    p = vn(i && !f && !u && e) && !__host;"
  }
];

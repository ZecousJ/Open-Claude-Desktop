export const otherOfferRules = [
  {
    file: "ce5ede03c-CJn8Iv3n.js",
    name: "host-chrome-oauth-preserves-denial-and-account-switch",
    before: "function oe({upgradeParams:e}){",
    after: `function oe(props) {
  const host = __claudexHostOffersDisabled();
  return host ? i(M, {
    picture: "noAccess",
    headline: i(S, {defaultMessage: "Connection not allowed", id: "VyuoPcctmb"}),
    content: i(S, {defaultMessage: "This feature isn’t available on your account yet.", id: "7tCnlQvq0Q"}),
  }) : i(__claudexVendorChromeDenial, props);
}
function __claudexVendorChromeDenial({upgradeParams:e}){`,
  },
  {
    file: "ce5ede03c-CJn8Iv3n.js",
    name: "host-office-oauth-preserves-account-and-org-recovery",
    before: 'function Y({suiteName:e="Microsoft Office",',
    after: `function Y(props) {
  const host = __claudexHostOffersDisabled(), screen = __claudexVendorOfficeDenial(props);
  return host ? i(p, {...screen.props,
    headline: i(S, {defaultMessage: "Connection not allowed", id: "VyuoPcctmb"}),
    subheading: i(S, {defaultMessage: "This feature isn’t available on your account yet.", id: "7tCnlQvq0Q"}),
  }) : screen;
}
function __claudexVendorOfficeDenial({suiteName:e="Microsoft Office",`,
  },
  {
    file: "ce5ede03c-CJn8Iv3n.js",
    name: "host-code-oauth-preserves-access-denial",
    before: "function ae(){",
    after: `function ae(props) {
  const host = __claudexHostOffersDisabled();
  return host ? i(M, {
    headline: i(S, {defaultMessage: "Unable to access Claudex Code", id: "8AJ+Fs5oP6"}),
    content: i(S, {defaultMessage: "Claudex Code isn’t available for this account.", id: "PHd+sx3yIc"}),
  }) : i(__claudexVendorCodeDenial, props);
}
function __claudexVendorCodeDenial(){`,
  },
  {
    file: "ce5ede03c-CJn8Iv3n.js",
    name: "host-connection-denial-no-paid-account-pitch",
    before:
      'i(S,{defaultMessage:"We’re sorry, <bold>{clientName}</bold> connections are only available for Claudex.ai paid accounts",id:"3so7YsTKsw",values:{clientName:r||"This application",bold:e=>a("span","font-semibold",e)}})',
    after:
      'i(__claudexOAuthConnectionDenial,{clientName:r||"This application"})',
  },
  {
    file: "ce5ede03c-CJn8Iv3n.js",
    name: "host-connection-denial-localized-copy",
    before: "function U({message:e,",
    after: `function __claudexOAuthConnectionDenial({clientName}) {
  const host = __claudexHostOffersDisabled();
  return i(S, host
    ? {defaultMessage: "This feature isn’t available on your account yet.", id: "7tCnlQvq0Q"}
    : {defaultMessage: "We’re sorry, <bold>{clientName}</bold> connections are only available for Claudex.ai paid accounts", id: "3so7YsTKsw", values: {clientName, bold: e => a("span", "font-semibold", e)}});
}
function U({message:e,`,
  },
  {
    file: "c08ac968d-V7A3gDb9.js",
    name: "host-labs-approved-continuation-context",
    before: "function br(){let $=J9(23),",
    after:
      "function br(){const __hostOffers=__claudexHostOffersDisabled();let $=J9(23),",
  },
  {
    file: "c08ac968d-V7A3gDb9.js",
    name: "host-labs-approved-continues-to-workspace",
    before: 't.replace("/upgrade?initialPlanType=team")',
    after: 't.replace(__hostOffers?"/new":"/upgrade?initialPlanType=team")',
  },
];

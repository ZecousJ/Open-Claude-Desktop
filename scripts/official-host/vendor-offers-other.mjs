export const otherOfferRules = [
  {
    file: 'shared-m-1-Nm0kn4Ee.js',
    name: 'host-limit-error-no-membership-pitch',
    before: 'function Xq() {',
    after: 'var Xq = __claudexWithoutVendorOffer(__claudexVendorLimitPitch);\nfunction __claudexVendorLimitPitch() {',
  },
  {
    file: 'ce5ede03c-BGWssSxs.js',
    name: 'host-chrome-oauth-preserves-denial-and-account-switch',
    before: 'function Gn({ upgradeParams: e }) {',
    after: `function Gn(props) {
  const host = __claudexHostOffersDisabled();
  return host ? l(z, {
    headline: l(k, {defaultMessage: "Connection not allowed", id: "VyuoPcctmb"}),
    content: l(k, {defaultMessage: "This feature isn’t available on your account yet.", id: "7tCnlQvq0Q"}),
  }) : l(__claudexVendorChromeDenial, props);
}
function __claudexVendorChromeDenial({ upgradeParams: e }) {`,
  },
  {
    file: 'ce5ede03c-BGWssSxs.js',
    name: 'host-office-oauth-preserves-account-and-org-recovery',
    before: 'function Kn({\n  suiteName: e = "Microsoft Office",',
    after: `function Kn(props) {
  const host = __claudexHostOffersDisabled(), screen = __claudexVendorOfficeDenial(props);
  return host ? l(O, {...screen.props,
    headline: l(k, {defaultMessage: "Connection not allowed", id: "VyuoPcctmb"}),
    subheading: l(k, {defaultMessage: "This feature isn’t available on your account yet.", id: "7tCnlQvq0Q"}),
  }) : screen;
}
function __claudexVendorOfficeDenial({
  suiteName: e = "Microsoft Office",`,
  },
  {
    file: 'ce5ede03c-BGWssSxs.js',
    name: 'host-code-oauth-preserves-access-denial',
    before: 'function Jn({ teamClaudeCodeGate: e }) {',
    after: `function Jn(props) {
  const host = __claudexHostOffersDisabled();
  return host ? l(O, {
    headline: l(k, {defaultMessage: "Unable to access Claudex Code", id: "8AJ+Fs5oP6"}),
    subheading: l(k, {defaultMessage: "Claudex Code isn’t available for this account.", id: "PHd+sx3yIc"}),
  }) : l(__claudexVendorCodeDenial, props);
}
function __claudexVendorCodeDenial({ teamClaudeCodeGate: e }) {`,
  },
  {
    file: 'ce5ede03c-BGWssSxs.js',
    name: 'host-connection-denial-no-paid-account-pitch',
    before: `          children: l(k, {
            defaultMessage:
              "We’re sorry, <bold>{clientName}</bold> connections are only available for Claudex.ai paid accounts",
            id: "3so7Ys",
            values: {
              clientName: X || "This application",
              bold: (e) => l("span", { className: "font-semibold", children: e }),
            },
          }),`,
    after: `          children: l(__claudexOAuthConnectionDenial, {clientName: X || "This application"}),`,
  },
  {
    file: 'ce5ede03c-BGWssSxs.js',
    name: 'host-connection-denial-localized-copy',
    before: 'function z({ headline: e, content: t, button: n }) {',
    after: `function __claudexOAuthConnectionDenial({clientName}) {
  const host = __claudexHostOffersDisabled();
  return l(k, host
    ? {defaultMessage: "This feature isn’t available on your account yet.", id: "7tCnlQvq0Q"}
    : {defaultMessage: "We’re sorry, <bold>{clientName}</bold> connections are only available for Claudex.ai paid accounts", id: "3so7Ys", values: {clientName, bold: e => l("span", {className: "font-semibold", children: e})}});
}
function z({ headline: e, content: t, button: n }) {`,
  },
  {
    file: 'c08ac968d-s7S0QTRX.js',
    name: 'host-labs-approved-continuation-context',
    before: 'function st() {\n  let e = D(),',
    after: 'function st() {\n  const __hostOffers = __claudexHostOffersDisabled();\n  let e = D(),',
  },
  {
    file: 'c08ac968d-s7S0QTRX.js',
    name: 'host-labs-approved-continues-to-workspace',
    before: '                      e.replace("/upgrade?initialPlanType=team"));',
    after: '                      e.replace(__hostOffers ? "/new" : "/upgrade?initialPlanType=team"));',
  },
];

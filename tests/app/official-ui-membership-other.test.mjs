import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {otherOfferRules} from '../../scripts/official-host/vendor-offers-other.mjs';
import {sessionOfferRules} from '../../scripts/official-host/vendor-offers-session.mjs';
import {hostOfferWrapper} from '../../scripts/official-ui-host-membership.mjs';

const rule = name => otherOfferRules.find(entry => entry.name === name);
const jsx = (type, props) => ({type, props});
function context(host, values = {}) {
  const box = {__claudexHostOffersDisabled: () => host, l: jsx, O: 'oauth', z: 'oauth-with-account-switch', k: 'localized', ...values};
  vm.createContext(box);
  return box;
}
function load(name, box) {
  vm.runInContext(rule(name).after.split('\nfunction __claudexVendor')[0], box);
}
const noPitch = tree => assert.doesNotMatch(JSON.stringify(tree), /upgrade|paid|subscription|\/upgrade|Pro|Max|Team/);

test('Chrome and Code OAuth denials stay denied without a membership purchase action', () => {
  for (const host of [false, true]) {
    const box = context(host, {__claudexVendorChromeDenial: 'vendor-chrome', __claudexVendorCodeDenial: 'vendor-code'});
    load('host-chrome-oauth-preserves-denial-and-account-switch', box);
    load('host-code-oauth-preserves-access-denial', box);
    for (const [component, vendor] of [[box.Gn, 'vendor-chrome'], [box.Jn, 'vendor-code']]) {
      const props = {teamClaudeCodeGate: true, upgradeParams: {hide_free: 'true'}};
      const screen = component(props);
      if (!host) {
        assert.equal(screen.type, vendor);
        assert.equal(screen.props, props);
        continue;
      }
      noPitch(screen);
      assert.equal(screen.props.button, undefined);
      assert.ok(screen.props.headline.props.id);
      assert.ok((screen.props.content ?? screen.props.subheading).props.id);
    }
    if (host) assert.equal(box.Gn({}).type, 'oauth-with-account-switch');
  }
});

test('Office OAuth denial preserves recovery controls, organization and callbacks', () => {
  for (const host of [false, true]) {
    let switched = 0, received;
    const button = jsx('recovery', {onClick: () => switched++, organizationName: 'Research', organizationUuid: 'org-1'});
    const original = jsx('oauth', {headline: 'paid plans', subheading: '/upgrade', button});
    const box = context(host, {__claudexVendorOfficeDenial: props => {received = props; return original;}});
    load('host-office-oauth-preserves-account-and-org-recovery', box);
    const props = {hasMultipleOrgs: true, onSwitchOrg: button.props.onClick};
    const screen = box.Kn(props);
    assert.equal(received, props);
    assert.equal(screen.props.button, button);
    screen.props.button.props.onClick();
    assert.equal(switched, 1);
    if (host) noPitch(screen); else assert.equal(screen, original);
  }
});

test('paid-only connection copy becomes a localized account denial', () => {
  for (const host of [false, true]) {
    const box = context(host);
    vm.runInContext(rule('host-connection-denial-localized-copy').after.split('\nfunction z(')[0], box);
    const message = box.__claudexOAuthConnectionDenial({clientName: 'Example'});
    assert.ok(message.props.id);
    if (host) noPitch(message);
    else {assert.match(message.props.defaultMessage, /paid accounts/); assert.equal(message.props.values.clientName, 'Example');}
  }
});

test('approved Labs continuation opens the workspace for a host account', () => {
  for (const host of [false, true]) {
    let destination;
    const box = context(host, {__hostOffers: host, e: {replace: value => {destination = value;}}});
    const source = rule('host-labs-approved-continues-to-workspace').after.trim().replace(/\);$/, ';');
    vm.runInContext(source, box);
    assert.equal(destination, host ? '/new' : '/upgrade?initialPlanType=team');
  }
});

test('quota pitch wrapper preserves vendor rendering outside host accounts', () => {
  for (const host of [false, true]) {
    const box = context(host, {__claudexOfferElement: jsx, __claudexVendorLimitPitch: () => jsx('pitch', {})});
    vm.runInContext(hostOfferWrapper.replace(/^import[^\n]*\n/, ''), box);
    load('host-limit-error-no-membership-pitch', box);
    const props = {window: 'weekly'};
    const screen = box.Xq(props);
    if (host) assert.equal(screen, null);
    else {assert.equal(screen.type, box.__claudexVendorLimitPitch); assert.equal(screen.props, props);}
  }
});

test('app integration cards keep usable registry entries and omit purchase-only records', () => {
  const entries = {code: {href: '/upgrade?feature=code'}, cowork: {href: '/upgrade?feature=cowork'}, desktop: {href: '/download', officeProduct: false}};
  const source = sessionOfferRules.find(entry => entry.name === 'host-recommendations-no-code-cowork-purchase').after.split('\nfunction __claudexVendorAppRegistry')[0];
  for (const host of [false, true]) {
    const box = context(host, {__claudexVendorAppRegistry: () => entries});
    vm.runInContext(source, box);
    const registry = box.ue({});
    assert.equal(registry.desktop, entries.desktop);
    assert.equal(Object.hasOwn(registry, 'code'), !host);
    assert.equal(Object.hasOwn(registry, 'cowork'), !host);
    if (!host) assert.equal(registry, entries);
  }
});

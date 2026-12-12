import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { otherOfferRules } from '../../scripts/official-host/vendor-offers-other.mjs';
import { sessionOfferRules } from '../../scripts/official-host/vendor-offers-session.mjs';

const rule = (name) => otherOfferRules.find((entry) => entry.name === name);
const jsx = (type, props) => ({ type, props });

function context(host, values = {}) {
  const box = {
    __claudexHostOffersDisabled: () => host,
    i: jsx,
    a: (type, className, children) => ({ type, props: { className, children } }),
    p: 'oauth',
    M: 'oauth-with-account-switch',
    S: 'localized',
    ...values,
  };
  vm.createContext(box);
  return box;
}

function load(name, box) {
  vm.runInContext(rule(name).after.split('\nfunction __claudexVendor')[0], box);
}

const noPitch = (tree) =>
  assert.doesNotMatch(JSON.stringify(tree), /upgrade|paid|subscription|\/upgrade|Pro|Max|Team/);

test('Chrome and Code OAuth denials stay denied without a membership purchase action', () => {
  for (const host of [false, true]) {
    const box = context(host, {
      __claudexVendorChromeDenial: 'vendor-chrome',
      __claudexVendorCodeDenial: 'vendor-code',
    });
    load('host-chrome-oauth-preserves-denial-and-account-switch', box);
    load('host-code-oauth-preserves-access-denial', box);
    for (const [component, vendor] of [
      [box.oe, 'vendor-chrome'],
      [box.ae, 'vendor-code'],
    ]) {
      const props = { teamClaudeCodeGate: true, upgradeParams: { hide_free: 'true' } };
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
    if (host) assert.equal(box.oe({}).type, 'oauth-with-account-switch');
  }
});

test('Office OAuth denial preserves recovery controls, organization and callbacks', () => {
  for (const host of [false, true]) {
    let switched = 0;
    let received;
    const button = jsx('recovery', {
      onClick: () => switched++,
      organizationName: 'Research',
      organizationUuid: 'org-1',
    });
    const original = jsx('oauth', { headline: 'paid plans', subheading: '/upgrade', button });
    const box = context(host, {
      __claudexVendorOfficeDenial: (props) => {
        received = props;
        return original;
      },
    });
    load('host-office-oauth-preserves-account-and-org-recovery', box);
    const props = { hasMultipleOrgs: true, onSwitchOrg: button.props.onClick };
    const screen = box.Y(props);
    assert.equal(received, props);
    assert.equal(screen.props.button, button);
    screen.props.button.props.onClick();
    assert.equal(switched, 1);
    if (host) noPitch(screen);
    else assert.equal(screen, original);
  }
});

test('paid-only connection copy becomes a localized account denial', () => {
  for (const host of [false, true]) {
    const box = context(host);
    vm.runInContext(rule('host-connection-denial-localized-copy').after.split('\nfunction U(')[0], box);
    const message = box.__claudexOAuthConnectionDenial({ clientName: 'Example' });
    assert.ok(message.props.id);
    if (host) {
      noPitch(message);
    } else {
      assert.match(message.props.defaultMessage, /paid accounts/);
      assert.equal(message.props.values.clientName, 'Example');
    }
  }
});

test('approved Labs continuation opens the workspace for a host account', () => {
  for (const host of [false, true]) {
    let destination;
    const box = context(host, {
      __hostOffers: host,
      t: { replace: (value) => (destination = value) },
    });
    vm.runInContext(rule('host-labs-approved-continues-to-workspace').after + ';', box);
    assert.equal(destination, host ? '/new' : '/upgrade?initialPlanType=team');
  }
});

test('app integration cards keep usable registry entries and replace upgrade-only hrefs for host accounts', () => {
  const source = sessionOfferRules
    .find((entry) => entry.name === 'host-recommendations-no-code-cowork-purchase')
    .after.split('\nfunction __claudexVendorAppRegistry')[0];
  for (const host of [false, true]) {
    const upgradeEntry = { href: '/upgrade?feature=code', label: 'Code' };
    const directEntry = { href: '/download', label: 'Desktop' };
    const box = context(host, {
      __claudexVendorAppRegistry: (id) => (id === 'code' ? upgradeEntry : directEntry),
    });
    vm.runInContext(source, box);
    assert.equal(box.J('desktop', {}), directEntry);
    assert.equal(box.J('code', {}).href, host ? '/code' : '/upgrade?feature=code');
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {sessionOfferRules} from '../../scripts/official-host/vendor-offers-session.mjs';

const rule = name => sessionOfferRules.find(entry => entry.name === name);
const jsx = (type, props) => ({type, props});
const eB = Object.fromEntries(['generic', 'session', 'weekly', 'model'].map(key => [key, {id: key}]));
const zq = Object.fromEntries(['generic', 'session', 'weekly', 'model'].flatMap(key => ['', 'At', 'On'].map(reset => [key + reset + (key === 'model' ? 'WithoutComposer' : ''), {id: key + reset}])));

function context(host, extra = {}) {
  const value = {__claudexHostOffersDisabled: () => host, tT: jsx, a: jsx, r: jsx, i: jsx, f: jsx, n: jsx, gZ: 'message', eB, zq, ...extra};
  vm.createContext(value);
  return value;
}

function load(name, box) {
  const source = rule(name).after.split('\nfunction __claudexVendor')[0];
  vm.runInContext(source, box);
}

test('quota dialogs retain real window, model, reset time and day through existing localized messages', () => {
  const box = context(true);
  load('host-limit-dialog-title', box);
  load('host-limit-dialog-reset-facts', box);
  for (const windowName of ['5h', '7d', '7d_cowork', null]) {
    for (const modelDisplayName of [null, 'Opus']) {
      for (const reset of [{}, {resetTime: '21:30'}, {resetTime: '21:30', resetDay: 'Dec 4'}]) {
        const facts = {windowName, modelDisplayName, ...reset};
        const heading = box.TB({facts}).props;
        const body = box.GR({facts}).props;
        assert.ok(heading.id);
        assert.ok(body.id);
        const window = modelDisplayName ? 'model' : windowName === '5h' ? 'session' : ['7d', '7d_cowork'].includes(windowName) ? 'weekly' : 'generic';
        assert.equal(heading.id, window);
        assert.equal(body.id, window + (reset.resetTime ? reset.resetDay ? 'On' : 'At' : ''));
        assert.equal(body.cta, undefined);
        assert.equal(body.values.time, reset.resetTime);
        assert.equal(body.values.day, reset.resetDay);
        assert.equal(body.values.model, modelDisplayName);
        assert.equal(heading.values.model, modelDisplayName);
      }
    }
  }
});

test('limit actions remove membership offers while retaining billing, admin requests and settled status', () => {
  let action;
  for (const host of [false, true]) {
    const box = context(host, {__claudexVendorLimitAction: () => action});
    load('host-limit-actions-preserve-billing-and-requests', box);
    for (action of ['contact-sales', 'subscribe', 'subscribe-pro-only', 'subscribe-max', 'subscribe-max-20x']) {
      assert.equal(box.tK(true), host ? 'none' : action);
    }
    for (action of ['enable-overages', 'overages-or-upgrade', 'request-extra-usage', 'request-seat', 'manage-members', 'none']) {
      assert.equal(box.tK(true), action);
    }
  }
});

test('overage and spend-limit dialogs keep credit purchase, quota and save callbacks', () => {
  const props = {messageLimit: {windows: {'5h': {resets_at: 1800000000}}}, onOveragesClick() {}, onSaved() {}, thenAddFunds: true, canUpgradeToPro: true, canUpgradeToMax: true, canUpgradeToMax20x: true, canUpgradeToTeam: true};
  for (const host of [false, true]) {
    const box = context(host, {__claudexVendorOveragesDialog: 'overages', __claudexVendorSpendLimit: 'spend'});
    load('host-overages-dialog-preserve-credit-purchase', box);
    load('host-spend-limit-preserve-billing-controls', box);
    const overages = box.W(props).props;
    const spend = box.l(props).props;
    assert.equal(overages.messageLimit, props.messageLimit);
    assert.equal(overages.onOveragesClick, props.onOveragesClick);
    assert.equal(spend.onSaved, props.onSaved);
    assert.equal(spend.thenAddFunds, true);
    for (const key of ['canUpgradeToPro', 'canUpgradeToMax', 'canUpgradeToMax20x', 'canUpgradeToTeam']) assert.equal(overages[key], !host);
    assert.equal(spend.canUpgradeToMax, !host);
    assert.equal(spend.canUpgradeToMax20x, !host);
    if (!host) {assert.equal(overages, props); assert.equal(spend, props);}
  }
});

test('host quota modal chooses the quota body and retains its dismissal', () => {
  const props = {proOffer: {arm: 'pro-card'}, exposedArm: 'pro-card', onClose() {}, onDismissed() {}};
  for (const host of [false, true]) {
    const box = context(host, {__claudexVendorrQ: 'dialog'});
    load('host-limit-dialog-no-pro-arm', box);
    const out = box.rQ(props).props;
    assert.equal(out.proOffer, host ? undefined : props.proOffer);
    assert.equal(out.onClose, props.onClose);
    assert.equal(out.onDismissed, props.onDismissed);
  }
});

test('the plan-pitch provider retains the standard quota composer and its children', () => {
  const children = {composer: true};
  const box = context(true, {PF: {Provider: 'quota-provider'}, $h: {Provider: 'quota-presentation'}, Ku: {treatment: null}, Yf: {candidate: false}});
  load('host-limit-panel-retains-standard-quota-composer', box);
  const out = box.SC({children});
  assert.equal(out.type, 'quota-provider');
  assert.equal(out.props.value, box.Ku);
  assert.equal(out.props.children.props.value, box.Yf);
  assert.equal(out.props.children.props.children, children);
});

test('missing host usage metadata shows a localized unavailable state without mounting plan promotions', () => {
  for (const host of [false, true]) {
    const box = context(host, {g: jsx, X: 'message', __claudexVendorUsageSettings: 'usage-settings'});
    load('host-usage-metadata-unavailable-without-plan-offer', box);
    const out = box.hs();
    assert.equal(out.type, host ? 'p' : 'usage-settings');
    if (host) assert.equal(out.props.children.props.id, 'cPhKTw');
  }
});

test('blocked Cowork send shows the existing unavailable explanation and keeps the refusal callback', () => {
  const expression = rule('host-cowork-submit-explains-unavailable').after.split('    r = ')[1].split(',\n    d = ')[0];
  let host = true, vendorCalls = 0, error;
  const box = context(host, {__hostOffers: host, __vendorBlocked: () => vendorCalls++, i: {formatMessage: message => message.defaultMessage}, PA: {coworkUnavailableForOrg: {defaultMessage: 'Cowork is unavailable'}}, s: value => {error = value;}});
  vm.runInContext(`function blocked() {return ${expression};}`, box);
  box.blocked()();
  assert.equal(error, 'Cowork is unavailable');
  assert.equal(vendorCalls, 0);
  box.__hostOffers = false;
  box.blocked()();
  assert.equal(vendorCalls, 1);
});

test('a blocked folder action remains disabled and usable vendor actions keep their handler', () => {
  for (const host of [false, true]) {
    const box = context(host, {u: 'button'});
    vm.runInContext(rule('host-folder-unavailable-context').after.split('\nfunction O(')[0], box);
    const props = {onClick() {}, children: 'Use a folder'};
    const button = box.__claudexFolderUpsellButton(props).props;
    assert.equal(button.disabled, host);
    assert.equal(button.onClick, host ? undefined : props.onClick);
    assert.equal(button.children, props.children);
  }
});

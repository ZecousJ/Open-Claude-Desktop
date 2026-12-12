import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { sessionOfferRules } from '../../scripts/official-host/vendor-offers-session.mjs';

const rule = (name) => sessionOfferRules.find((entry) => entry.name === name);
const jsx = (type, props) => ({ type, props });
const dE = Object.fromEntries(['generic', 'session', 'weekly', 'model'].map((key) => [key, { id: key }]));
const yE = {
  generic: { hint: { none: { id: 'generic' }, at: { id: 'genericAt' }, on: { id: 'genericOn' } } },
  session: { hint: { none: { id: 'session' }, at: { id: 'sessionAt' }, on: { id: 'sessionOn' } } },
  weekly: { hint: { none: { id: 'weekly' }, at: { id: 'weeklyAt' }, on: { id: 'weeklyOn' } } },
  model: { hintWithoutComposer: { none: { id: 'model' }, at: { id: 'modelAt' }, on: { id: 'modelOn' } } },
};

function context(host, extra = {}) {
  const value = {
    __claudexHostOffersDisabled: () => host,
    _: jsx,
    s: jsx,
    r: jsx,
    o: jsx,
    c: jsx,
    d: (type, children) => ({ type, props: { children } }),
    b: (type, className, children) => ({ type, props: { className, children } }),
    f: 'Fragment',
    x: (...args) => args,
    L: { Title: 'DialogTitle' },
    G: 'Button',
    X: 'message',
    dE,
    yE,
    ...extra,
  };
  vm.createContext(value);
  return value;
}

function load(name, box) {
  const source = rule(name).after.split('\nfunction __claudexVendor')[0];
  vm.runInContext(source, box);
}

test('desktop routes explicit credit purchases to checkout and preserves automatic notices', () => {
  const calls = [];
  const box = context(true, {
    __claudexInlineBilling: true,
    __claudexTopUp: () => calls.push('checkout'),
    jM: [() => calls.push('purchase')],
    TM: [(_limit, _warning, source) => calls.push(source.entryPoint)],
  });
  load('host-credit-purchase', box);
  load('host-usage-banner-purchase', box);
  const banner = (entryPoint) => box.DM({}, false, { entryPoint });
  assert.equal(box.NM({}), true);
  banner('limit_banner_cta');
  banner('code_usage_band_cta');
  banner('limit_banner_auto_open');
  assert.deepEqual(calls, ['checkout', 'checkout', 'checkout', 'limit_banner_auto_open']);
  calls.length = 0;
  delete box.__claudexInlineBilling;
  assert.equal(box.NM({}), true);
  banner('limit_banner_cta');
  assert.deepEqual(calls, ['purchase', 'limit_banner_cta']);
});

test('the usage panel keeps spending existing credits and auto-reload separate from purchases', () => {
  const box = context(true, {
    __claudexInlineBilling: true,
    __claudexTopUp: () => 'checkout',
    f: 'label', Fe: 'icon', Ht: () => 'spend',
    u: { buyCredits: () => 'purchase', autoReload: () => 'reload' },
    J: true, q: (route) => route,
  });
  const overages = vm.runInContext(`M => ({${rule('host-overages-purchase').after}}).onClick()`, box);
  const notice = vm.runInContext(`d => ({${rule('host-usage-notice-purchase').after})}).onAction()`, box);
  const settings = vm.runInContext(`() => ${rule('host-settings-purchase').after}`, box);
  assert.equal(overages(true), 'spend');
  assert.equal(overages(false), 'checkout');
  assert.equal(notice(false), 'reload');
  assert.equal(notice(true), 'checkout');
  assert.equal(settings(), 'checkout');
  delete box.__claudexInlineBilling;
  assert.equal(notice(true), 'purchase');
  assert.equal(settings(), 'buy-credits');
});

test('quota dialogs retain real window, model, reset time and day through existing localized messages', () => {
  for (const windowName of ['5h', '7d', '7d_cowork', null]) {
    for (const modelDisplayName of [null, 'Opus']) {
      for (const reset of [{}, { resetTime: '21:30' }, { resetTime: '21:30', resetDay: 'Dec 4' }]) {
        const facts = { windowName, modelDisplayName, ...reset };
        const box = context(true, { uY: () => facts, dY: 'Desc', cY: 'Close' });
        load('host-limit-dialog-title', box);
        load('host-limit-dialog-reset-facts', box);
        const titleTree = box.VY({ onClose: () => {}, onDismiss: () => {} });
        const heading = titleTree.props.children[0].props.children.props;
        const body = box.fY({ facts }).props;
        assert.ok(heading.id);
        assert.ok(body.id);
        const windowKey = modelDisplayName
          ? 'model'
          : windowName === '5h'
            ? 'session'
            : ['7d', '7d_cowork'].includes(windowName)
              ? 'weekly'
              : 'generic';
        assert.equal(heading.id, windowKey);
        assert.equal(body.id, windowKey + (reset.resetTime ? (reset.resetDay ? 'On' : 'At') : ''));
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
    const box = context(host, { __claudexVendorLimitAction: () => action });
    load('host-limit-actions-preserve-billing-and-requests', box);
    for (action of ['contact-sales', 'subscribe', 'subscribe-pro-only', 'subscribe-max', 'subscribe-max-20x']) {
      assert.equal(box.XF(true, false), host ? 'none' : action);
    }
    for (action of ['enable-overages', 'overages-or-upgrade', 'request-extra-usage', 'request-seat', 'manage-members', 'none']) {
      assert.equal(box.XF(true, false), action);
    }
  }
});

test('overage and spend-limit dialogs keep credit purchase, quota and save callbacks', () => {
  const props = {
    messageLimit: { windows: { '5h': { resets_at: 1800000000 } } },
    onOveragesClick() {},
    onSaved() {},
    thenAddFunds: true,
    canUpgradeToPro: true,
    canUpgradeToMax: true,
    canUpgradeToMax20x: true,
    canUpgradeToTeam: true,
  };
  for (const host of [false, true]) {
    const box = context(host, {
      __claudexVendorOveragesDialog: 'overages',
      __claudexVendorSpendLimit: 'spend',
    });
    load('host-overages-dialog-preserve-credit-purchase', box);
    load('host-spend-limit-preserve-billing-controls', box);
    const overages = box.tt(props).props;
    const spend = box.u(props).props;
    assert.equal(overages.messageLimit, props.messageLimit);
    assert.equal(overages.onOveragesClick, props.onOveragesClick);
    assert.equal(spend.onSaved, props.onSaved);
    assert.equal(spend.thenAddFunds, true);
    for (const key of ['canUpgradeToPro', 'canUpgradeToMax', 'canUpgradeToMax20x', 'canUpgradeToTeam']) {
      assert.equal(overages[key], !host);
    }
    assert.equal(spend.canUpgradeToMax, !host);
    assert.equal(spend.canUpgradeToMax20x, !host);
    if (!host) {
      assert.equal(overages, props);
      assert.equal(spend, props);
    }
  }
});

test('host quota modal strips proOffer, exposedArm, and winback while retaining dismissal', () => {
  const props = {
    proOffer: { arm: 'pro-card' },
    exposedArm: 'pro-card',
    winback: { id: 'w1' },
    onClose() {},
    onDismissed() {},
  };
  for (const host of [false, true]) {
    const box = context(host, { __claudexVendorzY: 'dialog' });
    load('host-limit-dialog-no-pro-arm', box);
    const out = box.zY(props).props;
    assert.equal(out.proOffer, host ? undefined : props.proOffer);
    assert.equal(out.exposedArm, host ? undefined : props.exposedArm);
    assert.equal(out.winback, host ? undefined : props.winback);
    assert.equal(out.onClose, props.onClose);
    assert.equal(out.onDismissed, props.onDismissed);
  }
});

test('missing host usage metadata shows a localized unavailable state without mounting plan promotions', () => {
  const expr = rule('host-usage-metadata-unavailable-without-plan-offer').after;
  for (const host of [false, true]) {
    const out = vm.runInNewContext(expr, {
      __claudexHostOffersDisabled: () => host,
      p: { formatMessage: (msg) => msg },
    });
    assert.equal(out.id, host ? '7pxoBBVYxQ' : 'd316b7D82O');
    if (host) assert.equal(out.defaultMessage, 'Not available');
  }
});

test('a blocked folder action remains disabled and usable vendor actions keep their handler', () => {
  for (const host of [false, true]) {
    const box = context(host, { _: 'button' });
    vm.runInContext(rule('host-folder-unavailable-context').after.split('\nfunction K(')[0], box);
    const props = { onClick() {}, children: 'Use a folder' };
    const button = box.__claudexFolderUpsellButton(props).props;
    assert.equal(button.disabled, host);
    assert.equal(button.onClick, host ? undefined : props.onClick);
    assert.equal(button.children, props.children);
  }
});

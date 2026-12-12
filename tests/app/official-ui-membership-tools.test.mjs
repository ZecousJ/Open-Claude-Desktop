import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { toolsOfferRules } from '../../scripts/official-host/vendor-offers-tools.mjs';

const rule = (name) => toolsOfferRules.find((r) => r.name === name);
const jsx = (type, props) => ({ type, props });

function component(name, fn, host, extra = {}) {
  const source = rule(name).after.split('\nfunction __claudexVendor')[0];
  const vendors = [...rule(name).after.matchAll(/\b(__claudexVendor\w+)\b/g)].map((m) => m[1]);
  const context = {
    __claudexHostOffersDisabled: () => host,
    y: jsx,
    u: jsx,
    Z: 'message',
    sE: 'docs',
    ...Object.fromEntries(vendors.map((v) => [v, v])),
    ...extra,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return (props) => context[fn](props);
}

test('sharing removes commercial options while retaining the real sharing branch', () => {
  const expr = rule('hide-artifact-publishing-team-offer').after;
  assert.ok(expr.includes('T=!__host&&__vendorShareOffer'));
  for (const host of [false, true]) {
    let calls = 0;
    const box = {
      __host: host,
      te: () => {
        calls++;
        return true;
      },
      Y: (_kind, T) => ({ handleUpgradeClick: T, handleOptionSelected: T }),
    };
    vm.runInNewContext(`let ${expr.replace(/,$/, '')}; this.T = T;`, box);
    assert.equal(calls, 1);
    assert.equal(box.T, !host);
  }
});

test('skills keep real policy restrictions without plan-upgrade reason for host accounts', () => {
  const body = rule('show-neutral-unavailable-skill-permission').after;
  for (const host of [false, true]) {
    const run = vm.runInNewContext(
      `(i, __claudexHostOffersDisabled) => { switch ("not-available") { ${body} } }`,
    );
    assert.deepEqual({ ...run({ reason: 'plan' }, () => host) }, host ? { state: 'withheld' } : { state: 'withheld', reason: 'plan' });
    assert.deepEqual({ ...run({ reason: 'organization' }, () => host) }, { state: 'withheld' });
  }
});

test('artifact frame removes commercial upgrade action', () => {
  assert.equal(rule('artifact-frame-no-commercial-action').after.trim(), 'children:null');
});

test('directory refusals keep access explanations and the documentation action', () => {
  for (const host of [false, true]) {
    for (const reason of ['free_upsell', 'no_permission', 'unsupported_org']) {
      const props = { reason, isPersonalOrg: false };
      const title = component('directory-neutral-blocked-heading', 'nE', host)(props);
      assert.equal(title.type, host && reason === 'free_upsell' ? 'message' : '__claudexVendorDirectoryHeading');
      const description = component('directory-preserve-permissions-without-paid-promotion', 'rE', host)(props);
      assert.equal(description.type, host && reason !== 'unsupported_org' ? 'p' : '__claudexVendorDirectoryDescription');
    }
  }
  let clicked;
  const docs = component('directory-no-commercial-cta', 'iE', true)({
    reason: 'free_upsell',
    onCta: (value) => (clicked = value),
  });
  assert.equal(docs.type, 'docs');
  docs.props.onClick();
  assert.equal(clicked, 'developer_docs');
});

test('connector limit guidance remains actionable in English and Chinese', () => {
  for (const locale of ['en-US', 'zh-Hans']) {
    const source = rule('connector-form-limit-copy-component').after.split('\nfunction tE')[0];
    const context = {
      __claudexHostOffersDisabled: () => true,
      X: () => ({ locale, formatMessage: (m) => m.defaultMessage }),
    };
    vm.createContext(context);
    vm.runInContext(source, context);
    assert.match(
      context.__claudexConnectorFormLimitCopy(),
      locale === 'zh-Hans' ? /数量上限.*移除/ : /limit.*Remove/,
    );
  }
});

test('feature previews retain usable actions and remove only the commercial action', () => {
  for (const host of [false, true]) {
    const source = rule('feature-preview-strip-commercial-action').after.split(',__claudexFeaturePreviewCard=')[0];
    const context = {
      __claudexHostOffersDisabled: () => host,
      h: (fn) => fn,
      u: jsx,
      __claudexFeaturePreviewCard: 'preview',
    };
    vm.createContext(context);
    vm.runInContext('var ' + source, context);
    const props = {
      card: { upgradeAction: { href: '/upgrade' }, singleAction: { href: '/messages' }, items: [{ id: 'connector' }] },
      width: 'full',
    };
    const out = context.la(props);
    assert.equal(!!out.props.card.upgradeAction, !host);
    assert.equal(out.props.card.singleAction, props.card.singleAction);
    assert.equal(out.props.card.items, props.card.items);
    if (!host) assert.equal(out.props, props);
  }
});

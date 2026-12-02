import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { transformSync } from 'esbuild';
import { brandedModule } from '../../scripts/official-web-assets.mjs';
import { promotionsOfferRules } from '../../scripts/official-host/vendor-offers-promotions.mjs';

const root = path.join(process.env.CLAUDEX_OFFICIAL_EXTRACTED ?? '.restore/archive-extracted',
  'claude-frontend-4.4212.0/src/cloud/assets/v1');
const sources = new Map();
for (const file of new Set(promotionsOfferRules.map(rule => rule.file))) {
  let source = brandedModule(fs.readFileSync(path.join(root, file), 'utf8'));
  for (const rule of promotionsOfferRules.filter(rule => rule.file === file)) {
    assert.equal(source.split(rule.before).length - 1, 1, rule.name);
    source = source.replace(rule.before, rule.after);
  }
  sources.set(file, source);
}

function section(file, start, end) {
  const source = sources.get(file);
  const at = source.indexOf(start);
  const to = source.indexOf(end, at);
  assert.ok(at >= 0 && to > at, `Missing ${file}: ${start}`);
  return source.slice(at, to);
}

function evaluate(source, context) {
  context.URL ??= URL;
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.result;
}

const compiler = {
  J9: () => [],
  J0: () => true,
  J1: () => true,
  J2: () => true,
  K0: (_cache, _slot, value) => value,
  K1: (_cache, _slot, _dependency, value) => value,
  I1: (_cache, _slot, value) => value,
};

test('promotion replacements match pinned inputs once and every affected module parses', () => {
  for (const source of sources.values()) transformSync(source, { loader: 'js' });
});

test('membership campaigns are excluded before placement selection while product tips remain', () => {
  const file = 'shared-4-Kt-jV-IU.js';
  const classify = section(file, 'function __claudexMembershipCampaign(', 'function Y3(');
  const exclusion = section(file, '  const __excluded = i;', '  bb0: {\n    if (!a || a.size === 0)');
  const context = {
    $: [], __host: true, existing: new Set(['already-hidden']),
    b: { experiences: [
      { id: 'upgrade-action', content: { ctaActions: [{ type: 'upgrade', value: '/upgrade/pro' }] } },
      { id: 'upgrade-sequence', content: { ctaActions: [{ actions: [{ type: 'href', value: 'https://claude.ai/upgrade' }] }] } },
      { id: 'home-trial', content: { buttonHref: '/upgrade/trial' } },
      { id: 'external-pricing', content: { ctaHref: 'https://claude.com/pricing' } },
      { id: 'enrollment', content: { buttonHref: '/create/team' } },
      { id: 'external-download', content: { buttonHref: 'https://claude.com/download' } },
      { id: 'other-site', content: { buttonHref: 'https://example.com/pricing' } },
      { id: 'gift', content: { ctaHref: '/gift' } },
      { id: 'secondary-upgrade', content: { buttonHref: '/new', secondaryButtonHref: '/upgrade' } },
      { id: 'download', content: { ctaActions: [{ type: 'download', value: 'excel' }] } },
      { id: 'permission', content: { ctaActions: [{ type: 'remote', id: 'request_operon_access' }] } },
      { id: 'artifact', content: { ctaAction: { type: 'href', value: '/artifacts' } } },
      { id: 'prompt', content: { ctaActions: [{ type: 'prompt', value: 'Explain subscriptions' }] } },
    ] },
    J3: (cache, at, ...dependencies) => dependencies.some((value, i) => cache[at + i] !== value),
    K3: (cache, at, ...values) => {
      values.forEach((value, i) => { cache[at + i] = value; });
      return values.at(-1);
    },
  };
  evaluate(classify + `function select() { let i = existing; ${exclusion} return i; } result = select();`, context);
  assert.deepEqual([...context.result], ['already-hidden', 'upgrade-action', 'upgrade-sequence', 'home-trial', 'external-pricing', 'enrollment', 'gift', 'secondary-upgrade']);
  const selected = context.result;
  assert.equal(vm.runInContext('select()', context), selected);
  context.__host = false;
  assert.equal(vm.runInContext('select()', context), context.existing);
  context.__host = true;
  assert.deepEqual([...vm.runInContext('select()', context)], [...selected]);
});

test('host trial-ended selection has no pending hold, query, or modal even with cached trial data', () => {
  const source = section('shared-m-8-CVxtIISM.js', 'function pYF(e)', 'var va4 =');
  for (const host of [false, true]) for (const pending of [false, true]) {
    const context = {
      __claudexHostOffersDisabled: () => host,
      uVV: () => false, AyB: () => false, kNI: () => false, f_w: () => false,
      PQC: () => ({ activeOrganization: { billing_type: 'stripe_subscription' } }),
      rf: () => 'org', mGX: () => !pending,
      lO5: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
      _5: new Set(), rQ: new Map(), WP: 100, gR: 90, $9: 86400, kp: 10000,
      rLY: () => 0, Ca_: () => {}, Date,
      HjX: options => {
        context.queried = options.enabled;
        return { data: { trial_end_at_ts: Date.now() / 1000 - 60, trial_end_requires_action: true },
          dataUpdatedAt: pending ? 0 : 101, errorUpdatedAt: 0, isFetching: pending, isPaused: false };
      },
    };
    const result = evaluate(source + '; result = pYF({enabled: true});', context);
    assert.equal(context.queried, !host);
    assert.equal(result.owed, !host && !pending);
    assert.equal(result.pending, !host && pending);
  }
});

test('science membership CTA is suppressed while downloads and admin access requests remain', () => {
  const source = section('c0c371a67-BPrGW0ul.js', 'function ei()', 'function ti(');
  for (const host of [false, true]) {
    for (const [status, expected] of [['available', 'download'], ['blocked_by_org_tier', host ? null : 'upgrade'], ['blocked_by_org_admin', 'request_access']]) {
      assert.equal(evaluate(source + '; result = ei();', {
        ...compiler, __claudexHostOffersDisabled: () => host,
        Z: () => ({ status }), Xe: () => true, nn: () => 'request',
      }), expected);
    }
  }
});

test('host onboarding advances past plan choice while vendor onboarding retains both plan steps', () => {
  const source = section('c10bf8b47-B-CLUGKi.js', 'function pf(e, t,', 'function mf(');
  for (const host of [false, true]) for (const choice of ['not_chosen', 'personal']) {
    const context = {
      __claudexHostOffersDisabled: () => host,
      Cn: () => ({ account: { uuid: 'user', settings: {}, accepted_clickwrap_versions: [],
        memberships: [{ organization: { capabilities: ['chat'] } }], invites: [] }, isLoading: false }),
      Ln: () => ({ data: true, isLoading: false }), En: () => false, jn: () => false,
      oe: () => new Map(), Pt: () => ({ mutate: () => {} }), qn: () => ({ track: () => {} }),
      bt: () => ({ data: null }), Sn: () => false, Wn: () => false,
      o: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
      ui: () => false, gi: () => false, _i: () => ({}), Zu: () => false, v: fn => fn(),
      Yn: () => false, On: () => false, Dn: () => false, ho: () => true,
      s: initial => ({ current: initial }), _: () => {}, choice,
    };
    const result = evaluate(source + "; result=pf(choice,false,true,'user',undefined,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false);", context);
    assert.equal(result, host ? 'desktop_download' : choice === 'not_chosen' ? 'individual_vs_team' : 'free_vs_paid');
  }
});

test('mixed composer campaigns retain installed products, project tips and connector tips', () => {
  const source = section('shared-6-abVJ5RR0.js', '  return __host && Ie &&', '\n}\nfunction Tb(');
  for (const kind of ['office-addin', 'claude-code', 'projects', 'drive', 'cowork']) {
    const state = { def: { cta: { kind } } };
    for (const host of [false, true]) for (const available of [false, true]) {
      const result = evaluate(`function select() { ${source} } result=select();`, {
        __host: host, Ie: state, s: true, __officeAvailable: available,
        __codeInstalled: available, __codeAvailable: available,
      });
      assert.equal(result, host && !available && ['office-addin', 'claude-code'].includes(kind) ? null : state);
    }
  }
});

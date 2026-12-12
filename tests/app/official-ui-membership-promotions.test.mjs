import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { transformSync } from 'esbuild';
import { brandedModule } from '../../scripts/official-web-assets.mjs';
import { resolveOfficial18Root } from '../../scripts/official-ui-packaged-resources.mjs';
import { promotionsOfferRules } from '../../scripts/official-host/vendor-offers-promotions.mjs';

const root = path.join(resolveOfficial18Root(process.cwd()), 'ion-dist/assets/v1');
const sources = new Map();
for (const file of new Set(promotionsOfferRules.map((rule) => rule.file))) {
  let source = brandedModule(fs.readFileSync(path.join(root, file), 'utf8'));
  for (const rule of promotionsOfferRules.filter((rule) => rule.file === file)) {
    assert.equal(source.split(rule.before).length - 1, 1, rule.name);
    source = source.replace(rule.before, rule.after);
  }
  sources.set(file, source);
}

function section(file, start, end) {
  const source = sources.get(file);
  const at = source.indexOf(start);
  const to = source.indexOf(end, at);
  assert.ok(at >= 0 && to > at, `Missing ${file}: ${start} -> ${end}`);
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
  N0: () => undefined,
  N1: () => undefined,
  K0: (_cache, _slot, value) => value,
  K1: (_cache, _slot, _dependency, value) => value,
  K2: (_cache, _slot, _a, _b, value) => value,
  K3: (_cache, _slot, _a, _b, _c, value) => value,
  K5: (_cache, _slot, ...args) => args.at(-1),
  J5: () => true,
  I1: (_cache, _slot, value) => value,
};

test('promotion replacements match pinned 18.35363.2 inputs once and every affected module parses', () => {
  for (const source of sources.values()) transformSync(source, { loader: 'js' });
});

test('membership campaigns are excluded before placement selection while product tips remain', () => {
  const file = 'shared-26-X6pccS4w.js';
  const classify = section(file, 'function __claudexMembershipCampaign(', 'function Ck(');
  const exclusion = section(file, 'const __excluded=h;', 'bb1:{if(!i||i.size===0){');
  const context = {
    $: [],
    __host: true,
    existing: new Set(['already-hidden']),
    C: {
      experiences: [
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
      ],
    },
    J3: (cache, at, ...dependencies) => dependencies.some((value, i) => cache[at + i] !== value),
    K3: (cache, at, ...values) => {
      values.forEach((value, i) => {
        cache[at + i] = value;
      });
      return values.at(-1);
    },
  };
  evaluate(classify + `function select() { let h = existing; ${exclusion} return h; } result = select();`, context);
  assert.deepEqual([...context.result], [
    'already-hidden',
    'upgrade-action',
    'upgrade-sequence',
    'home-trial',
    'external-pricing',
    'enrollment',
    'gift',
    'secondary-upgrade',
  ]);
  const selected = context.result;
  assert.equal(vm.runInContext('select()', context), selected);
  context.__host = false;
  assert.equal(vm.runInContext('select()', context), context.existing);
  context.__host = true;
  assert.deepEqual([...vm.runInContext('select()', context)], [...selected]);
});

test('host trial-ended selection has no pending hold, query, or modal even with cached trial data', () => {
  const source = section('index-D4cbgaZ8.js', 'function i4t(e)', 'var a4t=');
  for (const host of [false, true]) {
    for (const pending of [false, true]) {
      const context = {
        __claudexHostOffersDisabled: () => host,
        El: () => false,
        Cl: () => false,
        $u: () => false,
        pne: () => false,
        vl: () => ({ activeOrganization: { billing_type: 'stripe_subscription' } }),
        gd: () => 'org',
        _u: () => !pending,
        A: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
        r4t: new Set(),
        x0: new Map(),
        b0: 100,
        t4t: 10000,
        n4t: 86400,
        Y: () => {},
        z: (...a) => a,
        Date,
        $2t: () => ({ planEligible: true, neverBilledUnconfirmed: false }),
        e4t: (settled, data) => settled && Boolean(data?.trial_end_requires_action),
        sxe: (options) => {
          context.queried = options.enabled;
          return {
            data: { trial_end_at_ts: Date.now() / 1000 - 60, trial_end_requires_action: true },
            dataUpdatedAt: pending ? 0 : 101,
            errorUpdatedAt: 0,
            isFetching: pending,
            isPaused: false,
          };
        },
      };
      const result = evaluate(source + '; result = i4t({enabled: true});', context);
      assert.equal(context.queried, !host);
      assert.equal(result.owed, !host && !pending);
      assert.equal(result.pending, !host && pending);
    }
  }
});

test('science membership CTA is suppressed while downloads and admin access requests remain', () => {
  const source = section('c0c371a67-l5tImtIi.js', 'function fr()', 'function pr(');
  for (const host of [false, true]) {
    for (const [status, expected] of [
      ['available', 'download'],
      ['blocked_by_org_tier', host ? null : 'upgrade'],
      ['blocked_by_org_admin', 'request_access'],
    ]) {
      assert.equal(
        evaluate(source + '; result = fr();', {
          ...compiler,
          __claudexHostOffersDisabled: () => host,
          U: () => ({ status }),
          A: () => true,
          It: () => 'request',
        }),
        expected,
      );
    }
  }
});

test('host onboarding advances past plan choice while vendor onboarding retains both plan steps', () => {
  const source = section('c10bf8b47-PS2LK6UW.js', 'function ic(', 'function ac(');
  for (const host of [false, true]) {
    for (const choice of ['not_chosen', 'personal']) {
      const context = {
        ...compiler,
        __claudexHostOffersDisabled: () => host,
        we: () => ({
          account: {
            uuid: 'user',
            settings: {},
            accepted_clickwrap_versions: [],
            memberships: [{ organization: { capabilities: ['chat'] } }],
            invites: [],
          },
          isLoading: false,
          bootstrapFailed: false,
          orgAccessBlockedBy: undefined,
        }),
        Xe: () => ({ data: true, isLoading: false }),
        ke: () => false,
        Dn: () => ({ isLoading: false }),
        Ee: () => false,
        Ge: () => false,
        Ce: () => new Map(),
        _n: () => ({ mutate: () => {} }),
        mt: () => ({ track: () => {} }),
        qt: () => ({ data: null }),
        Cr: () => false,
        Te: () => false,
        kr: () => false,
        p: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
        $e: () => false,
        wi: () => undefined,
        Ci: () => ({ source: undefined, isPending: false }),
        co: () => undefined,
        so: () => false,
        Ue: () => false,
        yt: () => false,
        cc: () => false,
        sc: () => false,
        oc: () => false,
        ac: () => false,
        Tr: [],
        Es: 'jaunty_hammock_check',
        Ts: [],
        te: (x) => x,
        wt: () => false,
        f: (initial) => ({ current: initial }),
        C: () => {},
        v: (...a) => a,
        N3: () => undefined,
        N5: () => undefined,
        jo: () => true,
        Ds: {},
        ys: () => [],
        bs: () => {},
        vs: 'k',
        Mr: () => {},
        Yo: () => undefined,
        gi: () => {},
        choice,
      };
      const result = evaluate(
        source +
          "; result = ic(choice,false,true,'user',undefined,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,() => {},false).step;",
        context,
      );
      assert.equal(
        result,
        host ? 'desktop_download' : choice === 'not_chosen' ? 'individual_vs_team' : 'free_vs_paid',
      );
    }
  }
});

test('mixed composer campaigns retain product/project tips while suppressing commercial office/code pitches', () => {
  const source = section('shared-34-9ixXn1w2.js', 'return __host&&ke&&', '}function tL(');
  for (const kind of ['office-addin', 'claude-code', 'projects', 'drive', 'cowork']) {
    const state = { def: { cta: { kind } } };
    for (const host of [false, true]) {
      const result = evaluate(`function select() { ${source} } result = select();`, {
        __host: host,
        ke: state,
      });
      assert.equal(result, host && ['office-addin', 'claude-code'].includes(kind) ? null : state);
    }
  }
});

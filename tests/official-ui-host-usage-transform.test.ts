import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  deriveOfficialUiHostUsageModule,
  hostUsageOriginalHashes,
  hostUsageRules,
  // @ts-expect-error Build-time pinned JavaScript helper intentionally has no declaration file.
} from "../scripts/official-ui-host-usage.mjs";
// @ts-expect-error Build-time pinned JavaScript helper intentionally has no declaration file.
import { deriveOfficialUiHostAuthModule } from "../scripts/official-ui-host-auth.mjs";
// @ts-expect-error Build-time pinned JavaScript helper intentionally has no declaration file.
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";
import { brandedModule } from "../scripts/official-web-assets.mjs";
import { cost } from "../src/settings/usage-activity/format";
const root = process.cwd();
const source = fs.readFileSync(
  path.join(root, "scripts/official-host/usage-panel.mjs"),
  "utf8",
);
function panel(overrides: any = {}) {
  const hooks = {
    HostUsageActivity: "OriginalClaudexUsageActivity",
    useUsageLocale: () => ({
      ready: true,
      text: (value: string) => value,
      money: (value: number) => cost(value, "en-US"),
      date: (value: number | string) => new Date(value).toLocaleString("en-US"),
    }),
    SettingsSection: "OriginalSettingsSection",
    Button: "OriginalButton",
    Skeleton: "OriginalSkeleton",
    UsageMeter: "OriginalUsageMeter",
    Progress: {
      Root: "OriginalProgress",
      Track: "OriginalTrack",
      Indicator: "OriginalIndicator",
    },
    Dialog: {
      Root: "DialogRoot",
      Trigger: "DialogTrigger",
      Popup: "DialogPopup",
      Header: "DialogHeader",
      CloseButton: "DialogCloseButton",
      Footer: "DialogFooter",
    },
    useId: () => "amount-help",
    useIntl: () => ({
      locale: "en-US",
      formatMessage: (
        { defaultMessage }: { defaultMessage: string },
        values: Record<string, string> = {},
      ) => defaultMessage.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? ""),
    }),
    useSpendAmount: ({ valueMinor }: { valueMinor: number | null }) => ({
      error: null,
      inputProps: { value: valueMinor },
      reset: () => {},
    }),
    useSpendAmountErrors: () => ({}),
    formatSpendAmount: (
      cents: number,
      _currency: string,
      options: { preferWholeNumber?: boolean } = {},
    ) =>
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits:
          options.preferWholeNumber && cents % 100 === 0 ? 0 : 2,
      }).format(cents / 100),
    useState: () => [null, () => {}],
    useEffect: () => {},
    useRef: () => ({ current: 0 }),
    Fragment: "Fragment",
    jsx: (tag: any, props: any) => ({ tag, props }),
    jsxs: (tag: any, props: any) => ({ tag, props }),
    fetch: () => {
      throw Error("Unexpected fetch");
    },
    ...overrides,
  };
  return new Function(
    ...Object.keys(hooks),
    source
      .replace(/^import \{[^}]*\} from "\.\/[^"]+\.js";$/gm, "")
      .replace(/export (?=(?:async )?function)/g, "") +
      "\nreturn {hasHostUsage,HostUsagePanel,HostBillingPanel,ContextPopoverBalance,AccountBalanceRecharge,validateUsageSummary,readUsageSummary};",
  )(...Object.values(hooks));
}
const account = {
  uuid: "owner",
  claudex_host_authentication: {
    version: 1,
    status: "authenticated",
    account_uuid: "owner",
  },
  claudex_usage_summary: {
    version: 1,
    account_uuid: "owner",
    organization_uuid: "org",
    read_only: true,
  },
};
const organization = { uuid: "org" };
test("capability is separately authenticated and exactly account/org bound", () => {
  const { hasHostUsage } = panel();
  assert.equal(hasHostUsage(account, organization), true);
  for (const a of [
    null,
    { uuid: "owner" },
    { ...account, uuid: "other" },
    { ...account, claudex_host_authentication: undefined },
    {
      ...account,
      claudex_usage_summary: {
        ...account.claudex_usage_summary,
        read_only: false,
      },
    },
  ])
    assert.equal(hasHostUsage(a, organization), false);
  assert.equal(hasHostUsage(account, { uuid: "other" }), false);
});
test("pinned modules derive with exact pane/nav scope and fail on changed anchor", () => {
  const official18V1 = path.join(resolveOfficial18Root(root), "ion-dist/assets/v1");
  for (const name of Object.keys(hostUsageOriginalHashes)) {
    const input = brandedModule(
      deriveOfficialUiHostAuthModule(
        name,
        fs.readFileSync(path.join(official18V1, name), "utf8"),
      ),
    );
    const output = deriveOfficialUiHostUsageModule(name, input);
    assert.match(output, /claudex-host-usage\.js/);
    assert.notEqual(input, output);
    const firstRule = hostUsageRules.find((r: any) => r.file === name);
    assert.throws(
      () => deriveOfficialUiHostUsageModule(name, input.replace(firstRule.before, "MUTATED")),
      /anchor mismatch/,
    );
  }
  assert.equal(
    deriveOfficialUiHostUsageModule("unlisted.js", "original"),
    "original",
  );
});
test("the recharge button displays the balance and opens checkout from the clicked control", async () => {
  const button = {};
  let clicked: unknown;
  const { AccountBalanceRecharge } = panel({
    globalThis: { __claudexTopUp: async (trigger: unknown) => { clicked = trigger; return true; } },
  });
  const row = AccountBalanceRecharge({ amount: "$12.34", locale: { text: (text: string) => text } });
  const [amount, recharge] = row.props.children[0].props.children;
  assert.equal(amount.props.children, "$12.34");
  assert.equal(recharge.props.children, "Add funds");
  await recharge.props.onClick({ currentTarget: button });
  assert.equal(clicked, button);
});

test("context popover balance renders Skeleton while loading, displays balance, and hides when unavailable", async () => {
  let state: any;
  let effect: (() => () => void) | undefined;
  const setState = (next: any) => {
    state = typeof next === "function" ? next(state) : next;
  };
  const { ContextPopoverBalance: WebBalance } = panel({
    globalThis: { __claudexReadBalance: async () => 42.5 },
    useState: (init: any) => {
      if (state === undefined) state = typeof init === "function" ? init() : init;
      return [state, setState];
    },
    useEffect: (fn: () => () => void) => {
      effect = fn;
    },
  });
  const loading = WebBalance({ standalone: true, ruled: true });
  assert.equal(loading.tag, "Fragment");
  assert.match(JSON.stringify(loading), /OriginalSkeleton/);
  const cleanupWeb = effect!();
  await new Promise((r) => setImmediate(r));
  assert.equal(state.status, "ready");
  assert.equal(state.value, 42.5);
  const inline = WebBalance();
  assert.equal(inline.tag, "span");
  assert.equal(inline.props["data-claudex-context-balance"], "");
  assert.match(JSON.stringify(inline), /Balance/);
  assert.match(JSON.stringify(inline), /\$42\.50/);
  const ruled = WebBalance({ standalone: true, ruled: true });
  assert.equal(ruled.tag, "Fragment");
  assert.equal(ruled.props.children[0].props.className.includes("h-px"), true);
  assert.match(JSON.stringify(ruled.props.children[1]), /\$42\.50/);
  cleanupWeb();

  let desktopState: any;
  let desktopEffect: (() => () => void) | undefined;
  let fetchedUrl = "";
  let aborted = false;
  const { ContextPopoverBalance: DesktopBalance } = panel({
    globalThis: { __claudexInlineBilling: true },
    useState: (init: any) => {
      if (desktopState === undefined)
        desktopState = typeof init === "function" ? init() : init;
      return [
        desktopState,
        (next: any) =>
          (desktopState = typeof next === "function" ? next(desktopState) : next),
      ];
    },
    useEffect: (fn: () => () => void) => {
      desktopEffect = fn;
    },
    fetch: async (url: string, options: { signal: AbortSignal }) => {
      fetchedUrl = url;
      options.signal.addEventListener("abort", () => {
        aborted = true;
      });
      return Response.json({ balance: 0 });
    },
  });
  assert.match(JSON.stringify(DesktopBalance()), /OriginalSkeleton/);
  const cleanupDesktop = desktopEffect!();
  await new Promise((r) => setImmediate(r));
  assert.equal(fetchedUrl, "/api/__claudex/billing-panel/balance");
  assert.equal(desktopState.value, 0);
  assert.match(JSON.stringify(DesktopBalance()), /\$0\.00/);
  cleanupDesktop();
  assert.equal(aborted, true);

  let unavailableState: any;
  const { ContextPopoverBalance: UnsupportedBalance } = panel({
    globalThis: {},
    useState: (init: any) => {
      if (unavailableState === undefined)
        unavailableState = typeof init === "function" ? init() : init;
      return [unavailableState, () => {}];
    },
  });
  assert.equal(UnsupportedBalance({ standalone: true, ruled: true }), null);

  // Shared owner-scoped warm cache renders immediately without Skeleton flash.
  let warmState: any;
  let warmEffect: (() => () => void) | undefined;
  const sharedGlobal: any = {
    __claudexReadBalance: async () => 55.25,
    __claudexBalanceCache: { owner: "owner-1", value: 42.5 },
  };
  const { ContextPopoverBalance: WarmBalance } = panel({
    globalThis: sharedGlobal,
    useState: (init: any) => {
      if (warmState === undefined)
        warmState = typeof init === "function" ? init() : init;
      return [
        warmState,
        (next: any) =>
          (warmState = typeof next === "function" ? next(warmState) : next),
      ];
    },
    useEffect: (fn: () => () => void) => {
      warmEffect = fn;
    },
  });
  const firstFrame = WarmBalance();
  assert.doesNotMatch(JSON.stringify(firstFrame), /OriginalSkeleton/);
  assert.match(JSON.stringify(firstFrame), /\$42\.50/);
  const cleanupWarm = warmEffect!();
  await new Promise((r) => setImmediate(r));
  assert.equal(warmState.value, 55.25);
  assert.equal(sharedGlobal.__claudexBalanceCache.value, 55.25);
  cleanupWarm();

  // Cleared/switched owner cache never flashes the previous owner's balance.
  let resetState: any;
  const { ContextPopoverBalance: ResetBalance } = panel({
    globalThis: {
      __claudexReadBalance: async () => 9.99,
      __claudexBalanceCache: { owner: "owner-2", value: null },
    },
    useState: (init: any) => {
      if (resetState === undefined)
        resetState = typeof init === "function" ? init() : init;
      return [resetState, () => {}];
    },
  });
  assert.match(JSON.stringify(ResetBalance()), /OriginalSkeleton/);
});

test("account menu balance item renders Skeleton while loading, caches per owner, and opens billing settings", async () => {
  // @ts-expect-error Build-time pinned JavaScript helper intentionally has no declaration file.
  const { hostApiRules } = await import("../scripts/official-ui-host-api.mjs");
  const rule = hostApiRules.find((r: any) => r.name === "account-menu-balance-item");
  assert.ok(rule);
  const body = rule.after.replace(/\nfunction sG\(e\)\{$/, "");
  let state: any;
  let effect: (() => () => void) | undefined;
  let openedModal: unknown[] = [];
  let owner = "owner";
  const makeRunner = (overrides: Record<string, unknown> = {}) => {
    const scope: Record<string, unknown> = {
      Mn: () => ({ account: { uuid: owner } }),
      Z: () => ({ locale: "zh-CN" }),
      xl: () => true,
      eb: (tab: string) => ({ "data-settings-tab": tab }),
      jy: (...args: unknown[]) => (openedModal = args),
      __claudexUseState: (init: any) => {
        if (state === undefined) state = typeof init === "function" ? init() : init;
        return [state, (next: any) => (state = typeof next === "function" ? next(state) : next)];
      },
      __claudexUseEffect: (fn: () => () => void) => (effect = fn),
      __claudexJsx: (tag: unknown, props: unknown) => ({ tag, props }),
      __claudexMenu: { Item: "MenuItem" },
      __claudexSkeleton: "OriginalSkeleton",
      globalThis: { __claudexReadBalance: async () => 18.75 },
      ...overrides,
    };
    return new Function(...Object.keys(scope), body + "\nreturn __claudexBalanceMenuItem;")(
      ...Object.values(scope),
    );
  };
  const render = makeRunner();
  const loading: any = render();
  assert.equal(loading.tag, "MenuItem");
  assert.equal(loading.props["data-testid"], "user-menu-balance");
  assert.equal(loading.props.children, "余额");
  assert.equal(loading.props.trailing.tag, "OriginalSkeleton");
  const cleanup = effect!();
  await new Promise((r) => setImmediate(r));
  assert.equal(state.status, "ready");
  assert.equal(state.value, 18.75);
  const item: any = render();
  assert.equal(item.tag, "MenuItem");
  assert.equal(item.props.icon, "CreditCard");
  assert.equal(item.props.children, "余额");
  assert.equal(item.props.trailing.props.children, "$18.75");
  assert.equal(item.props["data-settings-tab"], "billing");
  item.props.onClick("evt");
  assert.deepEqual(openedModal, ["user_menu_billing", "billing", "evt"]);
  cleanup();

  // Re-opening for same owner reads warm cache immediately without skeleton flash.
  state = undefined;
  const reopened: any = render();
  assert.equal(reopened.props.trailing.props.children, "$18.75");

  // Switching account never flashes previous owner's cached balance.
  owner = "second-owner";
  state = undefined;
  const switched: any = render();
  assert.equal(switched.props.trailing.tag, "OriginalSkeleton");

  owner = "owner";
  state = { owner: "owner", status: "ready", value: 18.75 };
  const routeItem: any = makeRunner({ xl: () => false })();
  assert.equal(routeItem.props.href, "/settings/billing");
});

test("billing reserves no visible frame until content supplies its height", () => {
  let height = 0;
  let resize: (event: { origin: string; source: object; data: object }) => void;
  const contents = {};
  const { HostBillingPanel } = panel({
    globalThis: { __claudexInlineBilling: true },
    location: { origin: "http://localhost:5678" },
    window: {
      addEventListener: (_type: string, handler: typeof resize) => { resize = handler; },
      removeEventListener: () => {},
    },
    useRef: () => ({ current: { contentWindow: contents } }),
    useState: () => [height, (value: number) => { height = value; }],
    useEffect: (effect: () => void) => effect(),
  });
  const frame = () => HostBillingPanel({ account, organization }).props.children[1];
  assert.equal(frame().props.style.visibility, "hidden");
  assert.equal(frame().props.style.height, 0);
  resize!({
    origin: "http://localhost:5678",
    source: contents,
    data: { type: "claudex-billing-size", height: 340 },
  });
  assert.equal(frame().props.style.visibility, "visible");
  assert.equal(frame().props.style.height, 340);
});

test("owner mismatch cannot flash earlier account balances", () => {
  let index = 0;
  const { HostUsagePanel } = panel({
    useState: () =>
      index++ === 0
        ? [0, () => {}]
        : [
            { owner: "previous", org: "org", data: { balance: 987654 } },
            () => {},
          ],
  });
  const output = JSON.stringify(HostUsagePanel({ account, organization }));
  assert.match(output, /Loading account usage/);
  assert.doesNotMatch(output, /987654/);
});
test("late read after account cleanup cannot set account data", async () => {
  let effect: any,
    resolve: any,
    updates: any[] = [];
  const waiting = new Promise((r) => (resolve = r));
  const { HostUsagePanel } = panel({
    useEffect: (fn: any) => (effect = fn),
    useState: () => [0, (v: any) => updates.push(v)],
    fetch: () => waiting,
  });
  HostUsagePanel({ account, organization });
  const cleanup = effect();
  cleanup();
  resolve(
    new Response(
      JSON.stringify({
        version: 1,
        account_uuid: "owner",
        organization_uuid: "org",
        currency: "USD",
        observed_at: new Date().toISOString(),
        billing: { state: "unavailable" },
        plan_usage: { state: "unavailable" },
        spend_limit: { state: "unavailable" },
      }),
    ),
  );
  await new Promise((r) => setImmediate(r));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].loading, true);
});
test("current source errors are visible and no spend editor is shown", () => {
  let index = 0;
  const { HostUsagePanel } = panel({
    useState: () =>
      index++ === 0
        ? [0, () => {}]
        : [{ owner: "owner", org: "org", error: true }, () => {}],
  });
  const output = JSON.stringify(HostUsagePanel({ account, organization }));
  assert.match(output, /could not be loaded/);
  assert.match(output, /Refresh/);
  assert.doesNotMatch(output, /Manage|Set spend limit/);
});

test("bounded UTF8 reader cancels oversized response and malformed available data rejects before render", async () => {
  const { readUsageSummary, validateUsageSummary } = panel();
  let cancelled = false;
  await assert.rejects(
    () =>
      readUsageSummary(
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array(601 * 1024));
            },
            cancel() {
              cancelled = true;
            },
          }),
        ),
      ),
    /Oversized/,
  );
  assert.equal(cancelled, true);
  const data = {
    version: 1,
    account_uuid: "owner",
    organization_uuid: "org",
    currency: "USD",
    observed_at: new Date().toISOString(),
    billing: { state: "unavailable" },
    plan_usage: {
      state: "available",
      data: { plan: "actual", expiresAt: null, updatedAt: 0, windows: null },
    },
    spend_limit: { state: "unavailable" },
  };
  assert.throws(
    () => validateUsageSummary(data, "owner", "org"),
    /Invalid usage/,
  );
});

test('pane wrappers keep unmarked vendor component and route only marked host to readonly view', async () => {
  // @ts-expect-error Build-time pinned JavaScript helper intentionally has no declaration file.
  const {hostUsageRules}=await import('../scripts/official-ui-host-usage.mjs');
  const usage=hostUsageRules.find((r:any)=>r.name==='host-readonly-usage-pane')!.after;
  const billing=hostUsageRules.find((r:any)=>r.name==='host-readonly-billing-pane')!.after.split('\nvar Z_')[0];
  const {hasHostUsage}=panel();
  for(const marked of [false,true]){
    const state={account:marked?account:{uuid:'owner'},activeOrganization:organization};
    const jsx=(tag:any,props:any)=>({tag,props});
    const readUsage=new Function('N','c','jr','fa','da','__claudexHasUsage','__claudexUsagePanel',usage+'\nreturn pa();');
    assert.equal(readUsage(()=>state,jsx,'original-usage',{Component:'Pace'},'Plan',hasHostUsage,'host-readonly').tag,marked?'host-readonly':'original-usage');
    const props={retained:'yes'};
    const readBilling=new Function('Ie','f','nv','Tt','__claudexHasUsage','__claudexBillingPanel','props',billing+'\nreturn __claudexBillingPane(props);');
    const row = () => null;
    const result=readBilling(()=>state,jsx,'original-billing',row,hasHostUsage,'host-readonly',props);
    assert.equal(result.tag,marked?'host-readonly':'original-billing');
    if(marked)assert.equal(result.props.BillingRow,row);
    if(!marked)assert.equal(result.props,props);
  }
});

test('a stalled source times out into a retryable error and aborts the read',()=>{
 let effect:any,timer:any,signal:any;const updates:any[]=[];
 const {HostUsagePanel}=panel({useEffect:(fn:any)=>effect=fn,useState:()=>[0,(v:any)=>updates.push(v)],setTimeout:(fn:any,ms:number)=>{assert.equal(ms,30000);timer=fn;return 1;},clearTimeout:()=>{},fetch:(_url:any,options:any)=>{signal=options.signal;return new Promise(()=>{});}});
 HostUsagePanel({account,organization});const cleanup=effect();timer();assert.equal(signal.aborted,true);assert.equal(updates.at(-1).error,true);cleanup();
});

test('partial unavailable/error sources never display a fabricated zero or unlimited balance',()=>{
 let i=0;
 const data={observed_at:new Date().toISOString(),billing:{state:'unavailable'},plan_usage:{state:'error'},spend_limit:{state:'unavailable'}};
 const {HostUsagePanel}=panel({useState:()=>i++===0?[0,()=>{}]:[{owner:'owner',org:'org',data},()=>{}]});
 const text=JSON.stringify(HostUsagePanel({account,organization}));
 assert.match(text,/Usage is unavailable/);assert.match(text,/could not be loaded/);assert.doesNotMatch(text,/\$0|Unlimited \(reported/);
});

test('all six authoritative windows and negative balance remain visible, without tier inference',()=>{
 let i=0;const kinds=['session','all_models','models','daily','monthly','key'];
 const data={observed_at:new Date().toISOString(),billing:{state:'available',data:{plan:null,planExpiresAt:null,balanceUsd:-3.25}},plan_usage:{state:'available',data:{plan:'Actual service name',expiresAt:null,updatedAt:0,windows:kinds.map((kind,n)=>({id:String(n),kind,label:'Window '+kind,usedUsd:n,limitUsd:10,percent:n*10,resetsAt:null,windowSeconds:null,models:null,active:true,exceeded:false}))}},spend_limit:{state:'available',data:{limitUsd:0,usedUsd:0,resetsAt:'2026-12-01T00:00:00Z'}}};
 const {HostUsagePanel}=panel({useState:()=>i++===0?[0,()=>{}]:[{owner:'owner',org:'org',data},()=>{}]});const text=JSON.stringify(HostUsagePanel({account,organization}));
 for(const kind of kinds)assert.ok(text.includes('Window '+kind));assert.match(text,/-\$3\.25/);assert.doesNotMatch(text,/No plan reported/);assert.doesNotMatch(text,/Unlimited \(reported/);assert.doesNotMatch(text,/Usage snapshot read at/);
});

test('repeat refresh aborts old read; only latest read can publish data',async()=>{
 let effect:any,i=0,revision=0;const updates:any[]=[], pending:any[]=[], ref={current:0};
 const {HostUsagePanel}=panel({useState:()=>i++%2===0?[revision,()=>{}]:[null,(state:any)=>updates.push(state)],useRef:()=>ref,useEffect:(fn:any)=>effect=fn,fetch:(_url:any,options:any)=>new Promise(resolve=>pending.push({resolve,signal:options.signal}))});
 HostUsagePanel({account,organization});const oldCleanup=effect();oldCleanup();revision++;
 HostUsagePanel({account,organization});const newCleanup=effect();
 const summary=(value:number)=>new Response(JSON.stringify({version:1,account_uuid:'owner',organization_uuid:'org',currency:'USD',observed_at:new Date().toISOString(),billing:{state:'available',data:{balanceUsd:value,plan:null,planExpiresAt:null}},plan_usage:{state:'unavailable'},spend_limit:{state:'unavailable'}}));
 pending[0].resolve(summary(111));pending[1].resolve(summary(222));await new Promise(r=>setImmediate(r));
 assert.equal(pending[0].signal.aborted,true);const published=updates.filter(x=>x.data);assert.equal(published.length,1);assert.equal(published[0].data.billing.data.balanceUsd,222);newCleanup();
});

test('A to B to A activation cleanup never revives the first A read',async()=>{
 let effect:any,i=0;const updates:any[]=[],pending:any[]=[],ref={current:0};
 const {HostUsagePanel}=panel({useState:()=>i++%2===0?[0,()=>{}]:[null,(state:any)=>updates.push(state)],useRef:()=>ref,useEffect:(fn:any)=>effect=fn,fetch:(_url:any,options:any)=>new Promise(resolve=>pending.push({resolve,signal:options.signal}))});
 const b={...account,uuid:'second',claudex_host_authentication:{...account.claudex_host_authentication,account_uuid:'second'},claudex_usage_summary:{...account.claudex_usage_summary,account_uuid:'second'}};
 HostUsagePanel({account,organization});effect()();
 HostUsagePanel({account:b,organization});effect()();
 HostUsagePanel({account,organization});const cleanup=effect();
 for(const [index,owner] of ['owner','second','owner'].entries())pending[index].resolve(new Response(JSON.stringify({version:1,account_uuid:owner,organization_uuid:'org',currency:'USD',observed_at:new Date().toISOString(),billing:{state:'available',data:{balanceUsd:index+1,plan:null,planExpiresAt:null}},plan_usage:{state:'unavailable'},spend_limit:{state:'unavailable'}})));
 await new Promise(r=>setImmediate(r));const published=updates.filter(x=>x.data);assert.equal(published.length,1);assert.equal(published[0].owner,'owner');assert.equal(published[0].data.billing.data.balanceUsd,3);assert.equal(pending[0].signal.aborted,true);assert.equal(pending[1].signal.aborted,true);cleanup();
});

test('refresh requests exact fresh=1; initial load remains ordinary readonly GET',()=>{
 let i=0,effect:any;const urls:string[]=[];
 for(const revision of [0,1,2]){
   i=0;const {HostUsagePanel}=panel({useState:()=>i++===0?[revision,()=>{}]:[null,()=>{}],useEffect:(fn:any)=>effect=fn,fetch:(url:string)=>{urls.push(url);return new Promise(()=>{});}});
   HostUsagePanel({account,organization});effect()();
 }
 assert.deepEqual(urls,['/api/organizations/org/claudex_usage_summary','/api/organizations/org/claudex_usage_summary?fresh=1','/api/organizations/org/claudex_usage_summary?fresh=1']);
});

interface Element {
  tag: string;
  props: {
    children?: unknown;
    [property: string]: unknown;
  };
}

function isElement(value: unknown): value is Element {
  return (
    value !== null &&
    typeof value === "object" &&
    "tag" in value &&
    typeof value.tag === "string" &&
    "props" in value &&
    value.props !== null &&
    typeof value.props === "object"
  );
}

function element(
  root: Element,
  tag: string,
  name?: string,
): Element | undefined {
  if (root.tag === tag && (name === undefined || root.props.children === name))
    return root;
  const children = root.props.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    if (isElement(child)) {
      const match = element(child, tag, name);
      if (match) return match;
    }
  }
}

function spendEditor({
  initial,
  canWrite = true,
  send = () => new Response(null, { status: 503 }),
}: {
  initial: number | null;
  canWrite?: boolean;
  send?: (body: { monthly_credit_limit: number | null }) => Response;
}) {
  let draft: unknown = null;
  let reads = 0;
  let hook = 0;
  let edit = (_cents: number) => {};
  const requests: {
    url: string;
    options: RequestInit;
    body: { monthly_credit_limit: number | null };
  }[] = [];
  const { HostUsagePanel } = panel({
    useState: () => {
      switch (hook++) {
        case 0:
          return [0, () => reads++];
        case 1:
          return [
            {
              owner: "owner",
              org: "org",
              data: {
                billing: { state: "unavailable" },
                plan_usage: { state: "unavailable" },
                spend_limit: {
                  state: "available",
                  data: {
                    limitUsd: initial,
                    usedUsd: 0.0000128,
                    resetsAt: "2026-12-01",
                  },
                },
                spend_limit_write: canWrite ? true : undefined,
                spend_limit_activation_lease: "account-activation",
              },
            },
            () => {},
          ];
        default:
          return [
            draft,
            (next: unknown) => {
              draft = typeof next === "function" ? next(draft) : next;
            },
          ];
      }
    },
    useRef: () => ({ current: null }),
    useSpendAmount: ({
      valueMinor,
      onChangeMinor,
    }: {
      valueMinor: number | null;
      onChangeMinor: (cents: number) => void;
    }) => {
      edit = onChangeMinor;
      return {
        error: null,
        inputProps: { value: valueMinor },
        reset: () => {},
      };
    },
    fetch: async (url: string, options: RequestInit) => {
      if (typeof options.body !== "string") assert.fail("Missing JSON body");
      const body = JSON.parse(options.body);
      requests.push({ url, options, body });
      return send(body);
    },
  });
  const render = (view = "Billing"): Element => {
    hook = 0;
    const output: { props: { children: (Element | false)[] } } = HostUsagePanel({
      account,
      organization,
      view,
    });
    for (const node of output.props.children) {
      const child = node && node.props.children;
      if (
        child !== null &&
        typeof child === "object" &&
        "tag" in child &&
        typeof child.tag === "function" &&
        "props" in child
      )
        return child.tag(child.props);
    }
    assert.fail("Missing spend row");
  };
  const setOpen = (open: boolean) => {
    const { onOpenChange } = render().props;
    if (typeof onOpenChange !== "function")
      assert.fail("Missing dialog action");
    onOpenChange(open);
  };
  const click = async (name: string) => {
    const action = element(render(), "OriginalButton", name);
    assert.ok(action);
    assert.equal(action.props.disabled, false);
    const { onClick } = action.props;
    if (typeof onClick !== "function") assert.fail("Missing button action");
    await onClick();
  };
  return {
    render,
    setOpen,
    click,
    requests,
    edit: (cents: number) => edit(cents),
    reads: () => reads,
  };
}

test("monthly limit shows exact cents or no limit and only offers Manage when writable", () => {
  const readonly = spendEditor({ initial: null, canWrite: false });
  const usage = readonly.render("Usage");
  assert.match(JSON.stringify(usage), /\$0\.0000128 this month · No spend limit/);
  assert.equal(element(usage, "DialogTrigger", "Manage"), undefined);

  const writable = spendEditor({ initial: 20.5 });
  for (const view of ["Billing", "Usage"]) {
    const summary = writable.render(view);
    assert.match(JSON.stringify(summary), /\$0\.0000128 of \$20\.50 this month/);
    assert.ok(element(summary, "DialogTrigger", "Manage"));
  }
});

test("closing the spend editor writes nothing and discards its draft", () => {
  const editor = spendEditor({ initial: 20.5 });
  editor.setOpen(true);
  assert.equal(element(editor.render(), "input")?.props.value, 2050);
  editor.edit(9999);
  editor.setOpen(false);
  assert.equal(editor.render().props.open, false);
  assert.deepEqual(editor.requests, []);
  editor.setOpen(true);
  assert.equal(element(editor.render(), "input")?.props.value, 2050);
});

test("failed and mismatched saves preserve the draft, while exact zero and unlimited refresh", async () => {
  let attempt = 0;
  const editor = spendEditor({
    initial: 20.5,
    send: (body) => {
      attempt++;
      if (attempt === 1) return new Response(null, { status: 503 });
      return Response.json({
        organization_uuid: attempt === 2 ? "different-org" : "org",
        currency: "USD",
        monthly_credit_limit: body.monthly_credit_limit,
      });
    },
  });
  editor.setOpen(true);
  editor.edit(0);
  for (let n = 0; n < 2; n++) {
    await editor.click("Set spend limit");
    const dialog = editor.render();
    assert.equal(dialog.props.open, true);
    assert.equal(element(dialog, "input")?.props.value, 0);
    assert.match(
      JSON.stringify(dialog),
      /There was an error submitting your request/,
    );
    assert.equal(editor.reads(), 0);
  }
  await editor.click("Set spend limit");
  assert.equal(editor.render().props.open, false);
  assert.equal(editor.reads(), 1);
  editor.setOpen(true);
  await editor.click("Set to unlimited");
  assert.equal(editor.render().props.open, false);
  assert.equal(editor.reads(), 2);
  assert.deepEqual(
    editor.requests.map(({ url, options, body }) => ({
      url,
      method: options.method,
      activation: new Headers(options.headers).get(
        "x-claudex-spend-limit-activation",
      ),
      body,
    })),
    [0, 0, 0, null].map((value) => ({
      url: "/api/organizations/org/overage_spend_limit",
      method: "PUT",
      activation: "account-activation",
      body: { monthly_credit_limit: value, currency: "USD", period: "monthly" },
    })),
  );
});

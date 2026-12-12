import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { CookieJar, JSDOM } from "jsdom";
import { act, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { jsx } from "react/jsx-runtime";
import { deriveOfficialUiHostCodeElicitationModule } from "../../scripts/official-ui-host-code-elicitation.mjs";
import { deriveOfficialUiHostCodeTakebackModule } from "../../scripts/official-ui-host-code-takeback.mjs";
import {
  deriveOfficialWebAccountModule,
  officialWebAccountRules,
  officialWebAccountTargets,
} from "../../scripts/official-web-account-context.mjs";

const official18Root =
  process.env.CLAUDEX_OFFICIAL_18_ROOT ??
  "work/official-18.35363.2";
const source = path.resolve(official18Root, "ion-dist");

const {
  common,
  hint,
  rawCookies,
  eager,
  codeChrome,
  layout,
  chatActionsMenu,
  moveDialog,
  codeComposer,
  codeControls,
  codeInputReceipt,
  codeQueueBar,
  codeQueueStore,
  codeStopHook,
  codeElicitationSchema,
  codeTerminal,
  imageTiles,
  coworkActions,
  coworkHistory,
  coworkPermissionsA,
  coworkPermissionCards,
  sseParser,
  coworkProjectPatch,
  coworkProjectHook,
  remoteDevices,
  compactInstructions,
  skillLibrary,
  skillMutations,
  skillList,
  sidebarRecents,
  chorusChatEngine,
} = officialWebAccountTargets;

const orgKey = "lastActiveOrg";
const alice = { orgUuid: "11111111-1111-4111-8111-111111111111", accountUuid: "alice" };
const bob = { orgUuid: "22222222-2222-4222-8222-222222222222", accountUuid: "bob" };
const original = (file) => fs.readFileSync(path.join(source, file));
const derive = (file) => deriveOfficialWebAccountModule(file, original(file)).toString("utf8");

function section(text, from, to) {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, `Missing section from=${from.slice(0, 60)} to=${to.slice(0, 60)}`);
  return text.slice(start, end);
}

function accountImports(module, account) {
  const source = original(hint).toString("utf8");
  const useAccount = vm.runInNewContext(section(source, "var J=()=>{let e=w(zD);", ",eO=") + "; J", {
    zD: {}, w: () => account,
  });
  const exported = source.slice(source.lastIndexOf("export{")).match(/[{,]J as (\w+)[,}]/)[1];
  const imports = module.match(/import\{([^}]+)\}from"\.\/shared-0-Bs78JH-j\.js"/)[1];
  return Object.fromEntries(imports.split(",")
    .map((entry) => entry.split(" as "))
    .filter(([name]) => name === exported)
    .map(([, local]) => [local, useAccount]));
}

test("all 18.35363.2 pinned Web account derivations apply uniquely, fail closed, and pass node --check", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "official-web-acct-18-"));
  try {
    const keys = Object.keys(officialWebAccountRules);
    assert.ok(keys.length >= 40);
    for (const file of keys) {
      const bytes = original(file);
      const derived = deriveOfficialWebAccountModule(file, bytes);
      assert.ok(Buffer.isBuffer(derived));
      assert.notDeepEqual(derived, bytes);
      assert.throws(
        () => deriveOfficialWebAccountModule(file, Buffer.from("changed anchor")),
        /anchor mismatch/,
      );
      const outPath = path.join(tmp, path.basename(file).replace(/\.js$/, ".mjs"));
      fs.writeFileSync(outPath, derived);
      execFileSync(process.execPath, ["--check", outPath], { stdio: "pipe" });
    }
    assert.equal(deriveOfficialWebAccountModule("assets/other.js", Buffer.from("untouched")), undefined);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("the authenticated Web session scopes the original persisted bootstrap cache", () => {
  const window = { __claudexOfficialAccountContext: { ...alice, sessionMarker: "claudex:41:17" } };
  const resolve = vm.runInNewContext(
    section(derive(common), "function _x(", "function vx(") + "; _x",
    {
      window,
      xx: () => ({ lc: "lc", v3lc: "v3lc" }),
      vx: (v) => v !== undefined && v !== "",
      yx: (value) => ({ value, source: "cookie" }),
    },
  );
  const cookies = { get: () => "cookie-value" };
  assert.equal(resolve(cookies).value, "claudex:41:17");
  window.__claudexOfficialAccountContext = { ...bob, sessionMarker: "claudex:42:19" };
  assert.equal(resolve(cookies).value, "claudex:42:19");
  window.__claudexOfficialAccountContext = undefined;
  assert.equal(resolve(cookies).value, "cookie-value");
});

test("the original hosted Code form accepts the app-owned Workflow approval", () => {
  const controls = derive(codeControls);
  const schemaMod = derive(codeElicitationSchema);
  const wmValidator = vm.runInNewContext(
    [
      section(controls, "function __claudexHostedCodeCursor(", "function __claudexCodeResumeHeaders("),
      section(schemaMod, "function K(e,hostedWorkflow){", "function q("),
      "const wm = K;",
      section(controls, "function Zj(", "async function Qj("),
      "Zj",
    ].join("\n"),
    {
      window: { __claudexOfficialAccountContext: alice },
      d: String,
      _: String,
      u: (name) => /claude/i.test(name),
      v: (schema) => schema != null,
      r: (schema) => typeof schema === "object",
      W: () => true,
      G: () => true,
      M: () => true,
      Qj: (_session, _reqId, serverName) => serverName,
    },
  );
  const session = "session_" + "a".repeat(32);
  const request = {
    serverName: "claudex_workflow",
    mode: "form",
    requestedSchema: { type: "object", properties: { decision: { type: "string" } } },
  };
  const event = { requestId: "synthetic-approval" };
  const surface = { drawsForms: () => true };
  assert.equal(wmValidator(session, request, event, surface), "claudex_workflow");
  assert.notEqual(wmValidator("local_other", request, event, surface), "claudex_workflow");
  assert.notEqual(wmValidator(session, { ...request, serverName: "claude_external" }, event, surface), "claude_external");
});

test("the original Settings table reads persistent devices with forRemoval enabled", () => {
  const derived = derive(remoteDevices);
  assert.ok(derived.includes("{enabled:!0,forRemoval:!0}"));
  assert.ok(derived.includes("{enabled:f,forRemoval:!0}"));
});

function openCoworkStream(id, onEvent, onCursor) {
  const actions = derive(coworkActions);
  const xe = vm.runInNewContext([
    section(actions, "function Mq(", "function Fq("),
    section(actions, "function Jq(", "var Yq="),
    section(actions, "function Qq(", "function sJ("),
    "rJ",
  ].join("\n"), {
    q: (value) => value != null && typeof value === "object",
    xn: String, ni: String, yo: String, es: [],
    Vq() {}, Lq() {}, Tx() {}, UU() {}, Xq() {}, EW() {}, qq() {}, Kq() {}, dd() {},
    Uq() {}, No() {}, Wq() {},
  });
  let receive;
  const subscribe = vm.runInNewContext([
    section(actions, "export function __claudexRunnerCowork(", "function hw(").replace("export ", ""),
    section(derive(sseParser), "function It()", "var Rt="),
    "Lt",
  ].join("\n"), {
    window: { __claudexOfficialAccountContext: alice },
    G: (_fetch, _org, _session, fn) => { receive = fn; },
    J() {}, Se() {}, U() {}, ke() {}, W() {}, xe,
  });
  subscribe({ orgUuid: alice.orgUuid }, id, onEvent, { onCursor });
  return receive;
}

const toolControl = {
  type: "control_request", request_id: "tool",
  request: { subtype: "can_use_tool", tool_use_id: "use", tool_name: "Bash", input: { command: "pwd" } },
};
const urlControl = {
  type: "control_request", request_id: "url",
  request: {
    subtype: "elicitation", mode: "url", url: "https://example.com/connect",
    mcp_server_name: "fixture", elicitation_id: "connect", message: "Connect",
  },
};
const snapshot = (...controls) => ({
  source: "worker", payload: { type: "claudex_cowork_approvals", controls },
});

test("live Cowork approvals survive a reconnect without advancing the transcript", () => {
  const id = `cse_${"a".repeat(32)}`;
  const completed = [
    { kind: "message", seq: 1, payload: { type: "assistant" } },
    { kind: "message", seq: 2, payload: { type: "result" } },
  ];
  const native = { kind: "permission_request", seq: 3, request: { requestId: "native" } };
  const seenSeqs = new Set([1, 2, 3]);
  let state = {
    logs: {
      [id]: {
        headSeq: 3, seenSeqs, events: [...completed, native],
        inFlightRespondToolUseIds: new Set(["use", "native"]),
        inFlightRespondRequestIdByToolUseId: new Map([["use", "tool"], ["native", "native"]]),
      },
    },
  };
  const actions = derive(coworkActions);
  const permissions = derive(coworkPermissionsA);
  const { ingest, j } = vm.runInNewContext([
    section(actions, "export function __claudexRunnerCowork(", "function hw(").replace("export ", ""),
    section(permissions, "function k(e){", "function M("),
    "({j," + section(actions, "ingest(n,r,i){", ",setSession(e,t){") + "})",
  ].join("\n"), {
    window: { __claudexOfficialAccountContext: alice },
    d: new Set(), D() {}, E() {}, _() {}, O() {}, s() {}, u() {},
    Ew: (session) => state.logs[session],
    e: (update) => { state = update(state); },
  });
  const pending = () => Array.from(j(state.logs[id].events, {}), ({ requestId }) => requestId);
  const cursors = [];
  const open = () => openCoworkStream(id, (event) => {
    if (event.kind !== "message") ingest(id, [event], { live: true });
  }, (cursor) => cursors.push(cursor));
  const receive = open();
  receive(snapshot(toolControl, urlControl));
  assert.deepEqual(pending(), ["native", "tool", "url"]);
  const reconnect = open();
  reconnect(snapshot(toolControl, urlControl));
  assert.deepEqual(pending(), ["native", "tool", "url"]);
  reconnect(snapshot());
  assert.deepEqual(pending(), ["native"]);
  assert.deepEqual(Array.from(state.logs[id].events), [...completed, native]);
  assert.equal(state.logs[id].headSeq, 3);
  assert.equal(state.logs[id].seenSeqs, seenSeqs);
  assert.deepEqual([...state.logs[id].inFlightRespondToolUseIds], ["native"]);
  reconnect({ source: "worker", sequence_num: 4, payload: { type: "assistant" } });
  assert.deepEqual(cursors, [4]);
});

test("the Cowork URL card responds through the projected live Runner request", async () => {
  const id = `session_${"a".repeat(32)}`;
  let approval;
  const receive = openCoworkStream(id, (event) => { approval = event.requests[0].request; });
  receive(snapshot(urlControl));
  const answers = [];
  const project = vm.runInNewContext([
    section(derive(coworkPermissionsA), "function I(e,t){let n=g(t);", "function L("),
    "const Y_=I;",
    "(" + section(original("assets/v1/cb1e253a0-TeMXr2JL.js").toString("utf8"),
      "e=>{let t=Y_(n,e),r=iv(e,{events:z,session:B});", ");e=Ye.map(t)") + ")",
  ].join("\n"), {
    g: () => null, v() {}, b: "", iv() {}, z: [], B: {}, n: id, it: undefined, tt: undefined,
    ot: (raw, toolUseId, decision, input) => answers.push({ raw, toolUseId, decision, input }),
  });
  const request = project(approval);
  const host = deriveOfficialUiHostCodeElicitationModule(coworkPermissionCards, original(coworkPermissionCards).toString("utf8"));
  const cards = deriveOfficialWebAccountModule(coworkPermissionCards, host).toString("utf8");
  const render = vm.runInNewContext([
    section(cards, "const claudexElicitationForm=", "\n"),
    section(cards, "function t(e,t,n){let a=i||t!==$i", "let p=e.hubLateRun===") + "}",
    "t",
  ].join("\n"), {
    URL, __claudexLazy: lazy, __claudexSuspense: Suspense, d: jsx,
    i: true, R: false, Fm: "native-connection", Zr() {},
  });
  assert.equal(render({ ...request, _rawRemoteRequest: {} }).type, "native-connection");
  assert.equal(render({ ...request, connectAsk: { url: "javascript:alert(1)" } }).type, "native-connection");
  const card = render(request);
  assert.equal(card.type, Suspense);
  const props = card.props.children.props;
  assert.equal(props.ask.href, urlControl.request.url);
  assert.equal(props.ask.host, "example.com");
  assert.equal(props.serverName, "fixture");
  const settled = [];
  await props.decide("deny", undefined, { onAnswered: (value) => settled.push(value) });
  assert.deepEqual(answers, [{ raw: approval, toolUseId: "url", decision: "deny", input: request.input }]);
  assert.deepEqual(settled, [true]);
});

test("the original list menu offers Remove for an explicitly removable Web skill", () => {
  const derived = derive(skillList);
  const snippet = section(derived, "let e=Cn(t),r=e===null&&", "u=e===null?");
  const check = (window, t, removeAvailable) =>
    vm.runInNewContext(`(() => { ${snippet} return r; })()`, {
      window,
      t,
      n: { removeAvailable },
      Cn: () => null,
    });
  assert.equal(check({ __claudexOfficialAccountContext: alice }, { canRemove: true }, false), true);
  assert.equal(check({ __claudexOfficialAccountContext: alice }, { canRemove: false }, true), false);
  assert.equal(check({ __claudexOfficialAccountContext: alice }, { canRemove: "true" }, true), false);
  assert.equal(check({}, { canRemove: false }, true), true);
  assert.equal(check({}, { canRemove: true }, false), false);
});

test("the original mutation and library parsers retain Web skill actions after a write", () => {
  const mut = derive(skillMutations);
  const lib = derive(skillLibrary);
  const nYCode = section(mut, "function nY(e){", "function rY(");
  const nY = vm.runInNewContext(`${nYCode}; nY`, {
    to: () => false,
    Ko: () => null,
    jo: () => null,
  });
  const installed = {
    claudex_read_only: true,
    claudex_can_rename_duplicate: true,
    claudex_can_edit_contents: true,
    can_edit: false,
    can_remove: true,
    can_toggle: false,
  };
  const skill = {
    id: "new-id",
    name: "new-name",
    display_name: "New Name",
    source: "user",
    creator_type: "user",
    partition_by: "account",
    enabled: false,
    viewer: { installed },
  };
  const parsed = nY(skill);
  assert.equal(parsed.skillId, "new-id");
  assert.equal(parsed.displayName, "New Name");
  assert.equal(parsed.source, "custom");
  assert.equal(parsed.claudexReadOnly, true);
  assert.equal(parsed.claudexCanEditContents, true);
  assert.equal(parsed.claudexCanRenameDuplicate, true);
  assert.equal(parsed.canEdit, false);
  assert.equal(parsed.canRemove, true);
  assert.equal(parsed.canToggle, false);
  assert.ok(lib.includes("claudexCanRenameDuplicate:e.viewer.installed?.claudex_can_rename_duplicate===!0"));
});

test("the original image tile fetches owned previews and releases their object URLs", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const src = `/api/${alice.orgUuid}/files/${id}/preview`;
  const owned = { src, fullSrc: `/api/organizations/${alice.orgUuid}/files/${id}/contents` };
  const foreign = { src: `/api/${bob.orgUuid}/files/${id}/preview` };
  const inline = { src: "data:image/png;base64,AQID" };
  const requests = [];
  const revoked = [];
  let cleanup;
  let state;
  let changed;
  const completed = new Promise((resolve) => { changed = resolve; });
  const realm = vm.createContext({
    window: { __claudexOfficialAccountContext: alice },
    images: [owned, foreign, inline],
    p: () => [state, (value) => { state = value; changed(); }],
    A: (effect) => { cleanup ??= effect(); },
    AbortController,
    fetch: async (path) => {
      requests.push(path);
      return new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/png" } });
    },
    URL: {
      createObjectURL: () => "blob:owned-image",
      revokeObjectURL: (url) => revoked.push(url),
    },
  });
  vm.runInContext(section(derive(imageTiles), "function useClaudexHistoryImages(", "function Qb("), realm);
  const render = () => vm.runInContext("useClaudexHistoryImages(images)", realm);
  assert.match(render()[0].src, /^data:image\/gif;base64,/);
  await completed;
  const rendered = render();
  assert.equal(rendered[0].src, "blob:owned-image");
  assert.equal(rendered[0].fullSrc, "blob:owned-image");
  assert.equal(rendered[1], foreign);
  assert.equal(rendered[2], inline);
  assert.deepEqual(requests, [src]);
  cleanup();
  assert.deepEqual(revoked, ["blob:owned-image"]);
});

test("the original Cowork set-project hook checks the authenticated account and maps 409 conflict", async () => {
  const id = "cse_" + "a".repeat(32);
  const hookSrc = derive(coworkProjectHook);
  const patchSrc = derive(coworkProjectPatch);
  const auth = {
    uuid: alice.accountUuid,
    claudex_web_cowork_history: { account_uuid: alice.accountUuid, organization_uuid: alice.orgUuid, project_move: true },
  };
  const requests = [];
  let status = 204;
  const realm = vm.createContext({
    window: { __claudexOfficialAccountContext: alice },
    id,
    auth,
    org: alice.orgUuid,
    e: (err) => err,
    T: class extends Error { constructor(_name, st) { super(); this.status = st; } },
    ie: () => {},
    rawFetch: async (path, options) => {
      requests.push({ path, ...options, body: JSON.parse(options.body) });
      return { ok: status === 204, status };
    },
  });
  const helpers = section(hookSrc, "export function __claudexCoworkProjectMove(", "function Hx(").replace("export ", "");
  const patchFn = section(patchSrc, "async function He(", "function Ue(");
  vm.runInContext(helpers + patchFn, realm);
  assert.equal(vm.runInContext("__claudexCoworkProjectMove(auth, org) && __claudexIsRunnerCowork(id)", realm), true);
  assert.equal(vm.runInContext("__claudexCoworkProjectMove(auth, 'other-org')", realm), false);
  assert.equal(vm.runInContext("__claudexCoworkProjectMove({ uuid: auth.uuid }, org)", realm), false);
  await vm.runInContext("He({ rawFetch, orgUuid: org }, id, 'project')", realm);
  assert.deepEqual(requests, [{
    path: `/api/organizations/${alice.orgUuid}/cowork/sessions/${id}/project`,
    method: "PATCH",
    body: { project_uuid: "project" },
  }]);
  status = 409;
  await assert.rejects(
    () => vm.runInContext("He({ rawFetch, orgUuid: org }, id, null)", realm),
    /unconfirmed/,
  );
  assert.deepEqual(requests[1].body, { project_uuid: null });
});

test("the original Code form gates admit an owned Runner session", () => {
  const id = `session_${"a".repeat(32)}`;
  const src = derive(codeControls);
  const code = section(src, "function __claudexRunnerElicitation(", "function KX(");
  const check = (overrides = {}) =>
    vm.runInNewContext(`${code}\n[WX(id), GX(id)]`, {
      id,
      window: { __claudexOfficialAccountContext: alice },
      zY: new Set([id]),
      IY: new Set(),
      pq: new Set(),
      BX: () => true,
      UX: () => false,
      Sk: () => false,
      Gj: () => false,
      ...overrides,
    });
  assert.deepEqual(Array.from(check()), [true, true]);
  assert.deepEqual(Array.from(check({ window: {} })), [false, false]);
  assert.deepEqual(Array.from(check({ pq: new Set([id]) })), [false, false]);
  assert.deepEqual(Array.from(check({ BX: () => false })), [false, false]);
  assert.deepEqual(Array.from(check({ window: {}, UX: () => true, Sk: () => true })), [true, false]);
});

test("the Code bubble retires its pending action as soon as the matching input receipt arrives", async t => {
  const dom = new JSDOM('<div id="root"></div>');
  const previousWindow = globalThis.window, previousAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.window = dom.window;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById("root"));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousAct === undefined) delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    else globalThis.IS_REACT_ACT_ENVIRONMENT = previousAct;
  });
  const session = "session_" + "a".repeat(32);
  const entry = { id: "row", sourceUuid: crypto.randomUUID(), awaitingTurn: "head", awaitingPickup: true };
  const done = new Set(), listeners = new Set();
  const host = {
    isCodeInputProcessed: (id, uuid) => done.has(id + ":" + uuid),
    subscribeCodeInputReceipts(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const source = derive(codeInputReceipt);
  const memo = original("assets/v1/shared-frame-Dx_BMxXU.js").toString();
  const receipt = vm.runInNewContext([
    section(memo, "function J0(e,t){return e[t]===J8}", "function G1(e,t,n){"),
    section(source, "function xU(", "function SU("),
    section(source, "var dKe=", "function pKe("),
    section(source, "function __claudexUseInputReceipt(", "function EU("),
    "TU",
  ].join("\n"), {
    window: { __claudexOfficialAccountContext: host },
    J9: size => useRef(Array(size).fill(Symbol.for("react.memo_cache_sentinel"))).current,
    g: useSyncExternalStore, m: useState, R: useEffect, Qt: () => () => {},
    setTimeout, clearTimeout, S: (...args) => args, _: jsx,
    Ic: () => false, ike: () => true, yke: () => true, Xk: () => false,
    zT: () => false, Zwe: () => true, gke: () => false, Zk() {}, oKe() {}, vke: () => false,
    Q: "label", pKe: "button", CU: "span", cKe: "span", lKe: "span",
  });
  const action = { send() {}, escalates: () => false };
  function Bubble() {
    const status = receipt(entry, true, session, { type: "remote", id: session }, action, undefined, true);
    return jsx("div", { children: status.sendNowButton ? "send-now" : status.receipt });
  }
  const mark = async (id, uuid) => act(() => {
    done.add(id + ":" + uuid);
    for (const fn of listeners) fn();
  });
  await act(() => root.render(jsx(Bubble, {})));
  assert.equal(dom.window.document.body.textContent, "send-now");
  await mark("session_" + "b".repeat(32), entry.sourceUuid);
  await mark(session, entry.id);
  assert.equal(dom.window.document.body.textContent, "send-now");
  await mark(session, entry.sourceUuid);
  assert.equal(dom.window.document.body.textContent, "read");
});

test("Web Code routes queue actions to the selected message and locks unresolved deliveries", async () => {
  const id = "session_" + "a".repeat(32);
  const queued = crypto.randomUUID(), held = crypto.randomUUID();
  const sending = crypto.randomUUID(), unknown = crypto.randomUUID();
  const turnTarget = { threadId: "thread", turnId: "active" };
  const pendingTurn = { sendUuid: crypto.randomUUID(), armedAt: 42 };
  let receive, state = { queuedDeferred: [], queuedSteered: [], pendingTurn };
  const window = {
    __claudexOfficialAccountContext: {
      subscribeCodeQueue: (listener) => { receive = listener; },
      codeStopTarget: (session, uuid) => session === id && uuid === pendingTurn.sendUuid ? turnTarget : undefined,
    },
  };
  const store = derive(codeQueueStore);
  const helpers = vm.runInNewContext([
    section(store, "function J(e){return K.get(e)?.getState()}", "function x_("),
    section(store, "function Y(e,t){K.has(e)", "function T_(").replaceAll("export ", ""),
    "({__claudexLockedCodeQueueIds,__claudexHasActionableCodeQueueEntry})",
  ].join("\n"), {
    window, K: new Map([[id, { getState: () => state, setState: (next) => { state = next; } }]]),
    N: (row) => row.uuid, kv: (row) => row, gl: (row) => row, bl() {},
  });
  const messages = [queued, held, sending, unknown].map((uuid, i) => ({
    type: "user", uuid, claudexQueueState: ["queued", "held", "sending", "unknown"][i],
  }));
  receive(id, messages);
  const requests = [];
  const client = derive(codeControls);
  const transport = vm.runInNewContext([
    "({", section(client, "async stop(e,t){let n=bJ()", ",sessionAnswersSendNow("), ",",
    section(client, "async cancelQueued(e,t){const hostedQueue=", ",async rename(t,n){"), "})",
  ].join("\n"), {
    ...helpers, crypto, VZ: () => false, b: undefined, bJ: () => crypto.randomUUID(), lp() {}, Bj() {},
    Qt: async (session, [event]) => {
      assert.equal(session, id);
      requests.push({ ...event.request });
      return Response.json({ cancelled: true });
    },
  });
  const stop = vm.runInNewContext(
    "(" + section(derive(codeStopHook), "async(n,r)=>{let c=t(n);if(!c)throw", ")):$[6],f=N1(") + ")",
    { window, t: () => transport, C() {}, X: { getState: () => ({ buckets: { [id]: state }, clearInterrupting() {} }) } },
  );
  const takeback = deriveOfficialUiHostCodeTakebackModule(codeQueueBar, original(codeQueueBar).toString("utf8"));
  const bar = deriveOfficialWebAccountModule(codeQueueBar, takeback).toString("utf8");
  const locks = section(bar, "const __claudexQueueDelivery=", ",Yg=N1(");
  const localLocks = vm.runInNewContext(locks + ";qg", {
    J: { type: "local", id: "local_fixture" }, Kg: new Set(["native"]), Ui: [{ id: "pending" }],
    __claudexUseQueuedSendAcceptance: () => ({ dispatched: "accepted", waiting: "pending" }),
  });
  assert.deepEqual([...localLocks], ["native", "pending", "dispatched"]);
  let delivery;
  const props = vm.runInNewContext([
    "const kd=" + section(bar, "async(e,t,n,r)=>{if(J===null)return!1;if(KSe(", "),Ad=Zue(") + ";",
    section(bar, "let[kg,Ag]=Og,", ",Ug=J5(") + ";",
    locks + ";",
    "({takeBack:jg,send:Hg,locked:qg})",
  ].join("\n"), {
    ...helpers, J: { id, type: "remote" }, Og: [undefined, messages], ra: false, ha: false, aa: false,
    __claudexUseQueuedSendAcceptance: () => ({}),
    Yi: false, ir: false, $: [], N2: (...args) => args.at(-1), N5: (...args) => args.at(-1),
    Dg: [], Ii() {}, qe: {}, nl() {}, b() {}, qEe() {}, rr: {}, pr: false, Kg: new Set(["native"]),
    AH() {}, MH() {}, Tpt() {}, $Se() {}, KSe() {}, PH() {}, k: (...ids) => ids,
    yd: (session, target) => { delivery = stop({ ...session, ...target }, false); },
  });
  assert.equal(props.takeBack, true);
  assert.deepEqual([...props.locked], ["native", sending, unknown]);
  assert.equal(await transport.cancelQueued(id, unknown), false);
  assert.equal(await transport.cancelQueued(id, queued), true);
  props.send(held);
  await delivery;
  assert.deepEqual(requests, [
    { subtype: "cancel_async_message", message_uuid: queued },
    { subtype: "interrupt", queued_message_uuid: held, turn_target: turnTarget },
  ]);
  receive(id, []);
  assert.equal(await transport.cancelQueued(id, held), false);
});

test("the hosted Code client keeps its history and live event anchors across fresh dials", () => {
  const src = derive(codeControls);
  const id = `session_${"a".repeat(32)}`;
  const first = `evt_${"b".repeat(64)}`;
  const next = `evt_${"c".repeat(64)}`;
  const cursorCode = section(src, "var aH=new Map;", "var sH=");
  const realm = vm.createContext({
    id,
    window: { __claudexOfficialAccountContext: alice },
  });
  vm.runInContext(cursorCode, realm);
  realm.oH(id, 8, Infinity, first);
  assert.deepEqual({ ...realm.__claudexCodeResumeHeaders(id, realm.aH.get(id)) }, { "Last-Event-ID": `8:${first}` });
  realm.oH(id, 9, Infinity, next);
  assert.deepEqual({ ...realm.__claudexCodeResumeHeaders(id, realm.aH.get(id)) }, { "Last-Event-ID": `9:${next}` });
  realm.aH.set(id, { sequence: 0 });
  assert.deepEqual({ ...realm.__claudexCodeResumeHeaders(id, realm.aH.get(id)) }, { "Last-Event-ID": "0" });
  realm.window = {};
  assert.deepEqual({ ...realm.__claudexCodeResumeHeaders(id, realm.aH.get(id)) }, {});
});

test("Cowork history uses the active account's follow-up capability for the route and composer", () => {
  const src = derive(coworkHistory);
  const sessionId = "cse_" + "a".repeat(32);
  const check = (followup, vendor, org = alice.orgUuid) => {
    const auth = {
      account: {
        uuid: alice.accountUuid,
        claudex_web_cowork_history: {
          account_uuid: alice.accountUuid,
          organization_uuid: org,
          followup_available: followup,
        },
      },
    };
    let route, composer;
    const last = (...args) => args.at(-1);
    const render = vm.runInNewContext(section(src, "function __claudexCoworkHistory(", "function Xi()") + ";Yi", {
      window: { __claudexOfficialAccountContext: alice },
      ...accountImports(src, auth),
      J9: () => [], J1: () => true, J2: () => true,
      K1: last, K2: last, I1: (_cache, _slot, value) => value, Z1: (_cache, _slot, value) => value,
      G1: last, G2: last, N1: last, N2: last,
      s: (value) => [value, () => {}], Xi() {}, Hi() {},
      Kt: () => ({ enabled: vendor }), Be() {}, _t: () => ({}), pn: (gate) => gate.enabled,
      Jt: () => ({ eligible: !vendor, forced: !vendor }), tn: () => true, L: () => "ccr",
      Xt() {}, Ji() {}, $t() {}, De() {}, Xn() {}, Vn() {}, ia() {}, mi() {}, gi() {},
      Ei: { preload() {} }, _n: { preload() {} }, Kn: () => "dispatch", Yn() {}, Gt() {},
      Ci: (_store, _session, data) => { route = data.remoteGates; },
      Ar: "title", Zi: "composer", l: (type, props) => { if (type === "composer") composer = props; },
      h() {}, f() {}, i() {}, zr: {}, Ht: {}, Ot: {},
    });
    render({ sessionId });
    return [route.isWritable, route.readOnly, route.dispatch, composer.remoteIsWritable, composer.remoteReadOnly, composer.readOnlyPending];
  };
  assert.deepEqual(check(true, false), [true, false, "dispatch", true, false, false]);
  assert.deepEqual(check(false, true), [false, true, undefined, false, true, false]);
  assert.deepEqual(check(false, true, bob.orgUuid), [true, false, "dispatch", true, false, true]);
});

test("the original terminal uses the hosted bridge only for owned Cloud Code and stops PTY cleanly", () => {
  const id = `session_${"a".repeat(32)}`;
  const capability = {
    version: 1,
    available: true,
    account_uuid: alice.accountUuid,
    organization_uuid: alice.orgUuid,
    terminal_available: true,
  };
  const hosted = {};
  const stock = {};
  const local = {};
  const stopped = [];
  const codeTerminalContext = {
    forSession: (sessionId) => (sessionId === id ? hosted : undefined),
    stop: (sessionId, key) => stopped.push([sessionId, key]),
  };
  const codeGate = section(derive(eager), "export function __claudexWebCodeNavigation(", "var bm=").replace(/^export /, "");
  const codeAuth = (cap, organization = alice.orgUuid) => ({
    account: { uuid: alice.accountUuid, claudex_web_code: cap },
    activeOrganization: { uuid: organization },
  });
  const choose = ({ frame = true, authorized = true, owned = true, terminal = true, archived = false, vendor = false, type = "remote", withheld = false } = {}) => {
    const src = derive(codeControls);
    const realm = vm.createContext({
      session: { type, id },
      window: frame ? { __claudexOfficialAccountContext: { ...alice, codeTerminal: codeTerminalContext } } : {},
      ...accountImports(src, codeAuth(authorized ? { ...capability, terminal_available: terminal } : undefined)),
      J9: () => [],
      J1: () => true,
      K1: (_cache, _slot, _input, value) => value,
      wv: () => true,
      Tv: () => true,
      Av: () => true,
      kM: () => true,
      I6: () => vm.runInContext("j6(meta)", realm),
      h_: (value) => value,
      meta: { isShared: !owned, isArchived: archived },
      nt: () => vendor,
      Y3: () => () => ({ withheld }),
      Rk: () => stock,
      lh: local,
    });
    return vm.runInContext(`${codeGate}${section(src, "function j6(", "var M6=")}${section(src, "function z6(", "function B6(")}z6(session)`, realm);
  };
  assert.equal(choose(), hosted);
  assert.equal(choose({ owned: false }), undefined);
  assert.equal(choose({ withheld: true }), undefined);
  assert.equal(choose({ authorized: false }), undefined);
  assert.equal(choose({ terminal: false, vendor: true }), undefined);
  assert.equal(choose({ archived: true, vendor: true }), undefined);
  assert.equal(choose({ frame: false, vendor: true }), stock);
  assert.equal(choose({ frame: false, archived: true, vendor: true }), stock);
  assert.equal(choose({ type: "local" }), local);
  vm.runInNewContext(`${section(derive(codeTerminal), "function ol(", "var sl=")}ol(id, id + "::2")`, {
    id,
    nl: undefined,
    il: new Map(),
    window: { __claudexOfficialAccountContext: { codeTerminal: codeTerminalContext } },
  });
  assert.deepEqual(stopped, [[id, id + "::2"]]);
});

test("the original cloud transport uses hosted files only for the displayed Code session", async () => {
  const id = "session_" + "a".repeat(32);
  const alias = id.replace("session_", "cse_");
  const other = "session_" + "b".repeat(32);
  const requests = [];
  const bridge = {
    matches: (session) => session === id || session === alias,
    list: async (session, filePath) => {
      requests.push(["list", session, filePath]);
      return [{ name: "设计", isDirectory: true }];
    },
    read: async (session, filePath) => {
      requests.push(["read", session, filePath]);
      return filePath.endsWith(".txt")
        ? { status: "ok", file: { contents: "真实内容" } }
        : { status: "notFound" };
    },
  };
  const src = derive(codeControls);
  const realm = vm.createContext({
    window: { __claudexCodeWorkspace: bridge },
    id,
    alias,
    other,
    bridge,
    ZW: (p) => !p.includes(".."),
    aY: () => false,
    dZ: () => true,
    MJ: new Set(),
    qJ: new Map(),
    reason: [],
  });
  vm.runInContext(
    `
    ${section(src, "function __claudexHostedCodeWorkspace(", "export{__claudexHostedCodeWorkspace")}
    ${section(src, "async function Hn(", "async function Un(")}
    ${section(src, "async function Jn(", "async function Qn(")}
    `,
    realm,
  );
  const run = (expr) => vm.runInContext(expr, realm);
  assert.equal(run("__claudexHostedCodeWorkspace(alias)"), bridge);
  assert.equal(run("__claudexHostedCodeWorkspace(other)"), null);
  const listed = await run('Hn(id, "")');
  assert.equal(listed.root, "/workspace");
  assert.equal(listed.entries[0].name, "设计");
  assert.equal((await run('Hn(id, "../other")')).status, "denied");
  assert.equal((await run('Hn(other, "")')).status, "unsupported");
  assert.equal((await run('Jn(alias, "/workspace/设计/说明.txt")')).contents, "真实内容");
  assert.equal(await run('Jn(id, "/workspace/missing", {onNullReason: (v) => reason.push(v)})'), null);
  assert.equal(run("reason[0]"), "cli_not_found");
  assert.deepEqual(requests, [
    ["list", id, ""],
    ["read", alias, "/workspace/设计/说明.txt"],
    ["read", id, "/workspace/missing"],
  ]);
});

test("the original Web Code entry requires the authenticated Runner capability for this frame", () => {
  const codeGrant = {
    version: 1,
    account_uuid: alice.accountUuid,
    organization_uuid: alice.orgUuid,
    available: true,
  };
  const codeGate = section(derive(eager), "export function __claudexWebCodeNavigation(", "var bm=").replace(/^export /, "");
  const codeAuth = (capability, organization = alice.orgUuid) => ({
    account: { uuid: alice.accountUuid, claudex_web_code: capability },
    activeOrganization: { uuid: organization },
  });
  const decision = section(derive(eager), "Sm=()=>{", ",Cm=()=>");
  const decide = (capability, frame = alice, organization = alice.orgUuid, vendor = false) =>
    vm.runInNewContext(`${codeGate} const ${decision}; Sm();`, {
      window: { __claudexOfficialAccountContext: frame },
      In: () => codeAuth(capability, organization),
      xm: () => vendor,
      I: () => vendor,
    });
  assert.equal(decide(codeGrant), true);
  assert.equal(decide(undefined), false);
  assert.equal(decide({ ...codeGrant, available: false }), false);
  assert.equal(decide({ ...codeGrant, version: 2 }), false);
  assert.equal(decide({ ...codeGrant, account_uuid: bob.accountUuid }), false);
  assert.equal(decide(codeGrant, bob), false);
  assert.equal(decide(codeGrant, alice, bob.orgUuid), false);
  assert.equal(decide(undefined, bob, bob.orgUuid, true), true);
});

test("a stale no-Code-plan marker cannot suppress the Runner history feed", () => {
  const codeGrant = {
    version: 1,
    account_uuid: alice.accountUuid,
    organization_uuid: alice.orgUuid,
    available: true,
  };
  const codeGate = section(derive(eager), "export function __claudexWebCodeNavigation(", "var bm=").replace(/^export /, "");
  const codeAuth = (capability, organization = alice.orgUuid) => ({
    account: { uuid: alice.accountUuid, claudex_web_code: capability },
    activeOrganization: { uuid: organization },
  });
  const name = "spa:sidebarNoCodePlan";
  const run = (src, capability, organization = alice.orgUuid, paid = false) => {
    const storage = new Map([[name, organization]]);
    const show = vm.runInNewContext(
      `
      ${codeGate}
      var w3 = ${JSON.stringify(name)};
      ${section(src, "function Jun(e){", "function Zun(")}
      Jun(false);
    `,
      {
        window: { __claudexOfficialAccountContext: alice },
        vl: () => codeAuth(capability, organization),
        Pre: () => paid,
        hE: () => true,
        A: (init) => [init(), () => {}],
        Y: (effect) => effect(),
        z: (...args) => args,
        Bie: () => organization,
        localStorage: {
          getItem: (key) => storage.get(key) ?? null,
          setItem: (key, value) => storage.set(key, value),
          removeItem: (key) => storage.delete(key),
        },
      },
    );
    return [show, storage.has(name)];
  };
  const unmodified = original(codeChrome).toString("utf8");
  assert.deepEqual(run(unmodified, codeGrant), [false, true]);
  assert.deepEqual(run(derive(codeChrome), codeGrant), [true, false]);
  assert.deepEqual(run(derive(codeChrome), undefined), [false, true]);
  assert.deepEqual(run(derive(codeChrome), codeGrant, bob.orgUuid), [false, true]);
  assert.deepEqual(run(derive(codeChrome), undefined, alice.orgUuid, true), [true, false]);
});

test("original move pickers accept move-only targets while keeping harmony projects excluded", () => {
  const readOnly = { uuid: "read", permissions: ["chat_project:chat:view"] };
  const movable = { ...readOnly, uuid: "move", claudex_can_move_conversation: true };
  const create = { ...readOnly, permissions: ["chat_project:chat:create"] };
  const harmony = { ...movable, is_harmony_project: true };
  const canCreate = (p) => p.permissions.includes("chat_project:chat:create");
  const menuFn = vm.runInNewContext(
    section(derive(chatActionsMenu), 'e=>!e.is_harmony_project&&(e.uuid===t||', "),F=J4"),
    { t: "current", a: "chat", h: canCreate, l: canCreate },
  );
  const dialogFn = vm.runInNewContext(
    section(derive(moveDialog), "e=>!e.is_harmony_project&&e.uuid!==h&&", "),ge=J5"),
    { h: "current", re: canCreate },
  );
  for (const accepts of [menuFn, dialogFn]) {
    assert.equal(accepts(readOnly), false);
    assert.equal(accepts(movable), true);
    assert.equal(accepts(create), true);
    assert.equal(accepts(harmony), false);
  }
});

test("the original sidebar and header use the Web layout only in the authenticated host frame", () => {
  const fn = vm.runInNewContext(
    section(derive(layout), "function oC(e){", "function sC(") + "; oC",
    { window: { __claudexOfficialAccountContext: alice } },
  );
  assert.equal(fn({ isInIframe: true }), false);
  assert.equal(fn({ isInIframe: false }), false);
  const unbound = vm.runInNewContext(
    section(derive(layout), "function oC(e){", "function sC(") + "; oC",
    { window: {} },
  );
  assert.equal(unbound({ isInIframe: true }), true);
  assert.equal(unbound({ isInIframe: false }), false);
});

test("original readers and cookie subscriptions keep each Web document on its own organization", (t) => {
  const cookieJar = new CookieJar();
  const sharedHints = new Map([["__qk_hint_account_uuid", "stale"]]);
  const commonSrc = derive(common);
  const rawSrc = derive(rawCookies);
  const hintSrc = derive(hint);
  const open = (context) => {
    const dom = new JSDOM("", { url: "https://fixture.invalid/new", cookieJar });
    t.after(() => dom.window.close());
    const window = {
      __claudexOfficialAccountContext: context,
      location: dom.window.location,
      localStorage: {
        getItem: (key) => sharedHints.get(key) ?? null,
        setItem: (key, value) => sharedHints.set(key, value),
      },
    };
    const realm = vm.createContext({
      window,
      document: dom.window.document,
      z: window.localStorage,
      xl: () => undefined,
      Me: (v) => typeof v === "string" && v.length === 36,
      gi: (init) => {
        let state = init();
        return { setState: (update) => { state = update(state); }, getState: () => state };
      },
      c: (...args) => args,
      Ar: new Set(),
      Dr: "Thu, 01 Jan 1970 00:00:00 GMT",
      wr: () => null,
      Or: () => [],
      Fr: () => {},
      xr: () => {},
      Xr: () => {},
      Jr: () => undefined,
      Nr: () => "",
      on: () => false,
      cr: (v) => v,
      sr: (v) => v,
      sn: () => undefined,
      Cr: new Set(),
      Ir: null,
      Rr: () => {
        const raw = dom.window.document.cookie;
        return { raw, cookies: raw.split(";"), lookups: new Map(), ids: new Map() };
      },
    });
    const brCode = section(commonSrc, "function __claudexWebChatOrganization(", "function Hr(");
    const urCode = section(commonSrc, "function Ur(e,t,n=!0){", "var Wr=new Map");
    const aiCode = section(commonSrc, "var ri=new Map,ii=new Map,ai={", ",oi=e=>");
    const api = vm.runInContext(`(() => { ${brCode}${urCode}${aiCode}; return { ai, Ur }; })()`, realm);
    const raw = vm.runInContext(
      `(() => { ${section(rawSrc, "function Im(", "function Rm(")}; return Lm; })()`,
      realm,
    );
    const hints = vm.runInContext(
      `(() => { ${section(hintSrc, 'nO="__qk_hint_account_uuid";', "function fO()")}; return { rO, dO }; })()`,
      realm,
    );
    return { api, raw, hints, document: dom.window.document };
  };
  const a = open(alice);
  const b = open(bob);
  const unbound = open(undefined);
  unbound.api.ai.set(orgKey, bob.orgUuid);
  assert.equal(unbound.api.ai.get(orgKey), bob.orgUuid);
  assert.equal(unbound.raw(orgKey), bob.orgUuid);
  assert.equal(unbound.hints.rO().accountUuid, "stale");
  for (const [frame, context] of [[a, alice], [b, bob]]) {
    assert.equal(frame.api.ai.get(orgKey), context.orgUuid);
    assert.equal(frame.raw(orgKey), context.orgUuid);
    assert.equal(frame.hints.rO(), context);
    frame.api.ai.set(orgKey, bob.orgUuid);
    frame.api.ai.delete(orgKey);
    frame.hints.dO({ accountUuid: context.accountUuid });
  }
  assert.equal(unbound.api.ai.get(orgKey), bob.orgUuid);
  assert.equal(sharedHints.get("__qk_hint_account_uuid"), "stale");
  b.api.ai.set("theme", "dark");
  assert.equal(a.raw("theme"), "dark");
  assert.match(a.document.cookie, /theme=dark/);
});

test("compact project rail honors claudex_can_edit_instructions", () => {
  const derived = derive(compactInstructions);
  assert.ok(derived.includes("(e.project?.claudex_can_edit_instructions??e.canEditKnowledgeBase)?d(vg,{...e}):null"));
});

test("code composer MCP menu uses UUID keys for hosted Runner sessions", () => {
  const derived = derive(codeComposer);
  assert.ok(derived.includes('mcpServers[t.uuid]={type:"http",url:t.url,headers:{"X-MCP-Server-ID":t.uuid}}'));
  assert.ok(derived.includes("connectorMutation.mutateAsync"));
});

test("sidebar recents deduplicates chat rows whose claudex_cowork_session matches a Cowork row", () => {
  const derived = derive(sidebarRecents);
  const match = derived.match(
    /if\(typeof window<"u"&&window\.__claudexOfficialAccountContext\)\{[\s\S]*?claudex_cowork_session\)\)\)\}/,
  );
  assert.ok(match, "dedup snippet present in derived shared-38");
  const filterFn = vm.runInNewContext(
    `(function(r, ctx){
      const window = ctx ? { __claudexOfficialAccountContext: ctx } : {};
      ${match[0]}
      return r;
    })`,
  );
  const rows = [
    { ref: { kind: "chat", id: "c1" }, source: { kind: "chat", data: { claudex_cowork_session: "session_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } } },
    { ref: { kind: "chat", id: "c2" }, source: { kind: "chat", data: { claudex_cowork_session: "session_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" } } },
    { ref: { kind: "chat", id: "c3" }, source: { kind: "chat", data: {} } },
    { ref: { kind: "cowork", id: "cse_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }, source: { kind: "cowork", data: {} } },
    { ref: { kind: "cowork", id: "session_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, source: { kind: "cowork", data: {} } },
  ];
  assert.deepEqual(
    filterFn(rows, alice).map((row) => row.ref.id),
    ["c3", "cse_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "session_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"],
  );
  assert.deepEqual(
    filterFn(rows, undefined).map((row) => row.ref.id),
    ["c1", "c2", "c3", "cse_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "session_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"],
  );
});

test("Web MCP bootstrap uses intercepted EventSource instead of raw Chromium XHR", () => {
  const derived = derive(skillMutations);
  assert.ok(
    derived.includes(
      'G=_e?.source??(f&&!(typeof window<"u"&&window.__claudexOfficialAccountContext)?new jC(p):new EventSource(p,{withCredentials:!0}))',
    ),
  );
});

test("Web /new Chorus chat target uses chat engine instead of Desktop Cowork engine", () => {
  const derived = derive(chorusChatEngine);
  const match = derived.match(
    /var __claudexWebChatOnly=typeof window<"u"&&!!window\.__claudexOfficialAccountContext,vP=\{[^;]+\},yP=vP\.chat\.engine==="cowork";/,
  );
  assert.ok(match, "web chat engine guard present in derived shared-27");
  const evalEngine = (ctx) =>
    JSON.parse(
      vm.runInNewContext(
        `(function(){ const window = ${ctx ? "{ __claudexOfficialAccountContext: { accountUuid: 'a' } }" : "{}"}; ${match[0]} return JSON.stringify({ chat: vP.chat, cowork: vP.cowork, chatTargetIsLocalAgent: yP }); })()`,
      ),
    );
  assert.deepEqual(evalEngine(true), {
    chat: { engine: "chat", session: "none" },
    cowork: { engine: "cowork", session: "new" },
    chatTargetIsLocalAgent: false,
  });
  assert.deepEqual(evalEngine(false), {
    chat: { engine: "cowork", session: "new" },
    cowork: { engine: "cowork", session: "new" },
    chatTargetIsLocalAgent: true,
  });
});

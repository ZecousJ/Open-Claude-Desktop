import assert from "node:assert/strict";
import vm from "node:vm";
import test from "node:test";
import { modelPreferenceFeedbackTarget } from "../scripts/official-ui-model-preference-feedback.mjs";
import { query } from "./support/official-project-runtime.mjs";
import { shippedModule } from "./support/official-module.mjs";

const { m: QueryClient } = query;
const { declarations } = shippedModule(modelPreferenceFeedbackTarget);
const hook = declarations("YB");
const guard = hook.slice(hook.indexOf("(e,t)=>{let n=WB.get(e)"), hook.indexOf("),v=N1($,5,t,"));
const handler = hook.slice(hook.indexOf("onError("), hook.indexOf("},onSuccess(") + 1);
const methods = declarations("LB", "RB", "BB", "iD");

function fixture(t) {
  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });
  t.after(() => client.clear());
  const notifications = [], reads = [], writes = [];
  const current = { active: true, waiting: new Set(), notify: err => notifications.push(err) };
  const selection = { current: { scope: "owner/chat", send: value => writes.push(value) } };
  const versions = new Map(), requests = new WeakMap();
  const fail = vm.runInNewContext(methods + "; const _=" + guard + "; ({" + handler + "}).onError", {
    t: "chat", n: client, r: ["selector"], h: selection.current.scope, g: selection,
    o: async options => { reads.push(options); },
    claudexModelPreferenceNoticeRef: { current },
    WB: requests, UB: versions, jt: ctx => ctx?.cancelled, TB() {}, K: Error,
    it: () => false, Pt: () => false, Yt: class {}, Br: class {}, Gu: class {},
    kn: () => false, ze: class {}, rn: () => false,
  });
  function change(payload) {
    const scope = selection.current.scope;
    const n = (versions.get(scope) ?? 0) + 1;
    versions.set(scope, n);
    requests.set(payload, { n, scope });
    return payload;
  }
  return { client, current, selection, fail, change, notifications, reads, writes };
}

for (const input of [{ model: "new" }, { thinking: { effort: "high" } }]) {
  test(`failed ${Object.keys(input)[0]} preference notifies and refreshes without another write`, t => {
    const f = fixture(t);
    const err = new Error("refused");
    f.fail(err, f.change(input));
    assert.deepEqual(f.notifications, [err]);
    assert.equal(f.reads.length, 1);
    assert.equal(f.reads[0].cancelRefetch, true);
    assert.deepEqual(f.writes, []);
    assert.equal(f.current.waiting.size, 0);
  });
}

test("a failed preference waits for outstanding writes and detaches after an account switch", t => {
  const f = fixture(t);
  const cache = f.client.getMutationCache();
  const pending = cache.build(f.client, {}, { status: "pending" });
  f.fail(new Error("denied"), f.change({ model: "next" }));
  assert.equal(f.current.waiting.size, 1);
  assert.equal(f.reads.length, 0);
  f.selection.current.scope = "another/chat";
  cache.remove(pending);
  assert.equal(f.current.waiting.size, 0);
  assert.equal(f.reads.length, 0);
});

test("aborts, superseded mutations and retired selectors do not emit errors or refresh", t => {
  const f = fixture(t);
  const old = f.change({ model: "old" }), current = f.change({ model: "current" });
  f.fail(new Error(), old);
  f.fail(Object.assign(new Error(), { name: "AbortError" }), current);
  f.fail(new Error(), current, undefined, { cancelled: true });
  f.current.active = false;
  f.fail(new Error(), current);
  assert.equal(f.reads.length + f.notifications.length, 0);
});

test("a refused extra option restores the previous model for that selector only", t => {
  const f = fixture(t);
  const chat = { id: "chat", model: "next" }, code = { id: "code", model: "code-model" };
  f.client.setQueryData(["selector"], { model_selector_state: [chat, code] });
  const previousValue = { model_selector_state: [{ ...chat, model: "before" }, code] };
  const error = Object.assign(new Error(), { statusCode: 400, errorCode: "model_not_selectable" });
  f.fail(error, f.change({ model: "next", extra_option: "fast" }), { previousValue });
  const rows = f.client.getQueryData(["selector"]).model_selector_state;
  assert.equal(rows[0].model, "before");
  assert.equal(rows[1].model, "code-model");
  assert.equal(f.writes[0].extra_option, "fast");
  assert.equal(f.notifications.length, 0);
});

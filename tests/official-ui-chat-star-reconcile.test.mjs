import assert from "node:assert/strict";
import vm from "node:vm";
import test from "node:test";
import { chatStarReconcileTarget } from "../scripts/official-ui-chat-star-reconcile.mjs";
import { query } from "./support/official-project-runtime.mjs";
import { shippedModule } from "./support/official-module.mjs";

const { m: QueryClient, v: QueryObserver } = query;
const source = shippedModule(chatStarReconcileTarget).declarations(
  "d_", "n_", "t_", "Zf", "A_", "_h", "fh", "vh", "e_", "w_", "Sh", "s_", "c_", "Bf", "Vf",
);
const key = org => ["chat_conversation_list", { orgUuid: org }, "infinite", { limit: 30 }];
const data = starred => ({
  pages: [{ data: [{ uuid: "other" }] }, { data: [{ uuid: "chat", is_starred: starred }] }],
  pageParams: [0, 30],
});

function fixture(t) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  t.after(() => client.clear());
  const notices = [], invalidations = [];
  const hooks = vm.runInNewContext(source + ";({ mutation:d_,restore:s_ })", {
    T: (...parts) => parts, N: context => context?.retired, M: () => "activation",
    Kr: (_client, _flag, fallback) => fallback, $n: (_reason, run) => run(),
    Er: { post: event => invalidations.push(event) }, Mc: { batch: run => run() },
    Ks: (cache, current, rows) => cache.setQueryData(current.queryKey, rows),
  });
  const mutation = (busy = false) => hooks.mutation(
    client, "own", input => input.conversationUuid, () => busy, error => notices.push(error),
  );
  return { client, hooks, mutation, notices, invalidations };
}

for (const starred of [false, true]) {
  test(`a failed star mutation reconciles the active infinite list with server value ${starred}`, async t => {
    const { client, mutation, invalidations } = fixture(t);
    client.setQueryData(key("other"), data(!starred));
    client.setQueryData(key("own"), data(!starred));
    let reads = 0;
    const observer = new QueryObserver(client, {
      queryKey: key("own"), staleTime: Infinity, queryFn: async () => { reads++; return data(starred); },
    });
    t.after(observer.subscribe(() => {}));
    mutation().onSettled(null, new Error("refused"), { conversationUuid: "chat", is_starred: !starred });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reads, 1);
    assert.deepEqual(client.getQueryData(key("own")), data(starred));
    assert.deepEqual(client.getQueryData(key("other")), data(!starred));
    assert.equal(invalidations[0].orgUuid, "own");
  });
}

test("a refused star restores just that field on the surviving query", t => {
  const { client, hooks } = fixture(t);
  const rows = data(true);
  rows.pages[1].data[0].title = "New title";
  client.setQueryData(key("own"), rows);
  const entry = { query: client.getQueryCache().find({ queryKey: key("own") }),
    row: { uuid: "chat", title: "Old title", is_starred: false } };
  hooks.restore(client, [entry]);
  assert.deepEqual({ ...client.getQueryData(key("own")).pages[1].data[0] },
    { uuid: "chat", title: "New title", is_starred: false });
  client.removeQueries({ queryKey: key("own") });
  hooks.restore(client, [entry]);
  assert.equal(client.getQueryData(key("own")), undefined);
});

test("retired activations and superseded writes leave newer feedback and caches alone", t => {
  const { mutation, notices, invalidations } = fixture(t);
  const input = { conversationUuid: "chat", is_starred: true };
  mutation().onError(new Error("retired"), input, undefined, { retired: true });
  mutation(true).onSettled(undefined, new Error("stale"), input);
  assert.deepEqual(notices, []);
  assert.deepEqual(invalidations, []);
});

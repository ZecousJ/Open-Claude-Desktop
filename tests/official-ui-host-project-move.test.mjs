import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";
import {
  hostProjectMoveRules,
  deriveOfficialUiHostProjectMoveModule,
  applyOfficialUiHostProjectMove,
} from "../scripts/official-ui-host-project-move.mjs";
import { frame, original, rendererImports } from "./support/official-project-runtime.mjs";

const removeFile = hostProjectMoveRules.find(rule => rule.role === "remove").file;
const moveFile = hostProjectMoveRules.find(rule => rule.role === "move").file;
const unmodified = new Map([removeFile, moveFile].map(file => [file, original(file)]));
const assembled = new Map(unmodified);
applyOfficialUiHostProjectMove(assembled);

function consumers(index) {
  const declarations = (file, names) => {
    const ast = ts.createSourceFile(file, index.get(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    return names.map(name => {
      const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
      assert.ok(node, name);
      return node.getText(ast);
    }).join("\n");
  };
  return {
    remove: declarations(removeFile, ["xJ", "bJ"]),
    batch: declarations(removeFile, ["yJ"]),
    move: declarations(moveFile, ["BA", "HA", "VA", "zA", "LA"]),
  };
}

const stock = consumers(unmodified);
const host = consumers(assembled);
const messages = original("shared-34-9ixXn1w2.js");
const moveLabels = Object.fromEntries(
  ["movedToProjectCount", "moveFailedCount", "moveTargetGone"].map(key => {
    const descriptor = messages.slice(messages.indexOf(key + ":") + key.length + 1);
    return [key, vm.runInNewContext("(" + descriptor.slice(0, descriptor.indexOf('"},') + 2) + ")")];
  }),
);
const intl = { locale: "en-US", formatMessage: ({ id }, values) => ({ id, values }) };
const { S: createRoot, Wo: { flushSync }, Qo: jsx } = frame;

function mount(source, responses) {
  const calls = [], notices = [], changes = [], refresh = [], delays = [];
  const options = {
    addSuccess: message => notices.push({ kind: "success", ...message }),
    addError: message => notices.push({ kind: "error", ...message }),
  };
  const mutation = () => ({
    mutateAsync: async input => {
      const answer = responses[calls.length];
      calls.push({ conversation_uuids: Array.from(input.conversation_uuids), project_uuid: input.project_uuid });
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  const { batch, remove } = vm.runInNewContext(
    source.batch + source.remove + ";({batch:yJ,remove:xJ})", {
      ...rendererImports(unmodified.get(removeFile)),
      vf: mutation, Ei: () => "org", Q: () => ({}), Qu: () => intl,
      $o: () => options, AK: () => undefined, xf: () => {}, kt: async ms => delays.push(ms),
    });
  const move = vm.runInNewContext(source.move + ";BA", {
    ...rendererImports(unmodified.get(moveFile)),
    xp: batch, is: () => options, Nu: () => intl, Yy: () => moveLabels,
    zs: () => true, Xp: () => () => refresh.push("restore"), Wp: id => refresh.push(id),
    li: () => false, rp: () => undefined, jo: (_, text) => text,
    RA: { named: { id: "85eR+bAuAK" } }, us: row => row.id,
    VS: (rows, patch) => changes.push([Array.from(rows), patch.projectUuid]),
  });
  let current;
  const root = createRoot(document.createElement("div"));
  function Menu() {
    current = { ...remove(), ...move() };
    return null;
  }
  flushSync(() => root.render(jsx(Menu, {})));
  return {
    calls, notices, changes, refresh, delays,
    move: (ids, options) => current.moveToProject(ids, "project", "Alpha", options),
    remove: (ids, options) => current.removeFromProject(ids, options),
    pending: id => current.isRemovingConversation(id),
    close: () => flushSync(() => root.unmount()),
  };
}

test("mixed removals report both outcomes and release pending rows", async () => {
  const result = { moved: ["a"], failed: ["b"] };
  for (const source of [stock, host]) {
    const menu = mount(source, [result]);
    try {
      let pending, completed;
      flushSync(() => {
        pending = menu.remove(["a", "b"], { onSuccess: reply => { completed = reply; } });
      });
      assert.equal(menu.pending("a"), true);
      assert.equal(menu.pending("b"), true);
      assert.equal(await pending, result);
      await new Promise(done => setImmediate(done));
      assert.equal(menu.pending("a"), false);
      assert.equal(menu.pending("b"), false);
      assert.equal(completed, result);
      assert.deepEqual(menu.calls, [{ conversation_uuids: ["a", "b"], project_uuid: null }]);
      assert.deepEqual(menu.notices.map(row => row.id), source === host ? ["k72YqZL6HA", "KfioWboehU"] : ["k72YqZL6HA"]);
    } finally { menu.close(); }
  }
});

test("project moves identify a failed save without assuming the chat was deleted", async () => {
  for (const source of [stock, host]) {
    const menu = mount(source, [{ moved: [], failed: ["a"] }]);
    try {
      let completed;
      const value = await menu.move(["a"], { onSuccess: result => { completed = result; } });
      assert.equal(value.totalFailed, 1);
      assert.equal(completed, value);
      assert.deepEqual(menu.notices.map(row => row.id), [source === host ? "CwaXkLhb0A" : "rg6qbQU1g0"]);
      assert.deepEqual(menu.refresh, ["restore"]);
      assert.deepEqual(menu.changes, []);
      assert.deepEqual(menu.calls, [{ conversation_uuids: ["a"], project_uuid: "project" }]);
    } finally { menu.close(); }
  }
});

test("showError and showSuccess independently control move and remove feedback", async () => {
  for (const showSuccess of [true, false]) for (const showError of [true, false]) {
    for (const operation of ["move", "remove"]) {
      const menu = mount(host, [{ moved: ["a"], failed: ["b"] }]);
      try {
        await menu[operation](["a", "b"], { showError, showSuccess });
        assert.deepEqual(menu.notices.map(row => row.kind),
          [...showSuccess ? ["success"] : [], ...showError ? ["error"] : []]);
        if (operation === "move") {
          assert.deepEqual(menu.changes, [[["a"], "project"]]);
          assert.equal(menu.refresh[0], "project");
          for (const notice of menu.notices) assert.equal(notice.values.count, 1);
        }
      } finally { menu.close(); }
    }
  }
});

test("move batches retain partial successes, default pacing and empty-selection behavior", async () => {
  const ids = Array.from({ length: 45 }, (_, i) => String(i));
  for (const source of [stock, host]) {
    const menu = mount(source, [
      { moved: ids.slice(0, 19), failed: [ids[19]] },
      { moved: ids.slice(20, 40), failed: [] },
      { moved: [], failed: ids.slice(40) },
    ]);
    try {
      const result = await menu.move(ids);
      assert.equal(result.totalMoved, 39);
      assert.equal(result.totalFailed, 6);
      assert.deepEqual(menu.changes, [[ids.slice(0, 40).filter(id => id !== "19"), "project"]]);
      assert.deepEqual(menu.delays, [500, 500]);
      assert.equal((await menu.move([])).totalMoved, 0);
      assert.deepEqual(Array.from((await menu.remove([])).moved), []);
      assert.deepEqual(menu.calls.map(call => call.conversation_uuids.length), [20, 20, 5]);
    } finally { menu.close(); }
  }
});

test("an interrupted batch stops after the first refusal and reconciles acknowledged moves", async () => {
  const ids = Array.from({ length: 45 }, (_, i) => String(i));
  for (const showError of [true, false]) {
    const failure = new Error("Save unconfirmed");
    const menu = mount(host, [{ moved: ids.slice(0, 20), failed: [] }, failure, failure]);
    try {
      const options = { showError, onSuccess: () => assert.fail("unexpected success") };
      await assert.rejects(menu.move(ids, options), error => error === failure);
      assert.deepEqual(menu.changes, [[ids.slice(0, 20), "project"]]);
      assert.deepEqual(menu.refresh, ["project"]);
      assert.equal(menu.calls.length, 2);
      await assert.rejects(menu.remove(["b"], options), error => error === failure);
      assert.equal(menu.calls.length, 3);
      assert.deepEqual(menu.notices.map(row => row.id), showError ? ["CtfRJmcVxi", "KfioWboehU"] : []);
    } finally { menu.close(); }
  }
});

test("a missing or ambiguous project rule prevents all changes to the module graph", () => {
  assert.equal(deriveOfficialUiHostProjectMoveModule("other.js", "untouched"), "untouched");
  for (const rule of hostProjectMoveRules) {
    const source = unmodified.get(rule.file);
    for (const altered of [source.replace(rule.before, rule.after), source + rule.before]) {
      const modules = new Map(unmodified).set(rule.file, altered);
      const before = new Map(modules);
      assert.throws(() => applyOfficialUiHostProjectMove(modules), /project move/);
      assert.deepEqual(modules, before);
    }
  }
  assert.throws(() => applyOfficialUiHostProjectMove(assembled), /project move/);
});

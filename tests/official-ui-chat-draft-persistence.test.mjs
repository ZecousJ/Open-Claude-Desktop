import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Run after the official resources have been assembled, or supply that assets/v1
// directory explicitly. These are original functions, not src/composer substitutes.
const resources = path.resolve(
  process.env.CLAUDEX_F021_ORIGINAL_RESOURCES ??
    "build/official-ui/ui/assets/v1",
);
const sources = [
  "shared-18-Bt3NXvw5.js",
  "shared-3-BSvr9NdN.js",
  "shared-27-CqODibFK.js",
].map(name => ts.createSourceFile(
  name,
  fs.readFileSync(path.join(resources, name), "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.JS,
));
const [composer, storage, lifecycle] = sources;
function find(node, predicate) {
  const result = [];
  const visit = (item) => {
    if (predicate(item)) result.push(item);
    ts.forEachChild(item, visit);
  };
  visit(node);
  return result;
}
function one(items, label) {
  assert.equal(items.length, 1, label);
  return items[0];
}
function declaration(source, name) {
  return one(
    find(source, (n) => ts.isFunctionDeclaration(n) && n.name?.text === name),
    name,
  );
}
const code = (source, name) => declaration(source, name).getText(source);
const createDraft = declaration(composer, "YS");
const partialize = one(
  find(
    createDraft,
    (n) =>
      ts.isPropertyAssignment(n) && n.name.getText(composer) === "partialize",
  ),
  "composer partialize",
).initializer.getText(composer);
const mount = code(lifecycle, "cD");
const normalize = (value) => JSON.parse(JSON.stringify(value));
const key = vm.runInNewContext(`${code(composer, "C_")}
(${code(composer, "w_")})`);
const serialize = vm.runInNewContext(
  `${["Dg", "Yx", "eS", "tS", "NS", "Zb"].map((name) => code(composer, name)).join("\n")};
   var F, P = false, a = false;
   t => (${partialize});`,
  { M_: () => false, Nu: () => false },
);
function draft(text) {
  return {
    tipTapEditorState: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    },
    attachments: [],
    files: [],
    syncSourceUuids: [],
    keptWithFailedRows: [],
    unsavedFill: null,
    pendingFoldQueue: [],
    queuedMessages: [],
    heldDraft: null,
    isTemporaryConversation: false,
    isAwaitingCreateAccept: false,
  };
}
const record = (text, name = "chorus-unified-composer") => ({
  state: serialize(name)(draft(text)),
  version: 2,
  owner: "synthetic-owner",
});

// Only the terminal key/value backend is replaced: real temporary files persist
// across independent VM instances. This is not a browser IndexedDB or DOM test.
// Browser IndexedDB, editor rendering and two real windows are separate UI checks.
function session(directory) {
  const operations = [];
  const file = (name) =>
    path.join(directory, Buffer.from(name).toString("hex") + ".json");
  const read = (name) => {
    try {
      return JSON.parse(fs.readFileSync(file(name), "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return undefined;
      throw error;
    }
  };
  const local = path.join(directory, "signals");
  fs.mkdirSync(local, { recursive: true });
  const signal = (name) => path.join(local, Buffer.from(name).toString("hex"));
  const context = {
    window: {},
    setTimeout,
    clearTimeout,
    structuredClone,
    localStorage: {
      getItem(name) {
        try {
          return fs.readFileSync(signal(name), "utf8");
        } catch (error) {
          if (error.code === "ENOENT") return null;
          throw error;
        }
      },
      setItem(name, value) {
        fs.writeFileSync(signal(name), String(value));
      },
    },
    B: async (name) => read(name),
    Zo: async (name, value) => {
      fs.writeFileSync(file(name), JSON.stringify(value));
      operations.push({ type: "write", name });
    },
    rs: async (name) => {
      fs.rmSync(file(name), { force: true });
      operations.push({ type: "delete", name });
    },
    $o: async () =>
      fs
        .readdirSync(directory)
        .filter((name) => name.endsWith(".json"))
        .map((name) => Buffer.from(name.slice(0, -5), "hex").toString()),
    hn(...args) { assert.fail(JSON.stringify(args)); },
    kt: () => ({ notify() {} }),
    navigator: {},
    H: 0, If: 0, Kd: new Map(), rf: new Map(), Wd: new Set(), Yd: new Map(),
    Ud: undefined, gf: undefined, Iu: undefined, El: Symbol("timeout"),
    qs: () => false, uc: () => false, Tn: () => false, Ys: () => false,
    Sd: () => 0, Xs: () => 0, cd: () => 0, _f: () => undefined,
    Du() {}, Uu() {}, Nu() {}, Pu() {}, tl() {}, ml() {},
    td: value => typeof value === "string",
    Zu: value => typeof value?.extracted_content === "string",
    we: value => typeof value === "string",
  };
  context.P = context.localStorage;
  const functions = [
    "xl", "Sl", "Cl", "wl", "Tl", "Ol", "Dl", "Ml", "Ul", "Vl", "Hl", "Bl",
    "V", "Wu", "Eu", "yl", "bl", "Fl", "Il", "Ll", "Af", "Sf",
    "Yu", "Qu", "ed", "$u", "nd", "rd", "ad", "id", "Zd",
  ];
  vm.runInNewContext(
    functions.map(name => code(storage, name)).join("\n") + "\nthis.create = Zd;",
    context,
  );
  const stores = [];
  return {
    operations,
    read,
    create() {
      const store = context.create();
      stores.push(store);
      return store;
    },
    close() {
      for (const store of stores) {
        store.cleanup();
        store.release();
      }
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 4; i++)
    await new Promise((resolve) => setImmediate(resolve));
};
function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-f021-"));
  const sessions = [];
  t.after(() => {
    sessions.forEach((item) => item.close());
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return () => {
    const item = session(directory);
    sessions.push(item);
    return item;
  };
}
function mountLifecycle(store) {
  const window = new EventTarget();
  const document = new EventTarget();
  document.visibilityState = "visible";
  const effect = vm.runInNewContext(`(${mount})`, { window, document, uD() {} });
  const unmount = effect({ flushPendingWrites: store.flush, cleanup: store.cleanup });
  return { window, document, unmount };
}

test("original draft keys keep unified new Chat and existing conversations separate", () => {
  assert.equal(key(undefined, "chorus-unified-composer"), "chorus-unified-composer");
  assert.equal(key("chat-a", "chorus-unified-composer"), "chat-a");
  assert.equal(key("chat-b"), "chat-b");
  assert.equal(key(), "new-conversation");
  assert.equal(key(undefined, undefined, undefined, true), "cowork-new-task");
  const condition = one(
    find(
      createDraft,
      (n) =>
        ts.isIfStatement(n) &&
        n.expression.getText(composer) === 't!=="new-conversation"&&o',
    ),
    "original persistence gate",
  ).expression.getText(composer);
  const persists = vm.runInNewContext(`(t,o)=>${condition}`);
  assert.equal(persists("chorus-unified-composer", true), true);
  assert.equal(persists("chat-a", true), true);
  assert.equal(persists("new-conversation", true), false);
  assert.equal(persists("chorus-unified-composer", false), false);
});

test("original serializer and storage persist independent Unicode multiline text records", async (t) => {
  const open = temporary(t),
    a = open(),
    store = a.create();
  const names = ["chorus-unified-composer", "chat-a"];
  const records = [
    record("新对话草稿🙂\n第二行"),
    record("已有对话草稿\n保持独立", "chat-a"),
  ];
  for (let i = 0; i < names.length; i++) {
    assert.equal(await store.getItem(names[i]), null);
    await store.setItem(names[i], records[i]);
  }
  assert.equal(a.operations.length, 0, "original debounce has not written yet");
  store.flush();
  await settle();
  assert.equal(a.operations.length, 2);
  for (let i = 0; i < names.length; i++) {
    const saved = await store.getItem(names[i]);
    assert.deepEqual(
      normalize(saved.state.tipTapEditorState),
      normalize(records[i].state.tipTapEditorState),
    );
    assert.equal(saved.owner, "synthetic-owner");
    assert.equal(saved.version, 2);
  }
});

test("an unchanged older reader's original lifecycle cleanup does not overwrite a newer draft", async (t) => {
  const open = temporary(t),
    a = open(),
    b = open();
  const writer = a.create(),
    reader = b.create(),
    name = "chorus-unified-composer";
  await writer.getItem(name);
  await writer.setItem(name, record("第一份草稿"));
  writer.flush();
  await settle();
  const old = await reader.getItem(name);
  const lifecycle = mountLifecycle(reader);
  await writer.setItem(name, record("后来保存的新草稿"));
  writer.flush();
  await settle();
  lifecycle.document.visibilityState = "hidden";
  lifecycle.document.dispatchEvent(new Event("visibilitychange"));
  lifecycle.window.dispatchEvent(new Event("pagehide"));
  lifecycle.unmount();
  await settle();
  assert.equal(
    b.operations.length,
    0,
    "read-only window must not write its old snapshot",
  );
  const refreshed = await open().create().getItem(name);
  assert.notDeepEqual(
    normalize(refreshed.state.tipTapEditorState),
    normalize(old.state.tipTapEditorState),
  );
  assert.deepEqual(
    normalize(refreshed.state.tipTapEditorState),
    normalize(record("后来保存的新草稿").state.tipTapEditorState),
  );
});

test("original pagehide flush is recoverable by new storage instances for new and existing Chat", async (t) => {
  const open = temporary(t),
    a = open();
  const expected = new Map([
    ["chorus-unified-composer", record("统一输入区未发送正文")],
    ["chat-a", record("会话A未发送正文", "chat-a")],
  ]);
  for (const [name, value] of expected) {
    const store = a.create();
    await store.getItem(name);
    const lifecycle = mountLifecycle(store);
    await store.setItem(name, value);
    lifecycle.window.dispatchEvent(new Event("pagehide"));
    await settle();
    lifecycle.unmount();
  }
  a.close();
  const reopened = open();
  for (const [name, value] of expected) {
    const saved = await reopened.create().getItem(name);
    assert.deepEqual(
      normalize(saved.state.tipTapEditorState),
      normalize(value.state.tipTapEditorState),
    );
  }
  assert.equal(
    reopened.operations.length,
    0,
    "reopening and reading do not rewrite drafts",
  );
});

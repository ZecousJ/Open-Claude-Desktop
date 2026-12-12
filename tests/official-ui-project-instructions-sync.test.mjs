import assert from "node:assert/strict";
import vm from "node:vm";
import test from "node:test";
import {
  deriveOfficialUiHostListUpdatesModule,
  projectInstructionsTarget,
} from "../scripts/official-ui-host-list-updates.mjs";
import { frame, original, rendererImports } from "./support/official-project-runtime.mjs";

const source = deriveOfficialUiHostListUpdatesModule(projectInstructionsTarget, original(projectInstructionsTarget));
const { S: createRoot, Wo: { flushSync }, Qo: jsx } = frame;

function mount(t) {
  const node = document.body.appendChild(document.createElement("div"));
  const errors = [], saved = [], closed = [], updates = [];
  const dialog = vm.runInNewContext(source.replace(/import\{[^{}]+\}from"[^"]+";/g, "")
    .replace(/export\{N as t\};$/, "N"), {
    ...rendererImports(source),
    m: "textarea",
    h: ({ onClick, children, disabled, busy }) => jsx("button", { onClick, children, disabled: disabled || busy }),
    p: { Root: ({ open, children }) => open ? children : null, Popup: ({ children }) => children,
      Header: () => null, Footer: ({ children }) => children },
    O: message => message.defaultMessage,
    re: () => ({ locale: "en-US", formatMessage: message => message.defaultMessage }),
    ae: () => ({ instructionsProvide: {} }), v: () => 0, D: () => () => false,
    y: view => view, g: () => false, te: () => 0, E: () => "instructions", ne: () => {},
    x: () => "ltr", S: () => false, C: (_, name) => name, w: () => false, _: /never/,
    k: uuid => ({ mutateAsync: patch => new Promise((resolve, reject) => saved.push({ uuid, patch, resolve, reject })) }),
    j: () => () => {}, T: () => ({ addError: message => errors.push(message) }), ie: () => {},
  });
  const root = createRoot(node);
  t.after(() => { flushSync(() => root.unmount()); node.remove(); });
  const input = () => node.querySelector("textarea");
  const show = (text, { uuid = "first", open = true, companion = false } = {}) => {
    flushSync(() => root.render(jsx(dialog, {
      project: { uuid, prompt_template: text, name: uuid },
      currentView: open ? "instructions" : undefined,
      onClose: () => closed.push(uuid),
      onAfterUpdate: companion ? () => updates.push(uuid) : undefined,
    }, uuid)));
  };
  const edit = text => flushSync(() => {
    const field = input();
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(field, text);
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const click = label => flushSync(() => {
    const button = [...node.querySelectorAll("button")].find(el => el.textContent === label);
    assert.ok(button && !button.disabled, label);
    button.click();
  });
  return { show, edit, click, value: () => input()?.value, saved, errors, closed, updates };
}

const settle = () => new Promise(done => setImmediate(done));

test("a pristine editor follows refreshed instructions, including after undoing a local edit", async t => {
  const f = mount(t);
  f.show("A");
  f.show("B");
  assert.equal(f.value(), "B");
  f.edit("unsaved");
  f.show("C");
  assert.equal(f.value(), "unsaved");
  f.edit("C");
  f.show("D");
  await settle();
  assert.equal(f.value(), "D");
});

test("cancel preserves a draft until the saved value catches up, scoped to the open project", async t => {
  const f = mount(t);
  f.show("A");
  f.edit("draft");
  f.click("Cancel");
  f.show("B", { open: false });
  f.show("B");
  assert.equal(f.value(), "draft");
  f.show("draft");
  await settle();
  f.show("");
  assert.equal(f.value(), "");
  f.edit("private");
  f.show("second instructions", { uuid: "second" });
  assert.equal(f.value(), "second instructions");
});

test("save waits for confirmation, protects the retry draft through rollback and clears only the submitted edit", async t => {
  const f = mount(t);
  f.show("A");
  f.edit("retry");
  f.click("Save instructions");
  assert.deepEqual(f.closed, []);
  assert.equal(f.saved[0].uuid, "first");
  assert.equal(f.saved[0].patch.prompt_template, "retry");
  f.show("retry");
  f.show("A");
  f.saved[0].reject(Error("Busy"));
  await settle();
  assert.equal(f.errors.length, 1);
  assert.deepEqual(f.closed, []);
  assert.equal(f.value(), "retry");
  f.click("Cancel");
  f.show("A", { open: false });
  f.show("A", { companion: true });
  assert.equal(f.value(), "retry");
  f.click("Save instructions");
  f.saved[1].resolve();
  await settle();
  assert.deepEqual(f.updates, ["first"]);
  assert.deepEqual(f.closed, ["first", "first"]);
  f.show("retry", { open: false });
  f.show("new");
  assert.equal(f.value(), "new");
});

test("a later edit survives an earlier save, and clearing saves an empty string", async t => {
  const f = mount(t);
  f.show("before");
  f.edit("sent");
  f.click("Save instructions");
  f.edit("before");
  f.show("sent");
  f.saved[0].resolve();
  await settle();
  assert.deepEqual(f.closed, []);
  assert.equal(f.value(), "before");
  f.edit("  ");
  assert.equal(f.value(), "  ");
  f.click("Clear instructions");
  assert.equal(f.saved[1].patch.prompt_template, "");
  f.saved[1].resolve();
  await settle();
  assert.deepEqual(f.closed, ["first"]);
});

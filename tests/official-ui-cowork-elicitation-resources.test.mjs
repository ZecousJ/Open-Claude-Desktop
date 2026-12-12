import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";
import { deriveOfficialUiHostCodeElicitationModule as derive } from "../scripts/official-ui-host-code-elicitation.mjs";

const root = path.join(resolveOfficial18Root(), "ion-dist/assets/v1");
function moduleSource(file) {
  return derive(file, fs.readFileSync(path.join(root, file), "utf8"));
}
function between(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

const projection = moduleSource("shared-22-C1otpUHd.js");
const project = vm.runInNewContext(
  between(projection, "function aO(e)", "}function ") + "}" +
  between(projection, "function oO(e)", "}function ") + "};oO",
);
const cards = moduleSource("ca44d5dae-DMXGWBW1.js");
const controls = moduleSource("cc32965c2-B56T5nEv.js");
const ast = ts.createSourceFile("controls.js", controls, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const declarations = new Map(ast.statements.filter(ts.isFunctionDeclaration).map(fn => [fn.name.text, fn.getText()]));
const exported = Object.fromEntries(ast.statements.filter(ts.isExportDeclaration)
  .flatMap(node => node.exportClause.elements.map(spec => [spec.name.text, spec.propertyName?.text])));
const element = (type, props, key) => ({ type, props, key });
const render = vm.runInNewContext(`(e,claudexRespond)=>{
  ${between(cards, 'if(e.transport==="ipc"&&e.isElicitation', 'if(e.connectAsk!==void 0)return d(Fm,')}
}`, { ...exported, __claudexSuspense: "Suspense", d: element });
const singleDecision = choices => ({
  message: "Script and origin",
  fieldNames: ["decision"],
  requestedSchema: {
    type: "object", required: ["decision"],
    properties: { decision: { type: "string", enum: choices,
      enumNames: ["Allow once", "Always allow for this website"].slice(0, choices.length) } },
  },
});

test("Cowork projects the original form and URL cards and acknowledges the actual IPC result", async () => {
  const calls = [], answered = [];
  const link = { message: "Connect", href: "https://example.com/", host: "example.com" };
  for (const [kind, ask, result, decision, component] of [
    ["elicitationForm", singleDecision(["once"]), { action: "accept", content: { decision: "once" } }, "once", "Bb"],
    ["elicitationLink", link, { action: "decline" }, "deny", "Ub"],
  ]) {
    const request = project({ sessionId: "local_fixture", requestId: kind, toolName: "fixture", input: {}, isElicitation: true, [kind]: ask });
    assert.equal(request[kind], ask);
    const card = render(request, (...args) => calls.push(args)).props.children;
    assert.equal(card.type, component);
    assert.equal(card.props.ask, ask);
    assert.equal(card.props.armKey, kind);
    await card.props.decide(decision, undefined, { formResult: result, onAnswered: ok => answered.push(ok) });
    assert.deepEqual(calls.at(-1), [kind, kind, result, decision]);
    const failed = render(request, () => { throw Error("disconnected"); }).props.children;
    await failed.props.decide(decision, undefined, { formResult: result, onAnswered: ok => answered.push(ok) });
    assert.equal(render({ ...request, transport: "remote" }), undefined);
  }
  assert.deepEqual(answered, [true, false, true, false]);
});

function renderForm(ask, decide, locale = "en-US") {
  const last = (...args) => args.at(-1);
  const identity = value => value;
  const controls = {
    J9: () => [], J1: () => true, J2: () => true, J4: () => true,
    K1: last, K2: last, K4: last, I1: (_cache, _at, value) => value,
    N0: last, N1: last, N2: last, N3: last, N4: last, N5: last, G1: last, G2: last,
    _i: () => ({ locale, formatMessage: ({ defaultMessage }) => defaultMessage }),
    v: value => [typeof value === "function" ? value() : value, () => {}],
    m: () => "form-id", kb: new Set(), Ab: new Map(), Jd: () => ({}),
    Lb: () => ({ formRef: null, markDelivered() {}, keepSubmitted() {} }),
    Jv: () => false, Bo: () => false, vd: message => ({ message, messageCut: false }), Xi: identity, Pn: identity,
    w: (...children) => children, h: (type, children) => element(type, { children }),
    b: element, d: element, C: (type, className, children) => element(type, { className, children }),
    g: "fragment", No: "header", J: "message", gd: "summary", dm: "body", fm: "card", xs: "field", Gd: "form",
    me: "button", Vo: "armed", Vd: "source",
  };
  const form = vm.runInNewContext(`${declarations.get("zb")};${declarations.get(exported.claudexElicitationForm)};Bb`, controls);
  return form({ armKey: "offer", serverName: "fixture", ask, decide, queueDepth: 2 });
}

test("a browser scope decision offers one action per choice and no duplicate selector", () => {
  for (const choices of [["once"], ["once", "always"]]) {
    const results = [];
    const card = renderForm(singleDecision(choices), (decision, _input, detail) => results.push([decision, detail.formResult]));
    const [body, footer] = card.props.children;
    assert.equal(card.props.queueDepth, 2);
    assert.equal(body.props.children[1].props.message, "Script and origin");
    assert.equal(body.props.children.some(el => el?.type === "form"), false);
    const [decline, always, armed] = footer.props.children;
    assert.equal(armed.type, "armed");
    assert.equal(armed.props.armKey, "offer");
    const once = armed.props.children;
    assert.equal(once.props.children, "Allow once");
    once.props.onClick();
    if (choices.length === 2) {
      assert.equal(always.props.children, "Always allow for this website");
      always.props.onClick();
    } else assert.equal(always, false);
    decline.props.onClick();
    assert.deepEqual(JSON.parse(JSON.stringify(results)), [
      ...choices.map(decision => ["once", { action: "accept", content: { decision } }]),
      ["deny", { action: "decline" }],
    ]);
    let prevented = false;
    card.props.onKeyDown({ key: "Escape", nativeEvent: {}, preventDefault() { prevented = true; } });
    assert.ok(prevented);
  }
});

test("additional input fields preserve the original form and submit button", () => {
  const ask = singleDecision(["once"]);
  ask.fieldNames.push("reason");
  ask.requestedSchema.properties.reason = { type: "string" };
  const [body, , footer] = renderForm(ask, () => {}).props.children;
  const form = body.props.children[2];
  assert.equal(form.type, "form");
  assert.deepEqual(Array.from(form.props.children, field => field.props.fieldName), ["decision", "reason"]);
  const submit = footer.props.children[1].props.children;
  assert.equal(submit.props.type, "submit");
  assert.equal(submit.props.form, form.props.id);
});

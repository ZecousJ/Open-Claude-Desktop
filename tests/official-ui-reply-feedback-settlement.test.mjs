import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";
import {
  applyOfficialReplyFeedbackSettlement,
  deriveOfficialReplyFeedbackSettlementModule,
  replyFeedbackSettlementTarget as file,
  verifyOfficialReplyFeedbackSettlementManifest,
} from "../scripts/official-ui-reply-feedback-settlement.mjs";

const original = fs.readFileSync(path.join(resolveOfficial18Root(), "ion-dist/assets/v1", file), "utf8");
const modules = new Map([[file, original]]);
const manifest = applyOfficialReplyFeedbackSettlement(modules);
const source = modules.get(file);
const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const fn = name => tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name).getText();
const modal = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "iA");
const values = new Map(modal.body.statements.filter(ts.isVariableStatement)
  .flatMap(node => node.declarationList.declarations.map(d => [d.name.getText(), d.initializer])));
const callback = name => values.get(name).arguments.at(-1).getText();

function fixture({ transport = "rest", comment = "未发送的反馈", success, locale = "zh-Hans" } = {}) {
  const calls = [], kept = [], submitted = [];
  const env = {
    a: true, n: { uuid: "reply" }, r: "flag/other", He: false, Xe: false, bf: () => false,
    k: { current: comment }, I: { current: undefined }, V: { current: true }, __claudexFeedbackEpoch: { current: 0 },
    F: { typedWhileRefused: () => false, dropIfTypedWhileRefused: () => false },
    O: { locale, formatMessage: ({ defaultMessage }) => defaultMessage },
    $k: { kind: "idle" }, state: { kind: "idle" }, closed: 0, u: success,
    x: draft => kept.push(draft), o: () => { env.closed++; env.a = false; },
    z: next => { env.state = typeof next === "function" ? next(env.state) : next; },
    c: type => submitted.push(type),
    S: (_, props) => props.defaultMessage, Q: "message",
    re: transport === "callback" ? (message, type, reason, settle) =>
      calls.push({ message, type, reason, settle }) : undefined,
    xe: (payload, options) => calls.push({ ...payload, settle(result) {
      if (result.kind === "recorded") {
        env.hookOptions.onSuccess?.();
        options.onSuccess();
      } else options.onError(new Error("refused"));
    }}),
    Xk: "artifact_export:", Ec: "rest", h: true, _e: {}, me() {}, ge() {}, ye: {}, $: [], N5: () => false,
  };
  vm.createContext(env);
  vm.runInContext([fn("Zk"), fn("Qk"), "this.L=" + callback("L"), "this.U=" + callback("H"),
    "this.cancel=" + callback("ee"), "this.submit=" + callback("St"),
    "this.hookOptions=" + values.get("be").getText(), "this.privacy=" + values.get("Et").getText(),
  ].join(";\n"), env);
  return { env, calls, kept, submitted, submit: () => {
    env.bt = env.state.kind === "sending";
    env.submit();
  } };
}

test("feedback transforms select a single modal and verify its assembled output", () => {
  assert.equal(deriveOfficialReplyFeedbackSettlementModule("other.js", "other"), "other");
  assert.throws(() => deriveOfficialReplyFeedbackSettlementModule(file, source), /mismatch/);
  assert.throws(() => applyOfficialReplyFeedbackSettlement(new Map()), /expected 1 match/);
  assert.throws(() => applyOfficialReplyFeedbackSettlement(new Map([[file, original], ["copy", original]])), /expected 1 match/);
  const output = manifest.modules[0].outputSha256;
  const row = { path: "assets/v1/" + file, sha256: output };
  verifyOfficialReplyFeedbackSettlementManifest(manifest, [row], output);
  for (const rows of [[], [row, row], [{ ...row, sha256: manifest.modules[0].inputSha256 }]])
    assert.throws(() => verifyOfficialReplyFeedbackSettlementManifest(manifest, rows, output), /file mismatch/);
});

for (const transport of ["rest", "callback"]) {
  test(`${transport} feedback waits for a receipt and retains refused comments for retry`, () => {
    const { env, calls, kept, submitted, submit } = fixture({ transport });
    submit();
    submit();
    assert.equal(env.state.kind, "sending");
    assert.equal(env.closed, 0);
    assert.equal(calls.length, 1);
    calls[0].settle({ kind: "notRecorded", message: "not sent" });
    assert.equal(env.state.kind, "notRecorded");
    assert.ok(env.state.line);
    assert.equal(env.closed, 0);
    assert.deepEqual(submitted, []);
    submit();
    assert.equal(calls[1].type, "flag/other");
    assert.equal(calls[1].reason, "未发送的反馈");
    calls[1].settle({ kind: "recorded" });
    assert.equal(env.state.kind, "idle");
    assert.equal(env.closed, 1);
    assert.deepEqual(submitted, ["flag/other"]);
    assert.deepEqual(kept, [""]);
  });

  test(`${transport} cancel and unmount retire in-flight replies without overwriting a new draft`, () => {
    let successes = 0;
    const { env, calls, kept, submit } = fixture({ transport, success: () => successes++ });
    submit();
    env.cancel();
    env.a = true;
    env.k.current = "new draft";
    submit();
    calls[0].settle({ kind: "recorded" });
    calls[0].settle({ kind: "notRecorded", message: "old refusal" });
    assert.equal(env.state.kind, "sending");
    assert.equal(env.closed, 1);
    assert.deepEqual(kept, ["未发送的反馈"]);
    assert.equal(successes, 0);
    env.V.current = false;
    calls[1].settle({ kind: "recorded" });
    assert.equal(successes, 0);
    assert.equal(env.closed, 1);
  });

  test(`${transport} category-only feedback calls the optional success handler once`, () => {
    let successes = 0;
    const { env, calls, submit } = fixture({ transport, comment: "", success: () => successes++ });
    submit();
    assert.equal(calls[0].reason, undefined);
    calls[0].settle({ kind: "recorded" });
    assert.equal(env.closed, 1);
    assert.equal(successes, 1);
  });
}

test("the host disclosure distinguishes a rating from voluntarily shared feedback", () => {
  assert.match(fixture().env.privacy, /评分保存在你的账户中.*启用反馈共享.*不包含对话内容/);
  assert.match(fixture({ locale: "en-US" }).env.privacy, /Ratings are saved.*enabled sharing.*Conversation content is not included/);
});

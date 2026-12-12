import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";
import { deriveOfficialEditRetryModule, editRetryMain } from "../scripts/official-ui-edit-retry.mjs";

const root = path.join(resolveOfficial18Root(), "ion-dist/assets/v1");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const original = read(editRetryMain);
const send = deriveOfficialEditRetryModule(editRetryMain, original);
const store = read("shared-12-kkHdSDrE.js");
const errors = read("shared-160-FX4Old8v.js");
const policy = read("shared-27-CqODibFK.js");

function between(text, start, end) {
  const at = text.indexOf(start), stop = text.indexOf(end, at);
  assert.ok(at >= 0 && stop > at, start);
  return text.slice(at, stop);
}

const parseError = vm.runInNewContext(
  between(errors, 'var vf=Symbol.for("ant.utils.APIError")', "function Tf(e)") + ";wf",
);
const retryable = vm.runInNewContext(between(policy, "function ll(e)", "var fl={design:") + ";dl");

function routeFailure(source, response, edit = false) {
  const error = parseError({ status: 409, response, method: "POST" });
  const state = { messageByUuid: { human: { uuid: "human" } } };
  const mark = vm.runInNewContext(
    "(" + between(store, "markMessageSendFailed:", ",setArtifacts:").split("markMessageSendFailed:")[1] + ")",
    {
      t: () => state,
      e: update => Object.assign(state, update(state)),
      jb: (rows, id, row) => ({ ...rows, [id]: row }),
    },
  );
  const failed = vm.runInNewContext(
    "(" + between(source, "he=N5($,24,pe,z,O,V,ie,", "),ge=qn(t,eb)").split(",ie,")[1] + ")",
    {
      V() {}, O: { current: null }, ie: { current: "human" }, pe: false, z: { current: edit },
      ba: { getState: () => ({ markMessageSendFailed: mark }) }, Eu: code => code,
    },
  );
  vm.runInNewContext(between(source, "h?.(p,e,{rejectedBeforeStream:en", ",L(p,r,ce)"), {
    h: failed, p: "chat", e: undefined, en: true, s: true, r: error, y_: () => false, G: false,
  });
  return state.messageByUuid.human;
}

test("an unknown completion receipt cannot be retried as another ordinary message", () => {
  const denied = routeFailure(send, { type: "error", error: { type: "completion_outcome_unknown" } });
  assert.equal(denied.sendFailed, true);
  assert.equal(retryable(denied), false);
});

test("the official retry action still distinguishes a failed edit, a normal failure and a hard rejection", () => {
  const failure = { type: "error", error: { type: "api_error" } };
  assert.equal(retryable(routeFailure(send, failure, true)), false);
  assert.equal(retryable(routeFailure(send, failure)), true);
  const blocked = routeFailure(send, {
    type: "error", error: { type: "invalid_request_error", details: { error_code: "files_not_found" } },
  });
  assert.equal(blocked.sendFailedCode, "files_not_found");
  assert.equal(retryable(blocked), false);
});

test("the official edit action keeps the selected parent and retains the rejected draft on that row", async () => {
  for (const parent of ["00000000-0000-0000-0000-000000000000", "earlier-assistant"]) {
    const row = { uuid: "edited-human", text: "before", parent_message_uuid: parent };
    const messages = [row, { uuid: "later-human", text: "later" }];
    const calls = [], drafts = [];
    const invoke = vm.runInNewContext(
      "(" + between(send, "async(e,t,r,i,a,o,s,c,l)=>{let u=wu(Sc(e))", "),co=W(so)") + ")",
      {
        wu: value => value, Sc: message => message.text, vl: () => false, v_: () => ({}),
        n: "chat", ki: false, Oi: false, Ti: false, gl() {}, ai: { abortStream() {} },
        oi: { abortStream() {} }, Sr() {}, Ji() {}, ye() {}, ya: "later-human", Zx: () => null,
        kr: { current: new Map() }, ca: () => ({ getConversationMessages: () => messages }),
        aw: () => false, C_: () => false, iw: () => false, ei: id => id, Ln: undefined, ts: () => [],
        ul: () => false, fl: () => false, du() {},
        Ci: async payload => { calls.push(payload); throw Error("Host refused"); },
        Ll: { getState: () => ({ holdEditDraft: (...args) => drafts.push(args) }) },
      },
    );
    await invoke(row, "中文 edit", "model");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].isEdit, true);
    assert.equal(calls[0].editedMessageUuid, row.uuid);
    assert.equal(calls[0].parent_message_uuid, parent);
    assert.deepEqual(JSON.parse(JSON.stringify(drafts)), [
      ["chat", row.uuid, { entryPoint: "send_refused", draft: "中文 edit" }],
    ]);
  }
});

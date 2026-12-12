import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { applyOfficialSideQuestionError, sideQuestionErrorTarget } from "../scripts/official-ui-side-question-error.mjs";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";
import { sideQuestionErrorCode, sideQuestionErrorText } from "../build/official-ui/ui/assets/v1/claudex-host-side-question-error.js";

const consumer = "ca2ef848d-DB7vm2Fo.js";
const root = resolveOfficial18Root();
const modules = new Map([sideQuestionErrorTarget, consumer].map(file =>
  [file, fs.readFileSync(path.join(root, "ion-dist/assets/v1", file), "utf8")]));
applyOfficialSideQuestionError(modules);

function callable(file, name, globals) {
  const tree = ts.createSourceFile(file, modules.get(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const fn = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(fn);
  return vm.runInNewContext("(" + fn.getText() + ")", globals);
}

test("side-question stream failures reach the original 18.35363.2 conversation without echoing server data", async () => {
  let response;
  const start = callable(sideQuestionErrorTarget, "o", {
    e: () => ({}), r: () => ({}),
    t: ({ fallbackMessage }) => new Error(fallbackMessage),
    n: (url, request) => {
      assert.equal(url, "/api/organizations/org/chat_conversations/chat/side_question");
      assert.equal(JSON.parse(request.body).parent_message_uuid, "parent");
      return request.onopen(response);
    },
    __claudexSideQuestionErrorCode: sideQuestionErrorCode,
  });
  const state = {
    messagesByConversation: { chat: [] },
    setStatus(id, value) { assert.equal(id, "chat"); this.status = value; },
    setError(id, value) { assert.equal(id, "chat"); this.error = value; },
    appendMessage(id, value) { this.messagesByConversation[id].push(value); },
    popLastIfUser(id) { this.messagesByConversation[id].pop(); },
  };
  const send = callable(consumer, "YH", {
    AbortController,
    vl: { getState: () => state },
    QT: start,
    lt() {},
    e: error => error,
    __claudexSideQuestionErrorText: sideQuestionErrorText,
  });
  for (const [status, message, expected] of [
    [409, "A side-question attachment is unavailable or changed.", /请在新会话中重新添加文件/],
    [409, "The side-question history is too large.", /内容或文件过大/],
    [409, "/private/data.pdf", /^Something went wrong$/],
    [500, "The side-question history is too large.", /^Something went wrong$/],
  ]) {
    response = Response.json({ type: "error", error: { type: "invalid_request_error", message } }, { status });
    const pending = { current: null };
    await send("org", "chat", "parent", "Why?", pending, {
      locale: "zh-Hans", formatMessage: ({ defaultMessage }) => defaultMessage,
    });
    assert.match(state.error, expected);
    assert.equal(state.status, "idle");
    assert.equal(pending.current, null);
    assert.deepEqual(state.messagesByConversation.chat, []);
  }
});

test("a repeated application cannot duplicate the fetcher and consumer imports", () => {
  const copy = new Map(modules);
  assert.throws(() => applyOfficialSideQuestionError(copy), /resolution failed|anchor mismatch/);
  assert.deepEqual(copy, modules);
});

import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { shippedModule } from "./support/official-module.mjs";

const code = shippedModule("cb3390bf7-C3rcxmBe.js").declarations("W", "Fe", "Ie", "Le", "Re");
const request = { _conversationUuid: "chat", _orgUuid: "org" };
function stop(join) {
  const notices = [], cleared = [], completed = [], failures = [];
  const fn = vm.runInNewContext(code + "; W", {
    J9: () => [], N1: (_s, _k, _v, f) => f, N2: (...args) => args.at(-1), N3: (...args) => args.at(-1),
    ne: () => ({ addWarning: message => notices.push(message) }),
    o: encodeURIComponent, d: (path, method, options) => ({ path, method, options }),
    n: (_tag, text) => text, se: "text", oe: descriptor => descriptor.defaultMessage,
    v: Error, le: error => error.handled, ge: id => id === "chat",
    Se: id => cleared.push(id), k: id => completed.push(id),
    _: (_error, metadata) => failures.push(metadata),
  });
  return { ...fn(join), notices, cleared, completed, failures };
}

test("joining sends Stop with its original route and settles the correct conversation", () => {
  const { method, path, options, completed, cleared } = stop(true);
  assert.equal(method, "POST");
  assert.equal(path(request), "/api/organizations/org/chat_conversations/chat/stop_response?via=join");
  assert.equal(options.transformVariables(request), null);
  options.onSuccess({}, request);
  options.onSettled(null, null, request);
  assert.deepEqual(completed, ["chat"]);
  assert.deepEqual(cleared, ["chat"]);
});

test("a refused joined Stop warns once and clears pending state, without claiming success", () => {
  const { options, notices, cleared, completed } = stop(true);
  options.onError(new Error("offline"), request);
  options.onError(Object.assign(new Error(), { handled: true }), request);
  options.onSettled(null, new Error(), request);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /stop the response/);
  assert.deepEqual(cleared, ["chat"]);
  assert.deepEqual(completed, []);
  assert.equal(options.retry(0, Object.assign(new Error(), { statusCode: 404 })), false);
  assert.equal(options.retry(2, new Error()), false);
});

test("direct Stop preserves its completion request id and reports failures to the local handler", () => {
  const { path, options, notices, failures } = stop(false);
  assert.equal(path(request), "/api/organizations/org/chat_conversations/chat/stop_response");
  const payload = options.transformVariables({ ...request, completion_request_id: "active" });
  assert.deepEqual({ ...payload }, { completion_request_id: "active" });
  options.onError(new Error("refused"), request);
  assert.deepEqual(notices, []);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].conversationUuid, "chat");
});

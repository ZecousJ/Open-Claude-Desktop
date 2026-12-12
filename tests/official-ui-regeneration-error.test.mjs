import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import vm from "node:vm";
import test from "node:test";
import { shippedModule } from "./support/official-module.mjs";
import { regenerationErrorTarget } from "../scripts/official-ui-regeneration-error.mjs";

const code = shippedModule(regenerationErrorTarget).declarations("Tb");
const merge = vm.runInNewContext(code + "; Tb", {
  wb: new WeakMap(), Xe: () => false, ia: isDeepStrictEqual, Ad: () => undefined,
});
const failed = {
  uuid: "pending", sendFailed: true, sendRejected: true,
  sendFailedCode: "completion_outcome_unknown", sendFailedNoRetry: true,
};
const state = { messageByUuid: { pending: failed } };

test("a transcript refresh retains the failed row and its retry eligibility until acknowledged", () => {
  const refreshed = merge(state, { uuid: "pending", content: ["edited"] });
  assert.equal(refreshed.sendFailed, true);
  assert.equal(refreshed.sendFailedCode, failed.sendFailedCode);
  assert.equal(refreshed.sendFailedNoRetry, true);
  assert.equal(refreshed.sendRejected, true);
  const confirmed = merge(state, { uuid: "pending", sendFailed: false });
  assert.equal(confirmed.sendFailed, false);
  assert.equal(confirmed.sendFailedNoRetry, undefined);
  assert.equal(merge(state, { uuid: "foreign" }).sendFailed, undefined);
});

test("an empty retry placeholder keeps the streamed answer until the replacement arrives", () => {
  const uuid = "new-assistant-message-uuid-retry";
  const partial = { uuid, content: ["partial"], stop_reason: "interrupted", cards: ["notice"] };
  const store = { messageByUuid: { [uuid]: partial } };
  const next = merge(store, { uuid, content: [] });
  assert.deepEqual(next.content, ["partial"]);
  assert.deepEqual(next.cards, ["notice"]);
  assert.equal(next.stop_reason, "interrupted");
  assert.deepEqual(merge(store, { uuid, content: ["replacement"] }).content, ["replacement"]);
});

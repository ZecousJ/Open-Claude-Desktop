import assert from "node:assert/strict";
import vm from "node:vm";
import test from "node:test";
import { chatQueueModule } from "../scripts/official-ui-chat-queue.mjs";
import { shippedModule } from "./support/official-module.mjs";

const { queues, held } = vm.runInNewContext(shippedModule(chatQueueModule).declarations("Uj", "Wj") +
  "\n({queues:Uj,held:Wj})");
const chat = { frontendQueueEnabled: true, isSessionConversation: false,
  isAgentMode: false, isExternalConversation: false };

test("the official composer queues regular Chat and leaves session and agent input to their transports", () => {
  assert.equal(queues(chat), true);
  for (const change of [{ frontendQueueEnabled: false }, { isSessionConversation: true },
    { isAgentMode: true }, { isExternalConversation: true }])
    assert.equal(queues({ ...chat, ...change }), false);
});

test("Chat does not send past pending folder grants or a draining queue", () => {
  const grant = { ...chat, pressCarriesFolders: true, queuedGrantInFlight: true };
  assert.equal(held(grant), true);
  assert.equal(!!held({ ...grant, queuedGrantInFlight: false }), false);
  assert.equal(held({ ...chat, drainArmed: true }), true);
  assert.equal(held({ ...chat, wouldPassQueued: true }), true);
  assert.equal(held({ ...chat, folderPickInFlight: true, pressCarriesFolders: true, isExternalConversation: true }), true);
  assert.equal(held({ ...grant, isAgentMode: true }), false);
  assert.equal(held({ ...grant, isSessionConversation: true }), false);
});

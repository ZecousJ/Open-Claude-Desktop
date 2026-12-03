import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { SendInput } from "../../electron/engine/new-conversation";
import { Engine } from "../../electron/engine/engine";
import { storeAttachment } from "../../electron/engine/composer-files";
import { Store } from "../../electron/store/store";
import { Outbox } from "../../electron/ssh/outbox";
import { openPolicy } from "../../shared/client-policy";
import type { Conversation } from "../../shared/types";

function fixture(t: test.TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-file-engine-"));
  const store = new Store(root);
  const engine = new Engine(store, "unused", () => "", () => {});
  engine.policy = () => openPolicy;
  t.after(() => {
    store.flush();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const file = storeAttachment(path.join(root, "attachments"), "model.step", Buffer.from([0, 255, 1]), openPolicy, false, "session");
  return { root, store, engine, file };
}

const input = (file: ReturnType<typeof storeAttachment>): SendInput => ({
  mode: "code",
  providerId: "unavailable",
  model: "unavailable",
  text: "Inspect",
  attachments: [file],
});

test("Code rejects an attachment path substituted after its bytes were selected", async t => {
  const { root, engine, file } = fixture(t);
  const outside = path.join(root, "outside.step");
  fs.writeFileSync(outside, Buffer.from([0, 255, 1]));
  await assert.rejects(engine.send(input({ ...file, path: outside })), /no longer matches/);
});

test("a Code-staged generic file cannot be sent as Chat", async t => {
  const { engine, file } = fixture(t);
  await assert.rejects(engine.send({ ...input(file), mode: "chat" }), /cannot receive original files/);
});

test("SSH without a file transfer channel rejects the send before creating an outbox entry or conversation", async t => {
  const { root, store, file } = fixture(t);
  const outbox = new Outbox(root);
  const engine = new Engine(store, "unused", () => "", () => {}, undefined, undefined, undefined, undefined, undefined, {
    environment: { kind: "ssh", hostId: "host" }, outbox,
  });
  engine.policy = () => openPolicy;
  await assert.rejects(engine.send({ ...input(file), environment: { kind: "ssh", hostId: "host" } }), /cannot receive original files/);
  assert.equal(outbox.list().length, 0);
  assert.equal(store.conversations.length, 0);
});

test("stored Chat policy applies to text staged under the larger Code file limit", t => {
  const { root, store, engine } = fixture(t);
  const conversation: Conversation = {
    id: "chat", mode: "chat", title: "Chat", providerId: "p", model: "m",
    turns: [], pinned: false, archived: false, createdAt: 1, updatedAt: 1,
  };
  store.conversations = [conversation];
  const large = storeAttachment(path.join(root, "attachments"), "notes.txt", Buffer.alloc(3 * 1024 * 1024, 65), openPolicy, false, "session");
  assert.throws(() => engine.assertPolicy({ ...input(large), conversationId: conversation.id }), /2 MB limit/);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { storeAttachment } from "../../electron/engine/composer-files";
import { turnInput } from "../../electron/engine/engine-support";
import { stageRemoteCodeAttachments } from "../../electron/engine/remote-code-attachments";
import { CodexRPC } from "../../electron/engine/rpc";
import { resolveRuntime } from "../../electron/engine/runtime";
import { openPolicy } from "../../shared/client-policy";
import { Outbox, newOutboxId } from "../../electron/ssh/outbox";

test("remote Code stages owned binary originals through the bundled app-server filesystem API", async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "code-remote-transfer-")));
  const profile = path.join(root, "desktop-account"), host = path.join(root, "host");
  fs.mkdirSync(profile, { recursive: true });
  fs.mkdirSync(host, { recursive: true });
  fs.mkdirSync(path.join(host, "codex-home"));
  const rpc = new CodexRPC();
  t.after(async () => { await rpc.stop(); fs.rmSync(root, { recursive: true, force: true }); });
  await rpc.start(resolveRuntime(), ["app-server", "--listen", "stdio://"], {
    ...process.env, CODEX_HOME: path.join(host, "codex-home"),
  });
  const bytes = Buffer.from([0, 255, 128, 65, 0, 13, 10]);
  const files = ["drawing.dwg", "LICENSE", "binary.txt"].map(name =>
    storeAttachment(path.join(profile, "attachments"), name, bytes, openPolicy, false, "session"));
  const directory = path.join(host, "private-runtime", "attachments");
  const input = { storeRoot: profile, conversationId: "synthetic-conversation", attachments: files, policy: openPolicy,
    directory, rpc, current: () => true };
  const paths = await stageRemoteCodeAttachments(input);
  assert.equal(paths.size, files.length);
  const parts = await turnInput("Inspect", files, { inlineImages: true, toolFilePaths: paths });
  assert.ok(!JSON.stringify(parts).includes(profile));
  for (const file of files) {
    const remote = paths.get(file.id);
    assert.ok(remote);
    assert.ok(remote.startsWith(directory + path.sep));
    assert.notEqual(remote, file.path);
    assert.ok(JSON.stringify(parts).includes(remote));
    const read = await rpc.call("fs/readFile", { path: remote });
    assert.deepEqual(Buffer.from(read.dataBase64, "base64"), bytes);
    assert.deepEqual(fs.readFileSync(file.path), bytes);
  }
  const replay = await stageRemoteCodeAttachments(input);
  assert.notEqual(replay.get(files[0].id), paths.get(files[0].id));
  const first = await rpc.call("fs/readFile", { path: paths.get(files[0].id) });
  assert.deepEqual(Buffer.from(first.dataBase64, "base64"), bytes);
  const other = await stageRemoteCodeAttachments({ ...input, conversationId: "other-conversation" });
  assert.notEqual(other.get(files[0].id), replay.get(files[0].id));
  const external = path.join(root, "classic.txt");
  fs.writeFileSync(external, "Classic selected text");
  const classic = { id: "classic-selection", name: "classic.txt", path: external, size: fs.statSync(external).size, kind: "text" as const };
  const classicPaths = await stageRemoteCodeAttachments({ ...input, attachments: [classic] });
  const classicInput = await turnInput("Inspect", [classic], { toolFilePaths: classicPaths, inlineImages: true });
  assert.match(JSON.stringify(classicInput), /Classic selected text/);
  assert.ok(!JSON.stringify(classicInput).includes(external));
  let partial: string | undefined, removed: string | undefined;
  await assert.rejects(stageRemoteCodeAttachments({ ...input, rpc: {
    async call(method, params) {
      if (method === "fs/createDirectory") partial = params.path;
      if (method === "fs/writeFile") throw Error("Synthetic write failure");
      if (method === "fs/remove") removed = params.path;
      return rpc.call(method, params);
    },
  } }), /Synthetic write failure/);
  assert.ok(partial && removed && partial.startsWith(removed + path.sep));
  assert.notEqual(removed, directory);
  assert.equal(fs.existsSync(removed), false);
  assert.deepEqual(Buffer.from((await rpc.call("fs/readFile", { path: paths.get(files[0].id) })).dataBase64, "base64"), bytes);
  const largeBytes = Buffer.alloc(30 * 1024 * 1024, 0x8f);
  const large = storeAttachment(path.join(profile, "attachments"), "limit.bin", largeBytes, openPolicy, false, "session");
  const largePaths = await stageRemoteCodeAttachments({ ...input, attachments: [large] });
  const largeRead = await rpc.call("fs/readFile", { path: largePaths.get(large.id) });
  assert.deepEqual(Buffer.from(largeRead.dataBase64, "base64"), largeBytes);
  await assert.rejects(stageRemoteCodeAttachments({ ...input, current: () => false }), /session changed/);
  await assert.rejects(stageRemoteCodeAttachments({ ...input, policy: { ...openPolicy,
    attachments: { ...openPolicy.attachments, codeTypes: [] } } }), /administrator/);
  const unselected = path.join(root, "unselected.bin");
  fs.writeFileSync(unselected, bytes);
  await assert.rejects(stageRemoteCodeAttachments({ ...input, attachments: [{ ...files[0], path: unselected }] }), /no longer matches/);
  fs.writeFileSync(files[0].path, Buffer.from("different size"));
  await assert.rejects(stageRemoteCodeAttachments(input), /no longer matches/);
});

test("SSH outbox retains generic originals across restart", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "code-file-outbox-"));
  try {
    const file = storeAttachment(path.join(root, "attachments"), "drawing.dwg", Buffer.from([0, 255]), openPolicy, false, "session");
    const id = newOutboxId();
    new Outbox(root).put({ id, conversationId: "synthetic-conversation", hostId: "synthetic-host", text: "Inspect",
      attachments: [file], mode: "code", providerId: "fixture", model: "fixture", createdAt: 1 });
    assert.deepEqual(new Outbox(root).get(id)?.attachments, [file]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

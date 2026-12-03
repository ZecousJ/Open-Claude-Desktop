import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Readable } from "node:stream";
import { storeAttachment } from "../../electron/engine/composer-files";
import { turnInput } from "../../electron/engine/engine-support";
import { filesRoute } from "../../electron/official-ui/api/files";
import { organizationUuid, type AdapterContext } from "../../electron/official-ui/api/context";
import { inAdapterScope, newAdapterScope } from "../../electron/official-ui/api/scope";
import { resolveUploads } from "../../runner/src/attachments";
import { queuedCodeAttachment, readCodeQueue, writeCodeQueue } from "../../runner/src/official-code-queue";
import { chatSandboxSpec } from "../../runner/src/sandbox/sandbox-setup";
import { openPolicy } from "../../shared/client-policy";
import type { Attachment, Conversation } from "../../shared/types";

test("Web Code uploads preserve binary files through queue recovery and mounted tool paths", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "runner-code-files-"));
  t.after(async () => {
    await new Promise(resolve => setTimeout(resolve, 550));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const owner = "synthetic-code-owner", identity = {};
  const scope = newAdapterScope(owner);
  const selected = new Map<string, Attachment>();
  const ctx: AdapterContext = {
    account: () => ({ id: owner }), sessionIdentity: () => identity,
    stateDirectory: () => root, isCurrent: () => true,
    officialCodeUpload: true, readOnly: true,
    call: async (method, name, data, options) => {
      assert.equal(method, "addAttachmentData");
      assert.equal(typeof name, "string");
      assert.ok(data instanceof Uint8Array);
      assert.deepEqual(options, { surface: "code" });
      const file = storeAttachment(path.join(root, "attachments"), String(name), data, openPolicy, false, "session");
      selected.set(file.id, file);
      return file;
    },
  } as AdapterContext;
  const bytes = Buffer.from([0, 255, 128, 65, 0, 13, 10]);
  for (const name of ["drawing.dwg", "LICENSE", "binary.txt", "locked.pdf"]) {
    const boundary = "synthetic-boundary";
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
      bytes, Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const [resolved] = await resolveUploads([{ $upload: "synthetic-upload" }], async () => body);
    assert.ok(resolved instanceof Uint8Array);
    const request = Object.assign(Readable.from([resolved]), {
      method: "POST", url: `/api/${organizationUuid(owner)}/upload?store_as_is=true`,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    });
    let status = 0, response = "";
    await inAdapterScope(scope, () => filesRoute(request as never, {
      writeHead(value: number) { status = value; },
      end(value: string) { response = value; },
    } as never, `/api/${organizationUuid(owner)}/upload`, ctx));
    assert.equal(status, 200, response);
    const result = JSON.parse(response);
    const file = selected.get(result.file_uuid);
    assert.ok(file);
    assert.deepEqual(fs.readFileSync(file.path), bytes);
    const conversation: Conversation = {
      id: randomUUID(), mode: "code", title: "Synthetic", model: "fixture", providerId: "fixture",
      createdAt: 1, updatedAt: 1, pinned: false, archived: false, turns: [],
    };
    writeCodeQueue(root, owner, conversation, [{
      eventId: randomUUID(), hash: "0".repeat(64), text: "Inspect", priority: "next", createdAt: 1,
      state: "held", attachments: [file],
    }]);
    const [saved] = readCodeQueue(root, owner, conversation);
    const recovered = queuedCodeAttachment(root, saved.attachments[0]);
    assert.deepEqual(recovered, {
      id: file.id, name: file.name, path: file.path, size: file.size, kind: file.kind,
    });
    const parts = await turnInput("", [recovered], { localFilePaths: true });
    assert.ok(parts[0].text.includes(JSON.stringify(file.path)));
    assert.ok(!parts[0].text.includes("<attached_file"));
    assert.deepEqual(fs.readFileSync(file.path), bytes);
  }
  const folder = path.join(root, "attachments");
  const spec = chatSandboxSpec({ userId: 7, storeRoot: root, stateRoot: path.join(root, "sandbox-state"), codexBinary: "/bin/false", readOnly: [folder] });
  assert.ok(spec.mounts.some(mount => mount.host === folder && !mount.writable && mount.sandbox === undefined));
});

import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerOfficialAttachmentHandlers } from "../electron/ipc/official-attachments";
import { resolveOwnedCodeAttachment } from "../electron/engine/composer-files";
import { storeCodeAttachments } from "../electron/official-ui/native/code-attachments";
import { openPolicy, type ClientPolicy } from "../shared/client-policy";
import { attachmentRefusal } from "../shared/client-policy-rules";
import {
  parseOperatorPolicy,
  resolveClientPolicy,
} from "../server/operator-policy";

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "code-generic-storage-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let policy: ClientPolicy = openPolicy;
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const selectedAttachments = new Map();
  registerOfficialAttachmentHandlers((name, fn) => handlers.set(name, fn), {
    store: { root },
    policy: () => policy,
    selectedAttachments,
  } as never);
  return {
    root,
    selectedAttachments,
    restrict: (next: ClientPolicy) => {
      policy = next;
    },
    call: async (name: string, ...args: unknown[]) =>
      handlers.get(name)!(...args),
  };
}

test("Code stores unknown formats and extensionless binary files unchanged and restores owned references", async (t) => {
  const f = fixture(t);
  const bytes = Buffer.from([0, 255, 42, 128, 0]);
  const names = ["figure.svg", "drawing.dwg", "bundle.custom", "LICENSE"];
  const files = await storeCodeAttachments(
    f.call,
    [],
    names.map((name) => ({ name, base64: bytes.toString("base64") })),
  );
  assert.equal(files.length, names.length);
  files.forEach((file, i) => {
    assert.equal(file.name, names[i]);
    assert.equal(file.kind, "file");
    assert.deepEqual(fs.readFileSync(file.path), bytes);
    assert.equal(
      resolveOwnedCodeAttachment(f.root, file, openPolicy).path,
      fs.realpathSync(file.path),
    );
    assert.throws(
      () =>
        resolveOwnedCodeAttachment(
          f.root,
          { ...file, path: fs.realpathSync(f.root) },
          openPolicy,
        ),
      /no longer matches/,
    );
  });
  f.selectedAttachments.clear();
  const restored = await f.call(
    "officialRestoreCodeAttachments",
    files.map((file) => file.id),
    { surface: "code" },
  );
  assert.deepEqual(
    restored,
    files.map((file) => ({ ...file, path: fs.realpathSync(file.path) })),
  );
  assert.equal(f.selectedAttachments.size, files.length);
  await assert.rejects(
    f.call("officialRestoreCodeAttachments", [files[0].id]),
    /can’t be attached/,
  );
});

test("Code default preserves chat restrictions, older service policies and explicit limits", async (t) => {
  const f = fixture(t);
  const file = [{ name: "model.custom", base64: "YQ==" }];
  await assert.rejects(
    storeCodeAttachments(f.call, [], file, undefined, "chat"),
    /can’t be attached/,
  );
  f.restrict({
    ...openPolicy,
    attachments: { maxBytes: null, types: ["png"] },
  });
  await assert.rejects(storeCodeAttachments(f.call, [], file), /administrator/);
  f.restrict({
    ...openPolicy,
    attachments: { maxBytes: 1, types: [], codeTypes: ["custom"] },
  });
  assert.equal((await storeCodeAttachments(f.call, [], file))[0].kind, "file");
  await assert.rejects(
    storeCodeAttachments(
      f.call,
      [],
      [{ name: "model.custom", base64: "YWE=" }],
    ),
    /limit/,
  );
  assert.equal(
    attachmentRefusal("binary.txt", 3 * 1024 * 1024, openPolicy, "session"),
    undefined,
  );
  assert.match(
    attachmentRefusal("binary.txt", 3 * 1024 * 1024, openPolicy)!,
    /limit/,
  );
  assert.match(
    attachmentRefusal("large.bin", 31 * 1024 * 1024, openPolicy, "session")!,
    /limit/,
  );
});

test("operator Code types can target arbitrary formats while legacy restrictions continue to apply", () => {
  const parsed = parseOperatorPolicy({
    version: 1,
    defaults: {
      attachments: { types: ["png"], codeTypes: [".SVG", "custom", "c++"] },
    },
  });
  const context = {
    accountId: "local",
    platform: "darwin" as const,
    appVersion: "0.0.51",
  };
  const policy = resolveClientPolicy(parsed, context);
  assert.deepEqual(policy.attachments.types, ["png"]);
  assert.deepEqual(policy.attachments.codeTypes, ["svg", "custom", "c++"]);
  assert.equal(attachmentRefusal("art.svg", 1, policy, "session"), undefined);
  assert.equal(attachmentRefusal("file.c++", 1, policy, "session"), undefined);
  assert.match(attachmentRefusal("art.svg", 1, policy)!, /can’t be attached/);
  const restricted = resolveClientPolicy(
    parseOperatorPolicy({
      version: 1,
      defaults: { attachments: { types: [] } },
    }),
    context,
  );
  assert.deepEqual(restricted.attachments.codeTypes, []);
});

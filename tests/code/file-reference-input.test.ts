import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";
import { turnInput } from "../../electron/engine/engine-support";
import { maxTextAttachmentBytes } from "../../electron/engine/attachments";
import type { Attachment } from "../../shared/types";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-file-input-"));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
function attachment(name: string, data: Uint8Array, kind: Attachment["kind"]): Attachment {
  const file = path.join(root, name);
  fs.writeFileSync(file, data);
  return { id: name, name, path: file, size: data.byteLength, kind };
}

for (const name of ["model.step", "firmware.bin", "LICENSE"]) {
  test(`local Code gives tools the original ${name} without decoding its bytes`, async () => {
    const bytes = Buffer.from([0, 255, 128, 65, 0, 13, 10]);
    const file = attachment(name, bytes, "file");
    const [part] = await turnInput("", [file], { localFilePaths: true });
    assert.match(part.text, /Original file available to your tools:/);
    assert.ok(part.text.includes(JSON.stringify(file.path)));
    assert.ok(part.text.includes(JSON.stringify(name)));
    assert.ok(!part.text.includes("<attached_file"));
    assert.deepEqual(fs.readFileSync(file.path), bytes);
  });
}

test("local Code keeps readable text inline with the original tool path", async () => {
  const file = attachment("source.ts", Buffer.from("export const answer = 42;\n"), "text");
  const [part] = await turnInput("Review this", [file], { localFilePaths: true }).then(parts => parts.slice(1));
  assert.ok(part.text.includes(JSON.stringify(file.path)));
  assert.match(part.text, /<attached_file name="source.ts">\nexport const answer = 42;/);
});

test("local Code preserves document context and its original tool path", async () => {
  const zip = new JSZip();
  zip.file("ppt/slides/slide1.xml", '<p:sld xmlns:a="a" xmlns:p="p"><a:p><a:r><a:t>File analysis</a:t></a:r></a:p></p:sld>');
  const file = attachment("slides.pptx", await zip.generateAsync({ type: "nodebuffer" }), "document");
  const [part] = await turnInput("", [file], { localFilePaths: true });
  assert.ok(part.text.includes(JSON.stringify(file.path)));
  assert.match(part.text, /## Slide 1\nFile analysis/);
});

for (const name of ["locked.pdf", "coff.obj", "damaged.stl"]) {
  test(`local Code leaves ${name} available when text extraction is unavailable`, async () => {
    const file = attachment(name, Buffer.from([0, 255, 1, 2, 3]), "document");
    const [part] = await turnInput("", [file], { localFilePaths: true });
    assert.ok(part.text.includes(JSON.stringify(file.path)));
    assert.ok(!part.text.includes("<attached_file"));
    assert.ok(!part.text.includes("\ufffd"));
  });
}

for (const [name, bytes] of [
  ["invalid.txt", Buffer.from([255, 254, 0, 10])],
  ["binary.txt", Buffer.from("binary\0payload")],
  ["large.txt", Buffer.alloc(maxTextAttachmentBytes + 1, 65)],
] satisfies Array<[string, Buffer]>) {
  test(`local Code references ${name} without placing binary or excessive text into context`, async () => {
    const file = attachment(name, bytes, "text");
    const [part] = await turnInput("", [file], { localFilePaths: true });
    assert.ok(part.text.includes(JSON.stringify(file.path)));
    assert.ok(!part.text.includes("<attached_file"));
    assert.ok(!part.text.includes("\ufffd"));
    assert.ok(part.text.length < 1000);
    assert.deepEqual(fs.readFileSync(file.path), bytes);
  });
}

test("remote input refuses unavailable generic file transfer without emitting a local path", async () => {
  const file = attachment("remote.step", Buffer.from([0, 255, 1]), "file");
  await assert.rejects(turnInput("Review", [file], { inlineImages: true }), error => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /cannot receive original files/);
    assert.ok(!error.message.includes(root));
    return true;
  });
});

test("remote mesh context contains geometry without this computer's original path", async () => {
  const file = attachment("triangle.obj", Buffer.from("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"), "document");
  const [part] = await turnInput("", [file], { inlineImages: true });
  assert.match(part.text, /3D model/);
  assert.match(part.text, /1/);
  assert.ok(!part.text.includes(root));
});

test("ordinary chat document and text errors keep their existing refusal", async () => {
  const large = attachment("chat-large.txt", Buffer.alloc(maxTextAttachmentBytes + 1), "text");
  await assert.rejects(turnInput("", [large]), /larger than 2 MB/);
  const broken = attachment("chat-broken.pptx", Buffer.from("not a zip"), "document");
  await assert.rejects(turnInput("", [broken]), /couldn't be read/);
});

test("a missing or oversized original is refused before a tool path is emitted", async () => {
  const file = attachment("gone.bin", Buffer.from([1]), "file");
  fs.unlinkSync(file.path);
  await assert.rejects(turnInput("", [file], { localFilePaths: true }), /ENOENT/);
  const large = attachment("oversized.pdf", Buffer.from([1]), "document");
  fs.truncateSync(large.path, 30 * 1024 * 1024 + 1);
  await assert.rejects(turnInput("", [large], { localFilePaths: true }), /larger than 30 MB/);
});

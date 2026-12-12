import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  captureOutputFiles,
  codeOutputTypes,
} from "../../electron/artifacts/generated-files";
import { GeneratedBlobs } from "../../electron/artifacts/generated-blobs";

test("files a command wrote during the turn are handed over; scripts, hidden folders and known files are not", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-outputs-"));
  try {
    const cwd = path.join(root, "workspace");
    fs.mkdirSync(path.join(cwd, ".cache"), { recursive: true });
    fs.mkdirSync(path.join(cwd, "node_modules"), { recursive: true });
    const old = path.join(cwd, "old.csv");
    fs.writeFileSync(old, "a,b\n");
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(old, past, past);
    const since = Date.now() - 1000;
    fs.writeFileSync(
      path.join(cwd, "adventure.xlsx"),
      Buffer.from("PK\u0003\u0004 xlsx"),
    );
    fs.writeFileSync(path.join(cwd, "make.py"), "print(1)\n");
    fs.writeFileSync(path.join(cwd, ".cache", "hidden.csv"), "x\n");
    fs.writeFileSync(path.join(cwd, "node_modules", "lib.json"), "{}");
    fs.writeFileSync(path.join(cwd, "notes.md"), "# Notes\n");
    const known = new Set([path.resolve(cwd, "notes.md")]);
    const blobs = new GeneratedBlobs(path.join(root, "profile"));
    const files = captureOutputFiles(cwd, since, known, blobs, "outputs-t1");
    assert.deepEqual(
      files.map((file) => file.name),
      ["adventure.xlsx"],
    );
    assert.equal(files[0].id, "outputs-t1:0");
    assert.equal(files[0].operation, "create");
    assert.equal(files[0].state, "ready");
    assert.equal(files[0].blob, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// A Code turn hands over the documents it made, not its pages or data
// (owner, 2026-10-08: a Word report written by a script had no card).
test("a Code turn hands over only documents", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-outputs-"));
  try {
    const cwd = path.join(root, "repo");
    fs.mkdirSync(cwd, { recursive: true });
    const since = Date.now() - 1000;
    fs.writeFileSync(
      path.join(cwd, "report.docx"),
      Buffer.from("PK\u0003\u0004"),
    );
    fs.writeFileSync(path.join(cwd, "report.html"), "<p>x</p>");
    fs.writeFileSync(path.join(cwd, "data.json"), "{}");
    fs.writeFileSync(path.join(cwd, "make.py"), "print(1)\n");
    const files = captureOutputFiles(
      cwd,
      since,
      new Set(),
      undefined,
      "outputs-t2",
      codeOutputTypes,
    );
    assert.deepEqual(
      files.map((file) => file.name),
      ["report.docx"],
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("captureOutputFiles skips isolated session subdirectories under the shared workspace", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-outputs-"));
  try {
    const workspace = path.join(root, "workspace");
    const sessionDir = path.join(workspace, "sessions", "conv-a");
    fs.mkdirSync(sessionDir, { recursive: true });
    const since = Date.now() - 1000;
    fs.writeFileSync(path.join(workspace, "own.png"), Buffer.from([137, 80, 78, 71]));
    fs.writeFileSync(path.join(sessionDir, "other.png"), Buffer.from([137, 80, 78, 71]));
    const files = captureOutputFiles(
      workspace,
      since,
      new Set(),
      undefined,
      "outputs-t3",
      undefined,
      new Set([path.resolve(workspace, "sessions")]),
    );
    assert.deepEqual(
      files.map((file) => file.name),
      ["own.png"],
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("recordOutputFiles skips pure text turns, excludes other conversations' files, and skips workspace/sessions", async () => {
  const { recordOutputFiles } = await import("../../electron/engine/engine-events");
  const { sendCwd } = await import("../../electron/engine/engine-guards");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-outputs-"));
  try {
    const workspace = path.join(root, "workspace");
    const otherSession = path.join(workspace, "sessions", "conv-b");
    fs.mkdirSync(otherSession, { recursive: true });
    const now = Date.now();
    const sharedFile = path.join(workspace, "from-other.png");
    const ownFile = path.join(workspace, "from-self.png");
    const isolatedFile = path.join(otherSession, "isolated.png");
    fs.writeFileSync(sharedFile, Buffer.from([137, 80, 78, 71]));
    fs.writeFileSync(ownFile, Buffer.from([137, 80, 78, 71]));
    fs.writeFileSync(isolatedFile, Buffer.from([137, 80, 78, 71]));

    const otherConversation = {
      id: "conv-b",
      mode: "cowork",
      cwd: workspace,
      updatedAt: now,
      turns: [
        {
          id: "turn-b",
          createdAt: now - 500,
          items: [
            {
              id: "outputs-turn-b",
              type: "outputFiles",
              generatedFiles: [{ path: sharedFile, capturedAt: now }],
            },
          ],
        },
      ],
    };
    const conversation = {
      id: "conv-a",
      mode: "cowork",
      cwd: workspace,
      updatedAt: now,
      turns: [],
    };
    const fakeEngine = {
      spaceRoot: root,
      launcher: undefined,
      blobs: undefined,
      store: {
        conversations: [otherConversation, conversation],
        conversation: (id: string) =>
          id === "conv-a"
            ? { id: "conv-a", mode: "chat", cwd: otherSession }
            : undefined,
      },
    };

    // Pure text turn must never scan cwd and steal unrelated files.
    const textTurn = {
      id: "turn-text",
      createdAt: now - 500,
      items: [{ id: "m1", type: "agentMessage", text: "hi", status: "completed" }],
    };
    recordOutputFiles.call(fakeEngine as any, conversation as any, textTurn as any);
    assert.equal(
      textTurn.items.some((item) => item.type === "outputFiles"),
      false,
    );

    // Command turn captures only its own file, skipping conv-b's captured file and workspace/sessions.
    const cmdTurn = {
      id: "turn-cmd",
      createdAt: now - 500,
      items: [{ id: "c1", type: "commandExecution", status: "completed" }],
    };
    recordOutputFiles.call(fakeEngine as any, conversation as any, cmdTurn as any);
    const out = cmdTurn.items.find((item) => item.type === "outputFiles") as any;
    assert.ok(out);
    assert.deepEqual(
      out.generatedFiles.map((file: any) => file.name),
      ["from-self.png"],
    );

    // Existing chat/cowork conversations retain their isolated cwd on subsequent sends.
    assert.equal(
      sendCwd.call(fakeEngine as any, {
        conversationId: "conv-a",
        mode: "chat",
        prompt: "next",
      } as any),
      otherSession,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

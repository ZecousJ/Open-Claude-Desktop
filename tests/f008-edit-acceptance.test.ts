/** Actual API/codec/original failure methods. Synthetic data; no provider or SDK execution. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  createActionRpc,
  PERFORM_ACTION_PATH,
} from "../electron/official-ui/api/actions";
import {
  loadRegistry,
  deepCreate,
  conversationUpdate,
} from "../electron/official-ui/api/timeline";
import {
  newAdapterScope,
  inAdapterScope,
} from "../electron/official-ui/api/scope";
import {
  conversationAliases,
  conversationRestMessages,
} from "../electron/official-ui/api/conversations";
import { Store } from "../electron/store/store";
import { registerConversationTurnHandlers } from "../electron/ipc/conversation-turn-handlers";
import {
  editPrompt,
  selectChatLeaf,
  selectPromptVersion,
  selectReplyVersion,
} from "../electron/engine/engine-send";
import { branchFrom } from "../electron/engine/engine-turn-setup";
const registry = loadRegistry(
    "build/official-ui/data/conversation-protocol.json",
  ),
  input = registry.getMessage(
    "anthropic.bard.api.v1alpha.PerformActionRequest",
  )!,
  output = registry.getMessage(
    "anthropic.bard.api.v1alpha.PerformActionResponse",
  )!,
  mark = { sessionId: "f008-self", version: 1n };
function fixture(options: any = {}) {
  const identity = {},
    calls: any[] = [];
  const c: any = {
      id: "c",
      mode: "chat",
      providerId: "p",
      model: "m",
      createdAt: 1,
      updatedAt: 1,
      turns: ["first", "later"].map((id, i) => ({
        id,
        prompt: "Synthetic " + id,
        attachments: [],
        items: [],
        status: "completed",
        createdAt: i + 1,
      })),
    },
    scope = newAdapterScope("f008-self");
  const ctx: any = {
    account: () => ({ id: "f008-self" }),
    sessionIdentity: () => identity,
    isCurrent: () => true,
    settings: () => ({
      providers: [{ id: "p", backend: "sub2api", model: "m" }],
    }),
    modelCatalog: () => [],
    loadConversation: async () => {
      if (options.readFailure) throw Error("Synthetic read failure");
      return options.missing ? undefined : c;
    },
    call: async (name: string, ...args: any[]) => {
      calls.push([name, ...args]);
      if (options.fail) throw Error("Synthetic host rejection");
      if (options.unconfirmed) return;
      return { ...c, turns: [...c.turns, { ...c.turns[0], id: "new-turn" }] };
    },
    log() {},
  };
  inAdapterScope(scope, () => {
    conversationAliases.restore("page", "c");
    conversationUpdate(c, false);
  });
  return { ctx, scope, c, calls };
}
async function invoke(f: any, value: any, options: any = {}) {
  const req: any = Readable.from([
    Buffer.from(
      toBinary(
        input,
        deepCreate(input, {
          header: {
            conversationId: "page",
            existingOnly: true,
            ...(options.noMark ? {} : { mutationId: mark }),
          },
          action: {
            case: options.action ?? "sendMessage",
            value: options.action
              ? value
              : {
                  messageId: "new-human",
                  assistantMessageId: "new-assistant",
                  ...value,
                },
          },
        }),
      ),
    ),
  ]);
  req.method = "POST";
  req.headers = { "content-type": "application/proto" };
  let body: Buffer | undefined;
  const res: any = {
    writeHead(status: number) {
      assert.equal(status, 200);
    },
    end(b: Buffer) {
      body = Buffer.from(b);
    },
  };
  await inAdapterScope(f.scope, () =>
    createActionRpc(f.ctx, registry)(req, res, PERFORM_ACTION_PATH),
  );
  return (fromBinary(output, body!) as any).ack;
}
test("first and earlier edit refusals retain the caller’s mutation and message identifiers", async () => {
  for (const parent of ["", "first:assistant"])
    for (const kind of ["empty", "host", "unknown"]) {
      const f = fixture({
          fail: kind === "host",
          unconfirmed: kind === "unknown",
        }),
        ack = await invoke(f, {
          parentMessageId: parent,
          text: kind === "empty" ? "" : "Edited 中文",
        });
      assert.equal(ack.outcome.case, "error");
      assert.equal(ack.outcome.value.action, "send_message");
      assert.equal(ack.outcome.value.messageId, "new-human");
      assert.equal(ack.outcome.value.error.retryable, false);
      assert.equal(ack.highWaterMark.sessionId, mark.sessionId);
      assert.equal(ack.highWaterMark.version, mark.version);
      assert.equal(f.calls.length, kind === "empty" ? 0 : 1);
      if (kind !== "empty") assert.equal(f.calls[0][0], "editPrompt");
      if (kind === "unknown")
        assert.match(
          ack.outcome.value.error.displayMessage,
          /could not be confirmed.*Reopen/,
        );
    }
});
test("append refusals retain published receipt association while unresolved edits and legacy retries remain unchanged", async () => {
  for (const value of [
    { text: "append" },
    { parentMessageId: "later:assistant", text: "followup" },
  ]) {
    const f = fixture({ fail: true }),
      ack = await invoke(f, value);
    assert.equal(ack.outcome.case, "error");
    assert.equal(ack.highWaterMark.sessionId, mark.sessionId);
    assert.equal(ack.highWaterMark.version, mark.version);
    assert.equal(ack.outcome.value.action, "send_message");
    assert.equal(ack.outcome.value.messageId, "new-human");
    assert.equal(ack.outcome.value.error.retryable, false);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0][0], "send");
  }
  for (const value of [
    { parentMessageId: "first:user", inputMode: 2 },
    { parentMessageId: "unknown", text: "edit" },
    { parentMessageId: "first:user", text: "edit" },
  ]) {
    const f = fixture({ fail: true }),
      ack = await invoke(f, value);
    assert.equal(ack.outcome.case, "error");
    assert.equal(ack.highWaterMark, undefined);
    assert.equal(ack.outcome.value.action, "sendMessage");
    assert.equal(ack.outcome.value.messageId, "");
  }
  for (const options of [{ missing: true }, { readFailure: true }]) {
    const f = fixture(options),
      ack = await invoke(f, { parentMessageId: "", text: "edit" });
    assert.equal(ack.highWaterMark, undefined);
    assert.equal(ack.outcome.value.action, "sendMessage");
    assert.equal(f.calls.length, 0);
  }
});
test("no mutation mark is invented and successful edit/append ACKs remain unchanged", async () => {
  const f = fixture({ fail: true }),
    ack = await invoke(
      f,
      { parentMessageId: "", text: "edit" },
      { noMark: true },
    );
  assert.equal(ack.highWaterMark, undefined);
  assert.equal(ack.outcome.value.messageId, "new-human");
  for (const value of [
    { parentMessageId: "", text: "edit" },
    { parentMessageId: "first:assistant", text: "edit later" },
    { parentMessageId: "later:assistant", text: "followup" },
  ]) {
    const g = fixture(),
      ok = await invoke(g, value);
    assert.equal(ok.outcome.case, "applied");
    assert.equal(ok.highWaterMark.sessionId, mark.sessionId);
    assert.equal(ok.highWaterMark.version, mark.version);
    assert.equal(
      g.calls[0][0],
      value.parentMessageId === "later:assistant" ? "send" : "editPrompt",
    );
  }
});
test("PerformAction resolves edits and follow-ups across manual compaction", async () => {
  for (const [parentMessageId, expected] of [
    ["first:assistant", "editPrompt"],
    ["later:assistant", "send"],
  ]) {
    const f = fixture();
    const compact = (id: string) => ({ id, compaction: "manual", prompt: "", status: "completed", items: [], attachments: [], createdAt: 2 });
    f.c.turns.splice(1, 0, compact("middle"));
    f.c.turns.push(compact("last"));
    inAdapterScope(f.scope, () => conversationUpdate(f.c, false));
    const result = await invoke(f, { parentMessageId, text: "Continue" });
    assert.equal(result.outcome.case, "applied");
    assert.equal(f.calls[0][0], expected);
    if (expected === "editPrompt") assert.equal(f.calls[0][2], "later");
  }
});

test("the same first-message edit mutation settles once without creating a second branch", async () => {
  const f = fixture();
  const edit = { parentMessageId: "", text: "Edited first" };
  const [first, replay] = await Promise.all([invoke(f, edit), invoke(f, edit)]);
  assert.equal(first.outcome.case, "applied");
  assert.deepEqual(replay, first);
  assert.equal(f.calls.length, 1);
  const conflicting = await invoke(f, { ...edit, text: "Different edit" });
  assert.equal(conflicting.outcome.case, "error");
  assert.equal(f.calls.length, 1);
});
test("actual branch methods preserve complete later continuation and restore it without another generated reply", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "f008-branch-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = new Store(root),
    f = fixture();
  store.conversations.push(f.c);
  store.flush();
  let sends = 0;
  const rpcCalls: any[] = [];
  const engine: any = {
    store,
    pendingSend: false,
    elsewhereFor: () => undefined,
    modelEfforts: () => [],
    rpc: {
      call: async (name: string, args: any) => {
        rpcCalls.push([name, args]);
        assert.equal(name, "thread/start");
        return { thread: { id: "synthetic-new-thread" } };
      },
    },
    loaded: new Set(),
    threadLimits: new Map(),
    threadOrganizationPlugins: new Map(),
    routes: new Map(),
    notificationTimer: new Map(),
    emit() {},
    changed() {},
    send: async (input: any, target: string, editing: boolean, lease: any) => {
      assert.equal(lease.current(), true);
      sends++;
      const c = store.conversation("c"),
        versions = await branchFrom.call(
          engine,
          c,
          target,
          editing,
          { config: {} } as any,
          lease.current,
        );
      c.turns.push({
        id: "edited-turn",
        prompt: input.text,
        attachments: input.attachments,
        items: [],
        status: "completed",
        createdAt: 3,
        ...versions,
      });
      store.flush();
      return structuredClone(c);
    },
  };
  engine.editPrompt = (...args: any[]) => editPrompt.apply(engine, args as any);
  engine.selectChatLeaf = (...args: any[]) => selectChatLeaf.apply(engine, args as any);
  engine.selectPromptVersion = (...args: any[]) =>
    selectPromptVersion.apply(engine, args as any);
  engine.selectReplyVersion = (...args: any[]) =>
    selectReplyVersion.apply(engine, args as any);
  const handlers = new Map<string, Function>();
  registerConversationTurnHandlers({
    handle: (name: string, fn: Function) => handlers.set(name, fn),
    context: {
      store,
      engine,
      selectedAttachments: new Map(),
      allowedFolder() {},
      accountActivationIdentity: {},
      accountRetiring: false,
      activeAccount: { id: "f008-self" },
    },
    cli: {},
    resumable: {},
  } as any);
  f.ctx.loadConversation = async () => structuredClone(store.conversation("c"));
  f.ctx.call = async (name: string, ...args: any[]) =>
    handlers.get(name)!(...args);
  const edited = await invoke(f, {
    parentMessageId: "",
    text: "Edited first 中文",
  });
  assert.equal(
    edited.outcome.case,
    "applied",
    JSON.stringify(edited, (_k, v) => (typeof v === "bigint" ? String(v) : v)),
  );
  let c = store.conversation("c");
  assert.deepEqual(
    c.turns.map((x) => x.prompt),
    ["Edited first 中文"],
  );
  assert.deepEqual(
    c.savedBranches![0].turns.map((x) => x.prompt),
    ["Synthetic first", "Synthetic later"],
  );
  assert.equal(sends, 1);
  await inAdapterScope(f.scope, async () => {
    const pb = conversationUpdate(c, false),
      rest = conversationRestMessages(c);
    assert.ok(pb.messages);
    assert.equal(pb.messages.length, 6);
    assert.equal(rest.messages.length, 6);
    assert.ok(pb.messages.some((x) => x.id === "later:assistant"));
  });
  const inactive = await invoke(f, {
    parentMessageId: "later:assistant",
    text: "must not append",
  });
  assert.equal(inactive.outcome.case, "error");
  assert.equal(sends, 1);
  const restored = await invoke(
    f,
    { currentLeafMessageId: "later:assistant" },
    { action: "setCurrentLeaf" },
  );
  assert.equal(restored.outcome.case, "applied");
  assert.equal(sends, 1);
  c = store.conversation("c");
  assert.deepEqual(
    c.turns.map((x) => x.prompt),
    ["Synthetic first", "Synthetic later"],
  );
  assert.equal(
    c.savedBranches!.some((b) => b.turns[0].prompt === "Edited first 中文"),
    true,
  );
  const reopened = new Store(root).conversation("c");
  assert.deepEqual(
    reopened.turns.map((x) => x.prompt),
    ["Synthetic first", "Synthetic later"],
  );
  assert.equal(
    reopened.savedBranches!.some(
      (b) => b.turns[0].prompt === "Edited first 中文",
    ),
    true,
  );
  assert.equal(rpcCalls.length, 1);
});

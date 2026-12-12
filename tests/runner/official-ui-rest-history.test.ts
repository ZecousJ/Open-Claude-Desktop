import { create, toBinary } from "@bufbuild/protobuf";
import { conversationUpdate, registryFor } from "../../electron/official-ui/api/timeline";
import { sideQuestionContext } from "../../electron/official-ui/api/side-question-context";
import { selectChatLeaf, type ChatLeafTarget } from "../../shared/branches";
import { isOfficialUiQuery, officialUiTimelinePath } from "../../shared/official-ui-web";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRunnerOfficialAdapter } from "../../runner/src/official-ui-adapter";
import { organizationUuid } from "../../electron/official-ui/api/context";
import {
  conversationRestMessages,
  userMessageId,
  assistantMessageId,
  leafMessageId,
} from "../../electron/official-ui/api/conversations";
import type { Conversation, Turn } from "../../shared/types";
const turn = (id: string, text: string, prompt = "Question"): Turn => ({
  id,
  prompt,
  attachments: [],
  status: "completed",
  createdAt: 1000,
  items: [{ id: id + "-item", type: "agentMessage", text }],
});
const chat = (): Conversation => ({
  id: "33333333-3333-4333-8333-333333333333",
  mode: "chat",
  title: "Real saved text",
  providerId: "fixture",
  model: "fixture",
  createdAt: 1000,
  updatedAt: 2000,
  pinned: false,
  archived: false,
  turns: [turn("first", "```html\n<h1>Saved text 中文</h1>\n```")],
});
function setup(t: any, allowTextActions = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-rest-history-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const c = chat();
  let owner = "owner",
    identity = 1;
  let hook: (method: string) => void = () => {};
  const calls: string[] = [];
  const run = createRunnerOfficialAdapter(
    {
      account: () => ({
        id: owner,
        email: "fixture@example.invalid",
        name: "Owner",
      }),
      sessionIdentity: () => identity,
      settings: () => ({}),
      stateDirectory: () => root,
      onEvent: () => () => {},
      appVersion: "test",
      log() {},
    } as never,
    async (method, args) => {
      calls.push(method);
      hook(method);
      if (method === "snapshot")
        return { conversations: [{ ...c, turns: [] }], projects: [] };
      if (method === "conversationTurns") {
        assert.equal(args[0], c.id);
        return { turns: c.turns, savedBranches: c.savedBranches ?? [] };
      }
      if (method === "selectChatLeaf") {
        assert.equal(args[0], c.id);
        selectChatLeaf(c, args[1] as ChatLeafTarget);
        return c;
      }
      throw Error("Unexpected fixture method");
    },
    path.resolve("build/official-ui"),
    { modes: ["chat"] },
    { allowTextActions },
  );
  return {
    c,
    calls,
    run,
    path: `/api/organizations/${organizationUuid("owner")}/chat_conversations/${c.id}?tree=True&rendering_mode=messages&render_all_tools=true&consistency=strong`,
    hook(fn: (method: string) => void) {
      hook = fn;
    },
    account() {
      owner = "other";
    },
    session() {
      identity++;
    },
  };
}
const json = (r: any) => JSON.parse(Buffer.from(r.body).toString());
test("REST history exposes exact text/code and two message nodes needed by artifact version gate", async (t) => {
  const f = setup(t);
  const r = await f.run({ method: "GET", path: f.path });
  assert.equal(r.status, 200);
  const body = json(r);
  assert.equal(body.chat_messages.length, 2);
  const [human, assistant] = body.chat_messages;
  assert.equal(human.sender, "human");
  assert.equal(human.text, "Question");
  assert.equal(
    human.parent_message_uuid,
    "00000000-0000-4000-8000-000000000000",
  );
  assert.equal(assistant.sender, "assistant");
  assert.equal(assistant.parent_message_uuid, human.uuid);
  assert.equal(assistant.uuid, assistantMessageId(f.c.turns[0]));
  assert.equal(assistant.content[0].text, f.c.turns[0].items[0].text);
  assert.equal(body.current_leaf_message_uuid, assistant.uuid);
  assert.deepEqual(assistant.attachments, []);
  assert.ok(assistant.content.length > 0);
});
test("saved retry branches share prompt identity, preserve distinct replies and active leaf/index", () => {
  const c = chat();
  c.turns[0].promptVersionId = "question-v1";
  const retry = {
    ...turn("retry", "New answer"),
    promptVersionId: "question-v1",
  };
  c.savedBranches = [{ id: "old", turns: c.turns } as any];
  c.turns = [retry, turn("next", "Follow-up", "Next question")];
  const h = conversationRestMessages(c);
  assert.equal(h.messages.length, 5);
  const user = userMessageId(retry);
  assert.equal(h.messages.filter((m) => m.uuid === user).length, 1);
  assert.equal(
    h.messages.find((m) => m.uuid === assistantMessageId(retry))
      .parent_message_uuid,
    user,
  );
  assert.equal(
    h.messages.find((m) => m.uuid === userMessageId(c.turns[1]))
      .parent_message_uuid,
    assistantMessageId(retry),
  );
  assert.equal(h.refs.get(assistantMessageId(retry))?.active, true);
  assert.equal(h.refs.get("first:assistant")?.active, false);
  assert.equal(leafMessageId(c), "next:assistant");
});
test("unsupported rich and unprojectable error details are explicit failure, never empty-success", async (t) => {
  for (const [mode, expectedStatus] of [
    ["tool", 501],
    ["richMessage", 501],
    ["attachment", 500],
    ["restart", 501],
  ] as const) {
    const f = setup(t),
      turn = f.c.turns[0];
    if (mode === "tool") turn.items.push({ id: "tool", type: "toolCall" });
    if (mode === "richMessage") turn.items[0].display_content = { type: "card" } as any;
    if (mode === "attachment") turn.attachments.push({ name: "file" } as any);
    if (mode === "restart") turn.stopReason = "restart";
    const r = await f.run({ method: "GET", path: f.path });
    assert.equal(r.status, expectedStatus, mode);
    assert.equal("chat_messages" in json(r), false);
  }
  // Malformed historical citations are filtered safely instead of returning 501,
  // and failed turns with an error message project with stop_reason="error".
  const f = setup(t);
  f.c.turns[0].items[0].citations = [{} as any];
  f.c.turns[0].status = "failed";
  f.c.turns[0].error = "Actual failure detail";
  const r = await f.run({ method: "GET", path: f.path });
  assert.equal(r.status, 200);
  const assistant = json(r).chat_messages[1];
  assert.equal(assistant.stop_reason, "error");
  assert.deepEqual(assistant.content[0].citations, []);
});
test("foreign organization and stale account/session cannot expose saved history", async (t) => {
  const f = setup(t);
  assert.equal(
    (
      await f.run({
        method: "GET",
        path: f.path.replace(
          organizationUuid("owner"),
          organizationUuid("other"),
        ),
      })
    ).status,
    404,
  );
  assert.equal(f.calls.length, 0);
  for (const method of ["snapshot", "conversationTurns"])
    for (const change of ["account", "session"] as const) {
      const f = setup(t);
      f.hook((m) => {
        if (m === method) f[change]();
      });
      const r = await f.run({ method: "GET", path: f.path });
      assert.notEqual(r.status, 200);
      assert.ok(!Buffer.from(r.body).toString().includes("Saved text 中文"));
    }
});
test("limits and identity conflicts fail instead of losing messages", async (t) => {
  const f = setup(t);
  f.c.turns[0].items[0].text = "x".repeat(3 * 1024 * 1024);
  assert.equal((await f.run({ method: "GET", path: f.path })).status, 413);
  const c = chat();
  c.savedBranches = [
    { id: "conflict", turns: [turn("first", "Different content")] } as any,
  ];
  assert.throws(
    () => conversationRestMessages(c),
    /conflicting message identities/,
  );
});

test("reasoning summaries and text retain original block order without fabricated duration", async (t) => {
  const f = setup(t);
  f.c.turns[0].items = [
    {
      id: "r1",
      type: "reasoning",
      text: "Reasoning 中文",
      summary: ["First", "Second"],
    },
    { id: "a1", type: "agentMessage", text: "Answer one" },
    { id: "r2", type: "reasoning", summary: ["Review"] },
    { id: "a2", type: "agentMessage", text: "Answer two" },
  ];
  const r = await f.run({ method: "GET", path: f.path });
  assert.equal(r.status, 200);
  const a = json(r).chat_messages[1];
  assert.deepEqual(
    a.content.map((b: any) => b.type),
    ["thinking", "text", "thinking", "text"],
  );
  assert.equal(a.content[0].thinking, "Reasoning 中文");
  assert.deepEqual(a.content[0].summaries, [
    { summary: "First" },
    { summary: "Second" },
  ]);
  assert.equal(a.content[0].signature, null);
  assert.equal(a.content[0].start_timestamp, undefined);
  assert.equal(a.content[0].stop_timestamp, undefined);
  assert.equal(a.text, "Answer one\n\nAnswer two");
});
test("partial, canceled, failed and limit turns never claim end_turn success", async (t) => {
  for (const [status, reason, expected] of [
    ["inProgress", undefined, null],
    ["interrupted", undefined, "user_canceled"],
    ["failed", undefined, "error"],
    ["completed", "length", "max_tokens"],
    ["completed", "tool_use_limit", "tool_use_limit"],
    ["completed", "conversation_length_limit", "conversation_length_limit"],
    ["completed", "usage_limit", "usage_limit"],
  ] as const) {
    const f = setup(t);
    f.c.turns[0].status = status;
    f.c.turns[0].stopReason = reason;
    f.c.turns[0].items.unshift({
      id: "r",
      type: "reasoning",
      text: "Partial thinking",
    });
    const r = await f.run({ method: "GET", path: f.path });
    assert.equal(r.status, 200);
    const a = json(r).chat_messages[1];
    assert.equal(a.stop_reason, expected);
    if (status !== "inProgress") {
      assert.equal(a.content[1].text, f.c.turns[0].items[1].text);
    } else {
      assert.equal(a.content[0].type, "thinking");
      assert.equal(a.content[0].thinking, "Partial thinking");
    }
    assert.equal("stop_timestamp" in a.content[0], false);
  }
});

test("a rich history REST rejection does not block the independent protobuf timeline", async (t) => {
  const f = setup(t);
  f.c.turns[0].items.push(
    {
      id: "tool",
      type: "commandExecution",
      command: "echo local",
      aggregatedOutput: "local",
      status: "completed",
    },
    {
      id: "unsupported-rich",
      type: "unsupportedRichCard",
    },
  );
  assert.equal((await f.run({ method: "GET", path: f.path })).status, 501);
  const schema = registryFor(path.resolve("build/official-ui")).getMessage(
    "anthropic.bard.api.v1alpha.StreamTimelineRequest",
  )!;
  const payload = Buffer.from(
    toBinary(schema, create(schema, { conversationId: f.c.id })),
  );
  const header = Buffer.alloc(5);
  header.writeUInt32BE(payload.length, 1);
  const r = await f.run({
    method: "POST",
    path: officialUiTimelinePath,
    contentType: "application/connect+proto",
    body: Buffer.concat([header, payload]),
  });
  assert.equal(r.status, 200);
  assert.match(r.contentType, /application\/connect\+proto/);
  assert.ok(Buffer.from(r.body).includes(Buffer.from("echo local")));
});

test("completion_status reflects live turn state and rejects foreign orgs or unexpected queries", async (t) => {
  const f = setup(t);
  const statusPath = `/api/organizations/${organizationUuid("owner")}/chat_conversations/${f.c.id}/completion_status`;
  assert.equal(isOfficialUiQuery("GET", statusPath, ""), true);
  assert.equal(isOfficialUiQuery("GET", statusPath, "?poll=false"), true);
  assert.equal(isOfficialUiQuery("GET", statusPath, "?poll=true"), true);
  assert.equal(isOfficialUiQuery("GET", statusPath, "?poll=invalid"), false);
  assert.equal(isOfficialUiQuery("POST", statusPath, "?poll=false"), false);

  f.c.turns[0].status = "inProgress";
  let r = await f.run({ method: "GET", path: `${statusPath}?poll=false` });
  assert.equal(r.status, 200);
  assert.deepEqual(json(r), { is_pending: true, is_error: false, error_code: null, error_detail: null });

  f.c.turns[0].status = "completed";
  r = await f.run({ method: "GET", path: `${statusPath}?poll=false` });
  assert.equal(r.status, 200);
  assert.deepEqual(json(r), { is_pending: false, is_error: false, error_code: null, error_detail: null });

  f.c.turns[0].status = "failed";
  r = await f.run({ method: "GET", path: `${statusPath}?poll=true` });
  assert.equal(r.status, 200);
  assert.deepEqual(json(r), { is_pending: false, is_error: true, error_code: null, error_detail: null });

  f.c.turns[0].status = "interrupted";
  r = await f.run({ method: "GET", path: `${statusPath}?poll=false` });
  assert.equal(r.status, 200);
  assert.deepEqual(json(r), { is_pending: false, is_error: false, error_code: null, error_detail: null });

  const foreignPath = `/api/organizations/${organizationUuid("other")}/chat_conversations/${f.c.id}/completion_status?poll=false`;
  assert.equal((await f.run({ method: "GET", path: foreignPath })).status, 404);
  const missingPath = `/api/organizations/${organizationUuid("owner")}/chat_conversations/44444444-4444-4444-8444-444444444444/completion_status?poll=false`;
  assert.equal((await f.run({ method: "GET", path: missingPath })).status, 404);
  const badQuery = `${statusPath}?poll=invalid`;
  assert.equal((await f.run({ method: "GET", path: badQuery })).status, 501);
});

const compact = (id: string): Turn => ({
  ...turn(id, "", ""), compaction: "manual",
  items: [{ id: id + "-item", type: "contextCompaction", lifecycleStatus: "completed" }],
});

test("Chat version changes retain engine compaction turns and restore the visible leaf", async (t) => {
  const f = setup(t, true);
  f.c.turns.push(compact("active-compact"));
  f.c.savedBranches = [{
    id: "alternate", providerId: f.c.providerId, model: f.c.model, visited: 1,
    turns: [turn("alternate", "Another answer"), compact("saved-compact")],
  }];
  const select = (id: string) => f.run({
    method: "PUT",
    path: f.path.split("?")[0] + "/current_leaf_message_uuid",
    contentType: "application/json",
    body: Buffer.from(JSON.stringify({ current_leaf_message_uuid: id })),
  });
  const read = async () => json(await f.run({ method: "GET", path: f.path }));
  const initial = await read();
  assert.equal((await select(initial.current_leaf_message_uuid)).status, 200);
  assert.equal((await select("saved-compact:assistant")).status, 409);
  const alternate = initial.chat_messages.find((m: any) => m.text === "Another answer").uuid;
  f.c.turns[1].status = "inProgress";
  assert.equal((await select(alternate)).status, 409);
  f.c.turns[1].status = "completed";
  assert.equal((await select(alternate)).status, 200);
  assert.equal((await read()).current_leaf_message_uuid, alternate);
  assert.deepEqual(f.c.turns.map(t => t.id), ["alternate", "saved-compact"]);
  assert.equal((await select(initial.current_leaf_message_uuid)).status, 200);
  assert.deepEqual(f.c.turns.map(t => t.id), ["first", "active-compact"]);
});

test("REST, timeline and side questions share the same Chat history across manual compactions", async (t) => {
  const f = setup(t);
  f.c.turns.push(
    compact("compact-1"),
    turn("second", "After compaction", "Follow-up"),
    compact("compact-tail"),
  );
  const r = await f.run({ method: "GET", path: f.path });
  assert.equal(r.status, 200);
  const body = json(r);
  assert.equal(body.chat_messages.length, 4);
  assert.equal(body.current_leaf_message_uuid, "second:assistant");
  assert.equal(body.chat_messages[2].parent_message_uuid, "first:assistant");
  const timeline = conversationUpdate(f.c, false);
  assert.equal(timeline.conversation.currentLeafMessageId, body.current_leaf_message_uuid);
  assert.deepEqual(timeline.messages?.map(m => [m.id, m.index]), body.chat_messages.map((m: any) => [m.uuid, m.index]));
  assert.equal(timeline.messages?.[2].parentMessageId, "first:assistant");
  const side = sideQuestionContext(f.c, { question: "Why?", btw_history: [], parent_message_uuid: null });
  assert.deepEqual(side.map(m => "text" in m && m.text), [...body.chat_messages.map((m: any) => m.text), "Why?"]);
});

test("standard thinking_mode, NaN timestamps, slimmed 413 tool_result retry and via=auto title protection", async (t) => {
  const f = setup(t);
  f.c.thinkingMode = "standard";
  f.c.createdAt = Number.NaN;
  f.c.updatedAt = Number.POSITIVE_INFINITY;
  f.c.turns[0].createdAt = Number.NaN;
  const r = await f.run({ method: "GET", path: f.path });
  assert.equal(r.status, 200);
  const body = json(r);
  assert.equal(body.settings.thinking_mode, "standard");
  assert.equal(body.created_at, new Date(0).toISOString());
  assert.equal(body.updated_at, new Date(0).toISOString());

  // 2. Oversized historical tool_result outputs exceeding 3 MiB budget retry with slimmed outputs -> 200.
  const big = setup(t);
  big.c.turns = Array.from({ length: 65 }, (_, i) => ({
    id: `big-${i}`,
    prompt: `Run ${i}`,
    attachments: [],
    status: "completed" as const,
    createdAt: 1000 + i,
    items: [
      {
        id: `cmd-${i}`,
        type: "commandExecution",
        command: `echo ${i}`,
        aggregatedOutput: "z".repeat(60 * 1024),
        exitCode: 0,
        lifecycleStatus: "completed" as const,
      },
      { id: `msg-${i}`, type: "agentMessage", text: `Done ${i}`, lifecycleStatus: "completed" as const },
    ],
  }));
  const slimRes = await big.run({ method: "GET", path: big.path });
  assert.equal(slimRes.status, 200);
  const slimBody = json(slimRes);
  assert.equal(slimBody.chat_messages.length, 130);
  assert.ok(slimBody.chat_messages[1].content[1].content[0].text.includes("...[truncated]"));

  // 3. StreamTimeline guards missing turn.attachments without throwing.
  const timelineFixture = setup(t);
  delete (timelineFixture.c.turns[0] as any).attachments;
  const history = await timelineFixture.run({ method: "GET", path: timelineFixture.path });
  assert.equal(history.status, 200);
  assert.deepEqual(json(history).chat_messages[0].attachments, []);
  const schema = registryFor(path.resolve("build/official-ui")).getMessage(
    "anthropic.bard.api.v1alpha.StreamTimelineRequest",
  )!;
  const payload = Buffer.from(
    toBinary(schema, create(schema, { conversationId: timelineFixture.c.id })),
  );
  const header = Buffer.alloc(5);
  header.writeUInt32BE(payload.length, 1);
  const tr = await timelineFixture.run({
    method: "POST",
    path: officialUiTimelinePath,
    contentType: "application/connect+proto",
    body: Buffer.concat([header, payload]),
  });
  assert.equal(tr.status, 200);

  // 4. PUT .../chat_conversations/:id?via=auto does not overwrite existing title or call updateConversation with title.
  const { conversationsRoute } = await import("../../electron/official-ui/api/conversations");
  const { Readable } = await import("node:stream");
  const updatedPayloads: any[] = [];
  const conv = chat();
  conv.title = "AI Generated Title";
  const mockCtx: any = {
    account: () => ({ id: "owner" }),
    sessionIdentity: () => 1,
    stateDirectory: () => "",
    loadConversation: async () => conv,
    call: async (method: string, _id: string, patch: any) => {
      if (method === "updateConversation") {
        updatedPayloads.push(patch);
        if (typeof patch.title === "string") conv.title = patch.title;
      }
      return conv;
    },
  };
  const sendPut = async (search: string, payloadObj: object) => {
    const p = `/api/organizations/${organizationUuid("owner")}/chat_conversations/${conv.id}`;
    const u = new URL(p + search, "http://localhost");
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(payloadObj))]), {
      method: "PUT",
      headers: { "content-type": "application/json" },
    }) as any;
    let status = 0, out = "";
    const res = { writeHead: (s: number) => (status = s), end: (v = "") => (out = v) } as any;
    await conversationsRoute(req, res, p, u, mockCtx);
    return { status, body: out ? JSON.parse(out) : null };
  };
  const autoRes = await sendPut("?via=auto", { name: "Raw truncated prompt" });
  assert.equal(autoRes.status, 200);
  assert.equal(autoRes.body.name, "AI Generated Title");
  assert.equal(updatedPayloads.length, 0);

  const manualRes = await sendPut("", { name: "User Renamed Title" });
  assert.equal(manualRes.status, 200);
  assert.equal(manualRes.body.name, "User Renamed Title");
  assert.deepEqual(updatedPayloads, [{ title: "User Renamed Title" }]);
});

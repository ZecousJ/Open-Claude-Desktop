import assert from "node:assert/strict";
import path from "node:path";
import { organizationUuid } from "../electron/official-ui/api/context";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import type { CodeTranscriptRow } from "../electron/official-ui/native/code-transcript";
import { registerExperimentalCoworkSessions } from "../electron/official-ui/native/cowork-sessions";
import type { AppEvent, Conversation, GeneratedFile, Turn } from "../shared/types";

function fixture() {
  const sessionId = "local_task";
  const window = {};
  const turn: Turn = {
    id: "turn",
    prompt: "Please report progress",
    status: "inProgress",
    createdAt: 1,
    attachments: [],
    items: [],
  };
  const c: Conversation = {
    id: "task",
    mode: "cowork",
    title: "Task",
    providerId: "p",
    model: "m",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [turn],
  };
  const handlers = new Map<string, (id: string, options?: unknown) => Promise<any>>();
  const events: any[] = [];
  const windowEvents: any[] = [];
  let listener: ((event: AppEvent) => void) | undefined;
  registerExperimentalCoworkSessions({
    ctx: {
      account: () => ({ id: "owner" }),
      onEvent(fn: (event: AppEvent) => void) { listener = fn; return () => {}; },
      localLoadConversation: async (id: string) => id === c.id ? structuredClone(c) : undefined,
      localCall: async (name: string, id?: string) => {
        if (name === "snapshot") return { approvals: [] };
        assert.equal(name, "interrupt");
        assert.equal(id, c.id);
        turn.status = "interrupted";
        turn.userStopped = true;
        await publish();
      },
      log(...args: unknown[]) { assert.fail(args.join(" ")); },
    },
    caller: window,
    on(name: string, handler: (id: string, options?: unknown) => Promise<any>) { handlers.set(name, handler); },
    emit(domain: string, channel: string, event: unknown) {
      assert.equal(domain, "LocalAgentModeSessions");
      assert.equal(channel, "onEvent");
      events.push(event);
    },
    emitTo(target: object, domain: string, channel: string, event: unknown) {
      assert.equal(target, window);
      assert.equal(domain, "LocalAgentModeSessions");
      assert.equal(channel, "onEvent");
      windowEvents.push(event);
    },
  } as never);
  async function publish() {
    listener!({ type: "conversation", conversation: structuredClone(c) });
    await setImmediate();
  }
  const call = (method: string, options?: unknown) => handlers.get(`LocalAgentModeSessions.${method}`)!(sessionId, options);
  const messages = () => events.filter(event => event.type === "message").map(event => event.message);
  const stream = () => messages().filter(message => message.type === "stream_event").map(message => message.event);
  return { c, turn, events, windowEvents, call, publish, messages, stream };
}

test("back-to-back local snapshots deliver each reply prefix before the terminal transcript", async () => {
  const f = fixture();
  const item = { type: "agentMessage", id: "reply", text: "One", lifecycleStatus: "inProgress" } as const;
  f.turn.items = [item];
  const first = f.publish();
  f.turn.items = [{ ...item, text: "One two" }];
  const second = f.publish();
  f.turn.items = [{ ...item, text: "One two three", lifecycleStatus: "completed" }];
  f.turn.status = "completed";
  const last = f.publish();
  assert.deepEqual(f.stream().flatMap(event => event.delta?.text ?? []), ["One", " two"]);
  await Promise.all([first, second, last]);
  const answers = f.messages().filter(message => message.type === "assistant");
  assert.equal(answers.length, 1);
  assert.equal(answers[0].message.content[0].text, "One two three");
  assert.equal(f.stream().at(-1).type, "message_stop");
});

test("Cowork streams partial text before Stop and preserves it once in the stopped transcript", async () => {
  const f = fixture();
  const reply = { id: "reply", type: "agentMessage", text: "Working", lifecycleStatus: "inProgress" } as const;
  f.turn.items = [reply];
  await f.publish();
  await f.publish();
  f.turn.items = [{ ...reply, text: "Working on it" }];
  await f.publish();

  assert.deepEqual(f.stream().map(event => event.type), [
    "message_start", "content_block_start", "content_block_delta", "content_block_delta",
  ]);
  assert.deepEqual(f.stream().flatMap(event => event.delta?.text ?? []), ["Working", " on it"]);
  assert.equal(f.messages().some(message => message.type === "assistant"), false);
  assert.deepEqual((await f.call("getTranscriptRead")).messages.map((row: CodeTranscriptRow) => row.type), ["user"]);

  await f.call("stop");
  await f.publish();
  const replyRows = f.messages().filter(row => row.type === "assistant");
  assert.equal(replyRows.length, 1);
  assert.equal(replyRows[0].message.id, f.stream()[0].message.id);
  assert.deepEqual(replyRows[0].message.content, [{ type: "text", text: "Working on it" }]);
  assert.equal(f.stream().at(-1).type, "message_stop");
  assert.deepEqual(f.events.filter(event => event.type === "close"), [
    { type: "close", sessionId: "local_task", code: 0 },
  ]);
  assert.equal(f.messages().some(message => message.type === "result" || message.isApiErrorMessage), false);
  const history: CodeTranscriptRow[] = (await f.call("getTranscriptRead")).messages;
  assert.deepEqual(history.filter(row => row.type === "assistant"), replyRows);
  assert.deepEqual(history.at(-1)?.message.content, [{ type: "text", text: "[Request interrupted by user]" }]);

  f.c.turns.push({
    id: "followup", prompt: "What is next?", status: "inProgress", createdAt: 2,
    attachments: [], items: [],
  });
  const starting = f.publish();
  const followup = f.c.turns[1];
  followup.items = [{ id: "answer", type: "agentMessage", text: "Next step", lifecycleStatus: "completed" }];
  followup.status = "completed";
  await Promise.all([starting, f.publish()]);
  assert.equal(f.messages().filter(row => row.message?.content[0]?.text === "Working on it").length, 1);
  assert.equal(f.messages().filter(row => row.message?.content[0]?.text === "Next step").length, 1);
  assert.equal(f.messages().at(-1).uuid, "followup:result");
});

test("Cowork keeps text before tools non-terminal and publishes a single normal result", async () => {
  const f = fixture();
  f.turn.items = [{ id: "reply", type: "agentMessage", text: "Checking files", lifecycleStatus: "inProgress" }];
  await f.publish();
  f.turn.items[0].lifecycleStatus = "completed";
  f.turn.items.push({
    id: "command", type: "commandExecution", command: "pwd", lifecycleStatus: "inProgress",
  });
  await f.publish();
  const progress = f.messages().find(row => row.type === "assistant" && row.message.content[0]?.type === "text");
  assert.equal(progress?.message.stop_reason, "pause_turn");
  assert.ok(f.messages().some(row => row.message?.content[0]?.type === "tool_use"));
  assert.equal(f.messages().some(row => row.type === "result"), false);

  Object.assign(f.turn.items[1], { lifecycleStatus: "completed", exitCode: 0, aggregatedOutput: "/repo" });
  f.turn.items.push({ id: "answer", type: "agentMessage", text: "Done", lifecycleStatus: "completed" });
  f.turn.status = "completed";
  await f.publish();
  await f.publish();
  assert.ok(f.messages().some(row => row.message?.content[0]?.type === "tool_result"));
  assert.equal(f.messages().filter(row => row.message?.content[0]?.text === "Checking files").length, 1);
  assert.deepEqual(f.messages().at(-1), {
    type: "result", uuid: "turn:result", session_id: "local_task", parent_tool_use_id: null,
    subtype: "success", is_error: false, stop_reason: "end_turn",
  });
  assert.equal(f.messages().filter(row => row.type === "result").length, 1);
  assert.equal(f.events.some(event => event.type === "close"), false);
});

test("Cowork reopens the transcript while a tool call still has no result", async () => {
  const f = fixture();
  f.turn.items = [{
    id: "lookup", type: "mcpToolCall", status: "inProgress",
    server: "loopback", tool: "lookup", arguments: { term: "fixture" },
  }];
  const { messages }: { messages: CodeTranscriptRow[] } = await f.call("getTranscriptRead");
  assert.deepEqual(messages.map(row => row.type), ["user", "assistant"]);
  const call = messages[1];
  assert.equal(call.type, "assistant");
  assert.ok(Array.isArray(call.message.content));
  assert.equal(call.message.content[0]?.type, "tool_use");
  await f.publish();
  await f.publish();
  assert.equal(f.messages().filter(row => row.uuid === call.uuid).length, 1);
});

test("Cowork reports a failed turn with the partial text and a single error result", async () => {
  const f = fixture();
  f.turn.items = [{ id: "reply", type: "agentMessage", text: "Checking files", lifecycleStatus: "inProgress" }];
  await f.publish();
  f.turn.status = "failed";
  f.turn.error = "The provider disconnected.";
  f.turn.items[0].lifecycleStatus = "failed";
  await f.publish();
  await f.publish();

  const rows = f.messages();
  assert.equal(rows.filter(row => row.message?.content[0]?.text === "Checking files").length, 1);
  assert.equal(rows.filter(row => row.isApiErrorMessage).length, 1);
  assert.deepEqual(rows.filter(row => row.type === "result"), [{
    type: "result", uuid: "turn:result", session_id: "local_task", parent_tool_use_id: null,
    subtype: "error_during_execution", is_error: true, errors: ["The provider disconnected."],
  }]);
  assert.equal(f.events.some(event => event.type === "close"), false);
});

test("reopening a running Cowork session resumes the partial only in the mounting window", async () => {
  const f = fixture();
  f.turn.items = [{ id: "reply", type: "agentMessage", text: "Checking", lifecycleStatus: "inProgress" }];
  await f.publish();
  await f.call("getSession", { skipReplay: true, metadataOnly: true });
  assert.equal(f.windowEvents.length, 0);

  await f.call("getSession", { skipReplay: true });
  assert.deepEqual(f.windowEvents.map(event => event.message.event), f.stream());
  assert.equal(f.windowEvents.length, 3);

  f.turn.items[0].text = "Checking files";
  await f.publish();
  assert.equal(f.stream().at(-1).delta.text, " files");
  assert.equal(f.windowEvents.length, 3);
});

test("Cowork assigns message.id on tool_use rows, defers hollow webSearch, formats Links:, and preserves cited final answers and follow-ups", async () => {
  const f = fixture();
  f.turn.items = [
    { id: "c1", type: "agentMessage", text: "Searching Hiwonder", lifecycleStatus: "completed" },
    { id: "ws1", type: "webSearch", query: "", lifecycleStatus: "inProgress" },
  ];
  await f.publish();

  // Hollow webSearch (no query, no action) must not freeze an empty WebSearch row.
  assert.equal(
    f.messages().some(row => row.type === "assistant" && row.message?.content?.[0]?.name === "WebSearch"),
    false,
  );
  // Commentary assistant row has message.id and pause_turn so action bar stays hidden mid-turn.
  const commentary = f.messages().find(row => row.uuid === "turn:item:c1");
  assert.equal(commentary?.message.id, "turn:item:c1");
  assert.equal(commentary?.message.stop_reason, "pause_turn");

  // Once webSearch settles with query + sources, and openPage settles, emit real WebSearch (with Links:) and WebFetch.
  f.turn.items = [
    f.turn.items[0],
    {
      id: "ws1",
      type: "webSearch",
      query: "Hiwonder company profile",
      action: { type: "search", query: "Hiwonder company profile", queries: ["Hiwonder company profile"] },
      sources: [{ url: "https://www.hiwonder.com/pages/about" }],
      lifecycleStatus: "completed",
    },
    {
      id: "ws2",
      type: "webSearch",
      query: "https://www.36kr.com/p/1722537476097",
      action: { type: "openPage", url: "https://www.36kr.com/p/1722537476097" },
      sources: [],
      lifecycleStatus: "completed",
    },
    { id: "ws3", type: "webSearch", query: "", lifecycleStatus: "inProgress" },
  ];
  await f.publish();

  const searchUse = f.messages().find(
    row => row.type === "assistant" && row.message?.content?.[0]?.name === "WebSearch",
  );
  assert.ok(searchUse);
  assert.equal(searchUse.message.id, searchUse.uuid);
  assert.equal(searchUse.message.stop_reason, "tool_use");
  assert.equal(searchUse.message.content[0].input.query, "Hiwonder company profile");

  const searchResult = f.messages().find(
    row => row.type === "user" && row.message?.content?.[0]?.tool_use_id === searchUse.message.content[0].id,
  );
  assert.ok(searchResult);
  const resultText = searchResult.message.content[0].content as string;
  assert.match(resultText, /Links:\s*\[/);
  const parsedLinks = JSON.parse(resultText.slice(resultText.indexOf("Links:") + "Links:".length).trim());
  assert.equal(parsedLinks.length, 1);
  assert.equal(parsedLinks[0].url, "https://www.hiwonder.com/pages/about");
  assert.ok(parsedLinks[0].title.length > 0);

  const fetchUse = f.messages().find(
    row => row.type === "assistant" && row.message?.content?.[0]?.name === "WebFetch",
  );
  assert.ok(fetchUse);
  assert.equal(fetchUse.message.id, fetchUse.uuid);
  assert.equal(fetchUse.message.content[0].input.url, "https://www.36kr.com/p/1722537476097");

  // Stream cited final_answer, then complete Turn 1 with web citations.
  f.turn.items = [
    f.turn.items[0],
    f.turn.items[1],
    f.turn.items[2],
    { id: "ans1", type: "agentMessage", text: "| 公司 | 幻尔科技 |", lifecycleStatus: "inProgress" },
  ];
  await f.publish();
  f.turn.items[3] = {
    id: "ans1",
    type: "agentMessage",
    text: "| 公司 | 幻尔科技 |",
    citations: [{ url: "https://www.hiwonder.com/pages/about", title: "About – Hiwonder", start: 0, end: 10 }],
    lifecycleStatus: "completed",
  };
  f.turn.status = "completed";
  await f.publish();

  const ans1 = f.messages().find(row => row.uuid === "turn:item:ans1");
  assert.ok(ans1, "cited final_answer must be emitted instead of dropped as message-resources");
  assert.equal(ans1.message.content[0].text, "| 公司 | 幻尔科技 |");
  assert.equal(f.messages().at(-1)?.type, "result");

  // Reopening transcript must succeed without throwing on web citations.
  const reopened: CodeTranscriptRow[] = (await f.call("getTranscriptRead")).messages;
  assert.ok(reopened.some(row => row.uuid === "turn:item:ans1"));

  // Follow-up turn must emit user message BEFORE its assistant reply.
  f.c.turns.push({
    id: "turn2",
    prompt: "继续",
    status: "inProgress",
    createdAt: 2,
    attachments: [],
    items: [{ id: "ans2", type: "agentMessage", text: "续表", lifecycleStatus: "completed" }],
  });
  f.c.turns[1].status = "completed";
  await f.publish();
  const userIdx = f.messages().findIndex(row => row.uuid === "turn2:user");
  const ans2Idx = f.messages().findIndex(row => row.uuid === "turn2:item:ans2");
  assert.ok(userIdx >= 0 && ans2Idx > userIdx, "follow-up user row must precede follow-up answer");
});

test("Cowork keeps search details across partial snapshots and transcript reads", async () => {
  const f = fixture();
  f.turn.items = [{
    id: "search", type: "webSearch", query: "", action: { type: "search" }, lifecycleStatus: "inProgress",
  }];
  const blocks = () => f.messages().flatMap(row => row.message?.content ?? []);
  await f.publish();
  assert.equal(blocks().some(block => block.name === "WebSearch"), false);

  f.turn.items[0].action.queries = ["CAA"];
  await f.publish();
  f.turn.items[0].action.queries.push("FIB");
  await f.publish();
  const uses = blocks().filter(block => block.name === "WebSearch");
  assert.deepEqual(uses.map(block => block.input.query), ["CAA", "CAA · FIB"]);
  assert.equal(uses[0].id, uses[1].id);

  const source = { url: "https://www.rfc-editor.org/rfc/rfc8659" };
  f.turn.items[0].lifecycleStatus = "completed";
  f.turn.items[0].sources = [source];
  await f.publish();
  const history = (await f.call("getTranscriptRead")).messages;
  const result = history.find((row: CodeTranscriptRow) => row.toolUseResult?.query === "CAA · FIB");
  assert.deepEqual(result.toolUseResult.results, [{ content: [{ ...source, title: "www.rfc-editor.org/rfc/rfc8659" }] }]);
  assert.deepEqual(f.messages().find(row => row.uuid === result.uuid), result);
});

test("Cowork reopens searches recorded with only sources or without details", async () => {
  const f = fixture();
  const source = { title: "DNS", url: "https://example.test/dns" };
  f.turn.items = [
    { id: "urls", type: "webSearch", sources: [source], lifecycleStatus: "completed" },
    { id: "empty", type: "webSearch", lifecycleStatus: "completed" },
  ];
  const { messages } = await f.call("getTranscriptRead");
  const results = messages.flatMap((row: CodeTranscriptRow) => row.toolUseResult ? [row.toolUseResult] : []);
  assert.deepEqual(results[0].results, [{ content: [source] }]);
  assert.deepEqual(results[1], { query: "", queries: [], results: [{ content: [] }] });
});

test("Cowork binds a finished reply's Markdown link when its recorded document arrives", async () => {
  const f = fixture();
  const name = "阿禾的故事 (1).docx";
  const file: GeneratedFile = {
    id: "doc", name, path: path.resolve("Application Support", "工作区", name),
    operation: "create", state: "ready", language: "docx", blob: true, digest: "d".repeat(64),
  };
  const earlierFile = { ...file, path: path.resolve("older session", name) };
  f.c.turns.unshift({
    ...f.turn, id: "earlier", status: "completed",
    items: [{ id: "old-files", type: "outputFiles", generatedFiles: [earlierFile] }],
  });
  const link = `[下载 **Word** 文档](<${file.path}> "DOCX")`;
  const examples = [
    `\`${link}\``, "\`\`\`md", link, "\`\`\`",
    `![thumbnail](<${file.path}>)`, `[较早的文档](<${earlierFile.path}>)`,
    `[同名文档](${name.replaceAll(" ", "%20")})`,
  ];
  const raw = [link, ...examples].join("\n");
  f.turn.items = [{ id: "answer", type: "agentMessage", text: raw, lifecycleStatus: "inProgress" }];
  await f.publish();
  assert.deepEqual(f.stream().flatMap(event => event.delta?.text ?? []), [raw]);

  f.turn.items[0].lifecycleStatus = "completed";
  await f.publish();
  const answers = () => f.messages().filter(row => row.uuid === "turn:item:answer");
  assert.equal(answers()[0].message.content[0].text, raw);
  f.turn.items.push({ id: "files", type: "outputFiles", generatedFiles: [file] });
  f.turn.status = "completed";
  await f.publish();
  await f.publish();
  const href = `/__claudex/cowork-delivery/${organizationUuid("owner")}/local_task/turn/doc/${encodeURIComponent(name).replace("(", "%28").replace(")", "%29")}`;
  const linked = [`[下载 **Word** 文档](${href} "DOCX")`, ...examples].join("\n");
  assert.deepEqual(answers().map(row => row.message.content[0].text), [raw, linked]);
  const history = (await f.call("getTranscriptRead")).messages;
  const reopened = history.find((row: CodeTranscriptRow) => row.uuid === "turn:item:answer");
  assert.deepEqual(reopened, answers().at(-1));
  assert.equal(f.turn.items[0].text, raw);

  f.turn.items[1].generatedFiles![0].state = "deleted";
  await f.publish();
  assert.equal(answers().at(-1).message.content[0].text, raw);
});

test("Cowork shows direct page writes alongside command outputs without requiring a reply link", async () => {
  const f = fixture();
  const page: GeneratedFile = {
    id: "page", path: path.resolve("工作区", "index.html"), name: "index.html",
    operation: "create", state: "ready", language: "html", content: "<p>骑行</p>",
  };
  const script = { ...page, id: "script", name: "helper.js", path: path.resolve("工作区", "helper.js") };
  const picture = { ...page, id: "cover", name: "cover.png", path: path.resolve("工作区", "cover.png") };
  const text = "画好了！\n\n[资料](https://example.test/index.html)";
  f.turn.items = [
    { id: "write", type: "fileChange", status: "completed", generatedFiles: [page, script],
      changes: [page, script].map(file => ({ path: file.path, kind: "add" as const, diff: "content" })) },
    { id: "answer", type: "agentMessage", lifecycleStatus: "completed", text },
    { id: "files", type: "outputFiles", lifecycleStatus: "completed", generatedFiles: [picture] },
  ];
  const cards = (messages: CodeTranscriptRow[]) => messages.flatMap(m =>
    (m.toolUseResult?.attachments as {path: string}[] | undefined)?.map(file => file.path) ?? []);
  await f.publish();
  assert.ok(!cards(f.messages()).includes(page.path));
  f.turn.status = "completed";
  await f.publish();
  assert.deepEqual(cards(f.messages()), [picture.path, page.path]);
  const { messages } = await f.call("getTranscriptRead");
  assert.deepEqual(cards(messages), [picture.path, page.path]);
  assert.equal(messages.find((row: CodeTranscriptRow) => row.uuid === "turn:item:answer").message.content[0].text, text);
  assert.equal(f.turn.items.length, 3);
});

test("Cowork previews only delivered file changes and does not duplicate a captured output", async () => {
  const f = fixture();
  const file: GeneratedFile = {
    id: "saved", name: "草稿.txt", path: path.resolve("工作区", "草稿.txt"),
    operation: "create", state: "ready", language: "text", content: "草稿", bytes: 6,
  };
  const helper = { ...file, id: "private", path: path.resolve("工作区", "辅助.txt") };
  f.turn.status = "completed";
  f.turn.items = [
    { id: "write", type: "fileChange", status: "completed", changes: [
      { path: file.path, kind: "add", diff: "草稿" },
    ], generatedFiles: [file, helper] },
    { id: "answer", type: "agentMessage", lifecycleStatus: "completed",
      text: `[预览](<${file.path}>) [下载](<${file.path}>)` },
  ];
  const cards = (messages: any[]) => messages.flatMap(m => m.toolUseResult?.attachments ?? []);
  await f.publish();
  assert.deepEqual(cards(f.messages()).map(f => f.path), [file.path]);
  assert.equal(f.turn.items.length, 2);
  assert.deepEqual(cards((await f.call("getTranscriptRead")).messages).map(f => f.path), [file.path]);
  f.turn.items.push({ id: "captured", type: "outputFiles", generatedFiles: [file] });
  assert.deepEqual(cards((await f.call("getTranscriptRead")).messages).map(f => f.path), [file.path]);
  f.turn.items.pop();
  file.state = "deleted";
  assert.deepEqual(cards((await f.call("getTranscriptRead")).messages), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { RestCompletionTextStream } from "../electron/official-ui/api/rest-completion-stream";
import { completionBlocks } from "../electron/official-ui/api/completion-content";
import { conversationRestMessages } from "../electron/official-ui/api/conversations";
import { openOfficialCompletion } from "../shared/official-completion-stream";
import { projectWebCitationText } from "../shared/web-citation-text";
import { applyTurnEvent } from "../electron/engine/engine-events";
import type { Engine } from "../electron/engine/engine";
import type { Conversation, Item, Turn } from "../shared/types";

const turn = (items: Item[], status: Turn["status"] = "completed"): Turn => ({
  id: "turn",
  prompt: "hello",
  attachments: [],
  createdAt: 1,
  items,
  status,
});

function reduceProtocol(s: RestCompletionTextStream) {
  const blocks: any[] = [];
  for (const event of s.events) {
    const e: any = event.data;
    if (e.type === "content_block_start") {
      blocks[e.index] = structuredClone(e.content_block);
    } else if (e.type === "content_block_delta") {
      const target = blocks[e.index];
      if (e.delta.type === "text_delta") target.text += e.delta.text;
      if (e.delta.type === "thinking_delta") target.thinking += e.delta.thinking;
      if (e.delta.type === "input_json_delta")
        target.partial_json = (target.partial_json ?? "") + e.delta.partial_json;
      if (e.delta.type === "thinking_summary_delta")
        target.summaries = [...(target.summaries ?? []), e.delta.summary];
    } else if (e.type === "content_block_stop") {
      const target = blocks[e.index];
      if (target.type === "text") target.stopped = true;
      if (target.type === "tool_use")
        target.buffered_input = e.buffered_input || "{}";
    } else if (e.type === "content_block_retract") {
      blocks.length = e.from_index;
    }
  }
  return blocks;
}

let cachedBundleReducer: any | null | undefined;
function optionalLiveBundleReducer() {
  if (cachedBundleReducer !== undefined) return cachedBundleReducer;
  const assetsDir = "build/official-ui/ui/assets/v1";
  if (!fs.existsSync(assetsDir)) {
    cachedBundleReducer = null;
    return null;
  }
  const match = fs.readdirSync(assetsDir).find((name) => {
    if (!name.endsWith(".js")) return false;
    const raw = fs.readFileSync(path.join(assetsDir, name), "utf8");
    return (
      raw.includes("applyDeltaEvent:") &&
      raw.includes("citation_start_delta") &&
      raw.includes("trimBlockTail:")
    );
  });
  if (!match) {
    cachedBundleReducer = null;
    return null;
  }
  const file = path.join(assetsDir, match);
  const source = fs.readFileSync(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const node = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.getText(ast).includes("applyDeltaEvent:"),
  );
  if (!node) {
    cachedBundleReducer = null;
    return null;
  }
  const body = node.getText(ast);
  const ctorMatch = /return new ([A-Za-z0-9_$]+)\(\{blockSize:/.exec(body);
  const lenMatch = /case"text_delta":return [A-Za-z0-9_$]+\+=([A-Za-z0-9_$]+)\(/.exec(body);
  const flagMatch = /flag_delta"\)return ([A-Za-z0-9_$]+)\(/.exec(body);
  const trimMatch = /trimBlockTail:\([^)]*\)=>\{if\([^)]*\)return [^;]*;let [A-Za-z0-9_$]+=([A-Za-z0-9_$]+)\(/.exec(body);
  if (!ctorMatch || !lenMatch || !flagMatch || !trimMatch) {
    cachedBundleReducer = null;
    return null;
  }
  cachedBundleReducer = vm.runInNewContext(`(${body})()`, {
    [ctorMatch[1]]: function (this: any, callbacks: any) {
      return callbacks;
    },
    [lenMatch[1]]: (s: string) => Array.from(s).length,
    [flagMatch[1]]: (block: any) => block,
    [trimMatch[1]]: (text: string, count: number) =>
      Array.from(text).slice(0, Math.max(0, Array.from(text).length - count)).join(""),
    Date,
    Map,
  });
  return cachedBundleReducer;
}

function reduce(s: RestCompletionTextStream) {
  const blocks = reduceProtocol(s);
  const bundleReducer = optionalLiveBundleReducer();
  if (bundleReducer) {
    const bundleBlocks: any[] = [];
    for (const event of s.events) {
      const e: any = event.data;
      if (e.type === "content_block_start")
        bundleBlocks[e.index] = bundleReducer.createBlockFromStartEvent(structuredClone(e));
      if (e.type === "content_block_delta")
        bundleBlocks[e.index] = bundleReducer.applyDeltaEvent(e, bundleBlocks[e.index]);
      if (e.type === "content_block_stop")
        bundleBlocks[e.index] = bundleReducer.stopBlockEvent(e, bundleBlocks[e.index]);
      if (e.type === "content_block_retract") bundleBlocks.length = e.from_index;
    }
    const normalizedBundle = JSON.parse(JSON.stringify(bundleBlocks)).map((b: any) => {
      if (b?.type === "thinking" && typeof b.start_timestamp === "string") {
        const { start_timestamp: _ts, ...rest } = b;
        return rest;
      }
      return b;
    });
    assert.deepEqual(normalizedBundle, blocks);
  }
  return blocks;
}

test("post-tool uncited replies stream incrementally across snapshots with zero retract", () => {
  const s = new RestCompletionTextStream();
  const t = turn(
    [
      {
        id: "rag",
        type: "mcpToolCall",
        tool: "rag_search",
        arguments: { query: "imitation learning" },
        result: { hits: [] },
        lifecycleStatus: "completed",
      },
      {
        id: "ws",
        type: "webSearch",
        query: "imitation learning",
        action: { type: "search", query: "imitation learning" },
        sources: [{ url: "https://example.test/docs", title: "Docs" }],
        status: "completed",
        lifecycleStatus: "completed",
      },
      {
        id: "reply",
        type: "agentMessage",
        text: "第一段",
        lifecycleStatus: "inProgress",
      },
    ],
    "inProgress",
  );
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s).at(-1).text, "第一段");
  assert.deepEqual(reduce(s).at(-1).citations, []);

  t.items[2].text += "，第二段";
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s).at(-1).text, "第一段，第二段");

  t.items[2].text += "，结束。";
  t.items[2].lifecycleStatus = "completed";
  t.status = "completed";
  s.update(t, "h", "a", "m");

  assert.equal(s.events.at(-1)?.event, "message_stop");
  assert.equal(
    s.events.filter((e) => e.event === "content_block_retract").length,
    0,
  );
  assert.equal(reduce(s).at(-1).text, "第一段，第二段，结束。");

  const history = conversationRestMessages({
    id: "c",
    turns: [t],
    createdAt: 1,
    updatedAt: 1,
  } as Conversation);
  assert.equal(history.messages[1].content.at(-1).text, "第一段，第二段，结束。");
});

test("cited replies stream incrementally, hide OpenAI markers, attach final Unicode citation spans and reload identically", () => {
  const marker = "\uE200cite\uE202turn0search1\uE201";
  const s = new RestCompletionTextStream();
  const reply: Item = {
    id: "reply",
    type: "agentMessage",
    text: "😀 ",
    lifecycleStatus: "inProgress",
  };
  const t = turn([reply], "inProgress");

  s.update(t, "h", "a", "m");
  assert.equal(reduce(s)[0].text, "😀 ");
  assert.deepEqual(reduce(s)[0].citations, []);

  reply.text = `😀 cited${marker.slice(0, 7)}`;
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s)[0].text, "😀 cited");
  assert.equal(
    s.events.filter((e) => e.event === "content_block_retract").length,
    0,
  );

  reply.text = `😀 cited${marker} end`;
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s)[0].text, "😀 cited end");
  assert.equal(
    s.events.filter((e) => e.event === "content_block_retract").length,
    0,
  );

  reply.citations = [
    { url: "https://example.test/page", title: "Page", start: 3, end: 8 },
  ];
  reply.lifecycleStatus = "completed";
  s.update(t, "h", "a", "m");

  assert.equal(
    s.events.filter((e) => e.event === "content_block_retract").length,
    1,
  );
  const block = reduce(s)[0];
  assert.equal(block.text, "😀 cited end");
  assert.equal(block.citations[0].start_index, 2);
  assert.equal(block.citations[0].end_index, 7);
  assert.equal(block.citations[0].metadata.type, "webpage_metadata");
  assert.equal(s.done, false);

  t.status = "completed";
  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");

  const history = conversationRestMessages({
    id: "c",
    turns: [t],
    createdAt: 1,
    updatedAt: 1,
  } as Conversation);
  assert.equal(history.messages[1].content[0].text, block.text);
  assert.deepEqual(history.messages[1].content[0].citations, block.citations);
});

test("citation finalization fails closed atomically on tampering, post-close mutation, oversized citation payloads, invalid URL or surrogate split", () => {
  const mutatedText = new RestCompletionTextStream();
  const mt = turn(
    [{ id: "r", type: "agentMessage", text: "Alpha", lifecycleStatus: "inProgress" }],
    "inProgress",
  );
  mutatedText.update(mt, "h", "a", "m");
  mt.items[0].text = "Omega";
  mt.items[0].citations = [{ url: "https://example.test", start: 0, end: 5 }];
  mt.items[0].lifecycleStatus = "completed";
  mutatedText.update(mt, "h", "a", "m");
  assert.equal(mutatedText.events.at(-1)?.event, "error");
  assert.equal(
    mutatedText.events.filter((e) => e.event === "content_block_retract").length,
    0,
  );

  const oversized = new RestCompletionTextStream();
  const ot = turn(
    [{ id: "r", type: "agentMessage", text: "Delivered text", lifecycleStatus: "inProgress" }],
    "inProgress",
  );
  oversized.update(ot, "h", "a", "m");
  ot.items[0].citations = Array.from({ length: 120 }, (_, i) => ({
    url: `https://example.test/${i}`,
    title: "T".repeat(2000),
    start: 0,
    end: 9,
  }));
  ot.items[0].lifecycleStatus = "completed";
  oversized.update(ot, "h", "a", "m");
  assert.equal(oversized.events.at(-1)?.event, "error");
  assert.equal(
    oversized.events.filter((e) => e.event === "content_block_retract").length,
    0,
  );
  assert.equal(reduce(oversized)[0].text, "Delivered text");

  // Late webSources citations arriving after item/completed on the final block
  // (whose prior start had citations: []) atomically retract and attach citations.
  const lateCitations = new RestCompletionTextStream();
  const lt = turn(
    [{ id: "r", type: "agentMessage", text: "Done", lifecycleStatus: "completed" }],
    "inProgress",
  );
  lateCitations.update(lt, "h", "a", "m");
  assert.equal(reduce(lateCitations)[0].citations.length, 0);
  lt.items[0].citations = [{ url: "https://example.test", start: 0, end: 4 }];
  lateCitations.update(lt, "h", "a", "m");
  assert.equal(lateCitations.events.at(-1)?.event, "content_block_stop");
  assert.equal(reduce(lateCitations)[0].citations.length, 1);
  // Mutating citations a second time after publication still fails closed.
  lt.items[0].citations = [{ url: "https://other.test", start: 0, end: 4 }];
  lateCitations.update(lt, "h", "a", "m");
  assert.equal(lateCitations.events.at(-1)?.event, "error");

  // Mutating text after close still fails closed.
  const closedTextMutation = new RestCompletionTextStream();
  const ctm = turn(
    [{ id: "r", type: "agentMessage", text: "Done", lifecycleStatus: "completed" }],
    "inProgress",
  );
  closedTextMutation.update(ctm, "h", "a", "m");
  ctm.items[0].text = "Done!";
  ctm.items[0].citations = [{ url: "https://example.test", start: 0, end: 5 }];
  closedTextMutation.update(ctm, "h", "a", "m");
  assert.equal(closedTextMutation.events.at(-1)?.event, "error");

  // Malformed URLs and surrogate-splitting citations are safely filtered out
  // instead of crashing the stream or returning HTTP 501.
  for (const citation of [
    { url: "javascript:alert(1)", start: 0, end: 2 },
    { url: "https://example.test", start: 1, end: 2 },
  ]) {
    const filtered = new RestCompletionTextStream();
    filtered.update(
      turn([{ id: "t", type: "agentMessage", text: "😀", citations: [citation] }]),
      "h",
      "a",
      "m",
    );
    assert.equal(filtered.events.at(-1)?.event, "message_stop");
    assert.deepEqual(reduce(filtered)[0].citations, []);
  }
});

test("large streamed cited reply uses bounded chunks and reduces identically", () => {
  const half = "x".repeat(150 * 1024);
  const s = new RestCompletionTextStream();
  const t = turn(
    [{ id: "large", type: "agentMessage", text: half, lifecycleStatus: "inProgress" }],
    "inProgress",
  );
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s)[0].text.length, half.length);

  t.items[0].text = half + half;
  t.items[0].citations = [{ url: "https://example.test", start: 0, end: 5 }];
  t.items[0].lifecycleStatus = "completed";
  t.status = "completed";
  s.update(t, "h", "a", "m");

  assert.equal(s.events.at(-1)?.event, "message_stop");
  let cursor = 0;
  while (cursor < s.events.length) {
    const batch = s.batch(cursor);
    assert.ok(batch.cursor > cursor);
    cursor = batch.cursor;
  }
  const restored = reduce(s)[0];
  assert.equal(restored.text.length, 300 * 1024);
  assert.equal(restored.citations[0].end_index, 5);
});

test("recorded imageView, imageGeneration, collabAgentToolCall and turn metadata stream and reload identically without leaks", () => {
  const s = new RestCompletionTextStream();
  const baseView: Item = {
    id: "view-1",
    type: "imageView",
    path: "/var/lib/claudex-runner/users/1/profile/spaces/s1/workspace/photo.png",
    lifecycleStatus: "completed",
  };
  const winView: Item = {
    id: "view-2",
    type: "imageView",
    path: "C:\\Users\\a\\secret\\pic.png",
    lifecycleStatus: "completed",
  };
  const failedView: Item = {
    id: "view-3",
    type: "imageView",
    error: "unreadable image",
    lifecycleStatus: "failed",
  };
  const livePlan: Item = {
    id: "plan-1",
    type: "taskPlan",
    plan: [{ step: "inspect image", status: "inProgress" }],
  };
  const generating: Item = {
    id: "gen-1",
    type: "imageGeneration",
    status: "generating",
    lifecycleStatus: "inProgress",
  };
  s.update(turn([livePlan, baseView, generating], "inProgress"), "h", "a", "m");
  assert.equal(
    s.events.some((e) => e.event === "error"),
    false,
  );

  const generated: Item = {
    id: "gen-1",
    type: "imageGeneration",
    status: "completed",
    savedPath: "/var/lib/claudex-runner/users/1/profile/spaces/s1/generated/ig_1.png",
    lifecycleStatus: "completed",
  };
  const pendingCollab: Item = {
    id: "collab-1",
    type: "collabAgentToolCall",
    lifecycleStatus: "inProgress",
  };
  s.update(
    turn(
      [
        { id: "compact-1", type: "contextCompaction", lifecycleStatus: "completed" },
        { ...livePlan, plan: [{ step: "inspect image", status: "completed" }] },
        baseView,
        generated,
        winView,
        failedView,
        pendingCollab,
      ],
      "inProgress",
    ),
    "h",
    "a",
    "m",
  );
  assert.equal(
    s.events.some((e) => e.event === "error"),
    false,
  );

  const finalTurn = turn(
    [
      { id: "compact-1", type: "contextCompaction", lifecycleStatus: "completed" },
      { ...livePlan, plan: [{ step: "inspect image", status: "completed" }] },
      baseView,
      generated,
      winView,
      failedView,
      { id: "steer-1", type: "userMessage", text: "follow-up steer", steered: true, lifecycleStatus: "completed" },
      { id: "sub-1", type: "subAgentActivity", kind: "started", lifecycleStatus: "completed" },
      { id: "collab-1", type: "collabAgentToolCall", tool: "workflow", status: "completed", lifecycleStatus: "completed" },
      { id: "collab-2", type: "collabAgentToolCall", tool: "wait", status: "failed", lifecycleStatus: "completed" },
      { id: "reply-1", type: "agentMessage", text: "图片已生成。", lifecycleStatus: "completed" },
    ],
    "completed",
  );
  s.update(finalTurn, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");

  const blocks = reduce(s);
  assert.deepEqual(
    blocks.map((b) => [b.type, b.name ?? null, b.is_error ?? null]),
    [
      ["tool_use", "Read", null],
      ["tool_result", "Read", false],
      ["tool_use", "ImageGeneration", null],
      ["tool_result", "ImageGeneration", false],
      ["tool_use", "Read", null],
      ["tool_result", "Read", false],
      ["tool_use", "Read", null],
      ["tool_result", "Read", true],
      ["tool_use", "Workflow", null],
      ["tool_result", "Workflow", false],
      ["tool_use", "wait", null],
      ["tool_result", "wait", true],
      ["text", null, null],
    ],
  );
  assert.equal(JSON.parse(blocks[0].buffered_input).file_path, "photo.png");
  assert.equal(JSON.parse(blocks[3].content[0].text).file, "ig_1.png");
  assert.equal(JSON.parse(blocks[4].buffered_input).file_path, "pic.png");
  assert.equal(JSON.parse(blocks[7].content[0].text).viewedImage, false);
  assert.equal(JSON.parse(blocks[11].content[0].text).status, "failed");
  assert.equal(JSON.stringify(blocks).includes("/var/lib/claudex-runner"), false);
  assert.equal(JSON.stringify(blocks).includes("C:\\Users"), false);

  const history = conversationRestMessages({
    id: "c",
    turns: [finalTurn],
    createdAt: 1,
    updatedAt: 1,
  } as Conversation);
  const restBlocks = history.messages[1].content;
  assert.deepEqual(
    restBlocks.map((b: any) => [b.type, b.name ?? null, b.is_error ?? null]),
    blocks.map((b) => [b.type, b.name ?? null, b.is_error ?? null]),
  );
  assert.equal(restBlocks[0].input.file_path, "photo.png");
  assert.equal(JSON.parse(restBlocks[3].content[0].text).file, "ig_1.png");
  assert.equal(JSON.parse(restBlocks[11].content[0].text).status, "failed");
  assert.equal(restBlocks.at(-1).text, "图片已生成。");
  assert.equal(JSON.stringify(restBlocks).includes("/var/lib/claudex-runner"), false);

  const invalidItems: Item[] = [
    { id: "bad-type", type: "unknownItemType" as any },
    { id: "bad-root-view", type: "imageView", path: "/", lifecycleStatus: "completed" },
    { id: "bad-collab", type: "collabAgentToolCall", tool: "  ", status: "completed", lifecycleStatus: "completed" },
  ];
  for (const invalidItem of invalidItems) {
    const bad = new RestCompletionTextStream();
    bad.update(turn([invalidItem]), "h", "a", "m");
    assert.equal(bad.events.at(-1)?.event, "error");
  }
});

test("dynamicToolCall contentItems/success, stringified or non-object arguments stream and reload cleanly", () => {
  const s = new RestCompletionTextStream();
  const t = turn(
    [
      {
        id: "dyn-1",
        type: "dynamicToolCall",
        tool: "offer_next_step_v0",
        arguments: '{"label":"Continue"}',
        contentItems: [{ type: "inputText", text: "offered" }],
        success: true,
        lifecycleStatus: "completed",
      },
      {
        id: "dyn-2",
        type: "dynamicToolCall",
        tool: "search_connector_directory",
        arguments: ["calendar", "drive"],
        contentItems: null,
        success: false,
        lifecycleStatus: "completed",
      },
      {
        id: "reply",
        type: "agentMessage",
        text: "Done.",
        lifecycleStatus: "completed",
      },
    ],
    "completed",
  );
  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");
  const blocks = reduce(s);
  assert.deepEqual(JSON.parse(blocks[0].buffered_input), { label: "Continue" });
  assert.deepEqual(JSON.parse(blocks[1].content[0].text), {
    contentItems: [{ type: "inputText", text: "offered" }],
    success: true,
  });
  assert.equal(blocks[1].is_error, false);
  assert.deepEqual(JSON.parse(blocks[2].buffered_input), {
    value: ["calendar", "drive"],
  });
  assert.equal(blocks[3].is_error, true);

  const history = conversationRestMessages({
    id: "c",
    turns: [t],
    createdAt: 1,
    updatedAt: 1,
  } as Conversation);
  assert.deepEqual(history.messages[1].content[0].input, { label: "Continue" });
  assert.deepEqual(history.messages[1].content[2].input, {
    value: ["calendar", "drive"],
  });
});

test("Codex reasoning with content string array and sparse null summary projects cleanly while agentMessage rich content stays rejected", () => {
  const s = new RestCompletionTextStream();
  const t = turn(
    [
      {
        id: "r1",
        type: "reasoning",
        content: ["Raw thought 1", "Raw thought 2"],
        summary: [null as any, "Summary A", undefined as any, "Summary B"],
        lifecycleStatus: "completed",
      },
      {
        id: "a1",
        type: "agentMessage",
        text: "Final answer.",
        lifecycleStatus: "completed",
      },
    ],
    "completed",
  );
  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");
  const blocks = reduce(s);
  assert.equal(blocks[0].type, "thinking");
  assert.equal(blocks[0].thinking, "Raw thought 1\nRaw thought 2");
  assert.deepEqual(blocks[0].summaries, [
    { summary: "Summary A" },
    { summary: "Summary B" },
  ]);

  const richAgent = new RestCompletionTextStream();
  richAgent.update(
    turn([{ id: "a-rich", type: "agentMessage", text: "hi", content: [{ type: "image" }] }]),
    "h",
    "a",
    "m",
  );
  assert.equal(richAgent.events.at(-1)?.event, "error");
});

test("plan, sleep, peerMessage, hookPrompt, agentNotice, review and worktree items project or skip without 501", () => {
  const s = new RestCompletionTextStream();
  const t = turn(
    [
      { id: "hook-1", type: "hookPrompt", text: "hook", lifecycleStatus: "completed" },
      { id: "enter-1", type: "enteredReviewMode", lifecycleStatus: "completed" },
      { id: "plan-1", type: "plan", text: "Step 1: inspect", lifecycleStatus: "completed" },
      { id: "sleep-1", type: "sleep", durationMs: 1500, lifecycleStatus: "completed" },
      { id: "peer-1", type: "peerMessage", text: "subagent done", lifecycleStatus: "completed" },
      { id: "notice-1", type: "agentNotice", notice: "agents_killed", lifecycleStatus: "completed" },
      { id: "exit-1", type: "exitedReviewMode", review: "ok", lifecycleStatus: "completed" },
      { id: "wt-1", type: "worktreeNotice", text: "created", lifecycleStatus: "completed" },
      { id: "reply-1", type: "agentMessage", text: "All set.", lifecycleStatus: "completed" },
    ],
    "completed",
  );
  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");
  const blocks = reduce(s);
  assert.deepEqual(
    blocks.map((b) => [b.type, b.name ?? null, b.text ?? null]),
    [
      ["text", null, "Step 1: inspect"],
      ["tool_use", "Sleep", null],
      ["tool_result", "Sleep", null],
      ["text", null, "All set."],
    ],
  );
  assert.deepEqual(JSON.parse(blocks[2].content[0].text), { durationMs: 1500 });

  const history = conversationRestMessages({
    id: "c",
    turns: [t],
    createdAt: 1,
    updatedAt: 1,
  } as Conversation);
  assert.equal(history.messages[1].content.length, 4);
});

test("gatewayFallback prefix splice (settleOrphanSearches / settleGeneratedImages) retracts cleanly instead of crashing", () => {
  const s = new RestCompletionTextStream();
  const reply: Item = {
    id: "reply",
    type: "agentMessage",
    text: "Streaming answer",
    lifecycleStatus: "inProgress",
  };
  const t = turn([reply], "inProgress");
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s)[0].text, "Streaming answer");

  // Simulate settleOrphanSearches & settleGeneratedImages splicing gatewayFallback items before reply at turn/completed.
  t.items.splice(
    0,
    0,
    {
      id: "ws-orphan",
      type: "webSearch",
      query: "latest docs",
      action: { type: "search", query: "latest docs" },
      sources: [{ url: "https://example.test/docs", title: "Docs" }],
      status: "completed",
      lifecycleStatus: "completed",
      gatewayFallback: true,
    },
    {
      id: "img-fallback",
      type: "imageGeneration",
      savedPath: "/tmp/out.png",
      revisedPrompt: "A crisp diagram",
      status: "completed",
      lifecycleStatus: "completed",
      gatewayFallback: true,
    },
  );
  reply.text = "Streaming answer complete.";
  reply.citations = [{ url: "https://example.test/docs", title: "Docs", start: 0, end: 9 }];
  reply.lifecycleStatus = "completed";
  t.status = "completed";

  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");
  assert.equal(s.events.some((e) => e.event === "error"), false);
  const blocks = reduce(s);
  assert.deepEqual(
    blocks.map((b) => [b.type, b.name ?? null]),
    [
      ["tool_use", "WebSearch"],
      ["tool_result", "WebSearch"],
      ["tool_use", "ImageGeneration"],
      ["tool_result", "ImageGeneration"],
      ["text", null],
    ],
  );
  assert.equal(JSON.parse(blocks[3].content[0].text).revisedPrompt, "A crisp diagram");
  assert.equal(blocks[4].text, "Streaming answer complete.");
  assert.equal(blocks[4].citations.length, 1);

  // Splicing a non-gatewayFallback block before an open block still fails closed.
  const bad = new RestCompletionTextStream();
  const bt = turn([{ id: "r", type: "agentMessage", text: "Hi", lifecycleStatus: "inProgress" }], "inProgress");
  bad.update(bt, "h", "a", "m");
  bt.items.unshift({
    id: "sneaky",
    type: "webSearch",
    query: "x",
    status: "completed",
    lifecycleStatus: "completed",
  });
  bt.status = "completed";
  bad.update(bt, "h", "a", "m");
  assert.equal(bad.events.at(-1)?.event, "error");
});

test("projectWebCitationText streams after closed backticks/fences and only holds back for unclosed backticks in the current block", () => {
  const m = "\uE200cite\uE202turn0search1\uE201";

  // Closed inline code before citation streams immediately while appendOnly=true.
  const afterClosedInline = projectWebCitationText(
    `Run \`npm test\` first. Details${m} continue streaming.`,
    true,
  );
  assert.equal(afterClosedInline.text, "Run `npm test` first. Details continue streaming.");

  // Closed fenced code block before citation streams immediately while appendOnly=true.
  const afterClosedFence = projectWebCitationText(
    `\`\`\`ts\nconst x = 1;\n\`\`\`\nSummary${m} stays live.`,
    true,
  );
  assert.equal(afterClosedFence.text, "```ts\nconst x = 1;\n```\nSummary stays live.");

  // Escaped backtick before citation streams immediately.
  const afterEscaped = projectWebCitationText(
    `Escaped \\\` tick. Info${m} live.`,
    true,
  );
  assert.equal(afterEscaped.text, "Escaped \\` tick. Info live.");

  // Unclosed backtick in an earlier paragraph cannot affect a later paragraph.
  const earlierPara = projectWebCitationText(
    `Para 1 \`unclosed\n\nPara 2 cited${m} live.`,
    true,
  );
  assert.equal(earlierPara.text, "Para 1 `unclosed\n\nPara 2 cited live.");

  // Unclosed backtick in the SAME paragraph holds back at the marker start while appendOnly=true.
  const unclosed = projectWebCitationText(
    `Literal \`code ${m} trailing`,
    true,
  );
  assert.equal(unclosed.text, "Literal `code ");
  // Once closed, the marker stays literal inside InlineCode (preserving append-only prefix!).
  const closedLater = projectWebCitationText(
    `Literal \`code ${m} trailing\``,
    false,
  );
  assert.ok(closedLater.text.startsWith(unclosed.text));
  assert.equal(closedLater.text, `Literal \`code ${m} trailing\``);
});

test("openOfficialCompletion accepts mcp_elicitation events and retries transient 503 polls", async () => {
  const org = "11111111-1111-4111-8111-111111111111";
  const chat = "22222222-2222-4222-8222-222222222222";
  const op = "33333333-3333-4333-8333-333333333333";
  const req = {
    method: "POST" as const,
    path: `/api/organizations/${org}/chat_conversations/${chat}/completion`,
    contentType: "application/json",
    body: new TextEncoder().encode("{}"),
  };
  const encodeBatch = (cursor: number, events: { event: string; data: unknown }[], done = false) => ({
    status: 200,
    contentType: "application/json",
    body: new TextEncoder().encode(JSON.stringify({ operation_id: op, cursor, events, done })),
  });
  let reads = 0;
  const response = await openOfficialCompletion(
    req,
    new AbortController().signal,
    async () => {
      reads++;
      if (reads === 1) {
        return {
          status: 503,
          contentType: "application/json",
          body: new TextEncoder().encode('{"error":"temporarily unavailable"}'),
        };
      }
      if (reads === 2) {
        return encodeBatch(3, [
          { event: "mcp_elicitation", data: { type: "mcp_elicitation", tool_use_id: "t1", elicitation_id: "e1" } },
          { event: "mcp_elicitation_complete", data: { type: "mcp_elicitation_complete", tool_use_id: "t1" } },
        ]);
      }
      return encodeBatch(4, [{ event: "message_stop", data: { type: "message_stop" } }], true);
    },
    async () => encodeBatch(1, [{ event: "message_start", data: { type: "message_start" } }]),
    () => () => {},
    { pollMs: 2, deadlineMs: 1000 },
  );
  const sse = await response.text();
  assert.match(sse, /event: mcp_elicitation\n/);
  assert.match(sse, /event: mcp_elicitation_complete\n/);
  assert.match(sse, /event: message_stop\n/);
  assert.doesNotMatch(sse, /event: error\n/);
  assert.equal(reads, 3);
});

test("hardening: oversized tool outputs truncate safely, pre-start/interrupted/legacy/cancelled tools project, >4096 events succeed, and willRetry deduplicates item.id", () => {
  // 1. Oversized tool output (200 KB commandExecution with emoji + 150 KB mcpToolCall) truncates <= 64 KiB UTF-8 surrogate-safely.
  const emojiChunk = "😀".repeat(40_000); // 160 KB UTF-8
  const hugeMcp = { payload: "x".repeat(150 * 1024) };
  const hugeTurn = turn([
    {
      id: "cmd-1",
      type: "commandExecution",
      command: "cat big.log",
      aggregatedOutput: emojiChunk,
      exitCode: 0,
      lifecycleStatus: "completed",
    },
    {
      id: "mcp-big",
      type: "mcpToolCall",
      tool: "fetch_doc",
      arguments: {},
      result: hugeMcp,
      lifecycleStatus: "completed",
    },
  ]);
  const hugeStream = new RestCompletionTextStream();
  hugeStream.update(hugeTurn, "h", "a", "m");
  assert.equal(hugeStream.events.at(-1)?.event, "message_stop");
  const hugeBlocks = reduce(hugeStream);
  const cmdResultText = hugeBlocks[1].content[0].text;
  assert.ok(Buffer.byteLength(cmdResultText, "utf8") <= 64 * 1024);
  assert.ok(cmdResultText.includes("...[truncated]"));
  assert.equal(JSON.parse(cmdResultText).exitCode, 0);
  const mcpResultText = hugeBlocks[3].content[0].text;
  assert.ok(Buffer.byteLength(mcpResultText, "utf8") <= 64 * 1024);
  assert.ok(mcpResultText.includes("...[truncated]"));

  // 2. Pre-start mcpToolCall (missing tool while inProgress), interrupted/cancelled tools, and legacy webSearch/imageView/imageGeneration.
  const preStartStream = new RestCompletionTextStream();
  const preTurn = turn(
    [{ id: "mcp-pre", type: "mcpToolCall", status: "inProgress", lifecycleStatus: "inProgress", progress: "starting" }],
    "inProgress",
  );
  preStartStream.update(preTurn, "h", "a", "m");
  assert.equal(preStartStream.events.some((e) => e.event === "error"), false);

  const legacyBlocks = completionBlocks(
    turn([
      { id: "mcp-interrupted", type: "mcpToolCall", status: "interrupted", lifecycleStatus: "interrupted" },
      { id: "mcp-cancelled", type: "mcpToolCall", tool: "lookup", status: "cancelled" },
      { id: "ws-legacy", type: "webSearch", query: "old query" },
      { id: "iv-legacy", type: "imageView", path: "/a/b/img.png" },
      { id: "ig-legacy", type: "imageGeneration", status: "incomplete", failure: "safety filter" },
    ]),
  );
  assert.equal(legacyBlocks[0].start.name, "MCP tool");
  assert.equal(legacyBlocks[1].start.is_error, true);
  assert.equal(legacyBlocks[3].start.is_error, true);
  assert.equal(legacyBlocks[4].start.name, "WebSearch");
  assert.equal(legacyBlocks[6].start.name, "Read");
  assert.equal(legacyBlocks[9].start.is_error, true);
  assert.match(JSON.stringify(legacyBlocks[9].start), /safety filter/);

  // 3. RestCompletionTextStream accepts > 4,096 events (up to 32,768) without hitting the old cap.
  const longStream = new RestCompletionTextStream();
  const longItem: Item = { id: "long", type: "agentMessage", text: "", lifecycleStatus: "inProgress" };
  const longTurn = turn([longItem], "inProgress");
  for (let i = 0; i < 4500; i++) {
    longItem.text += "a";
    longStream.update(longTurn, "h", "a", "m");
  }
  longItem.lifecycleStatus = "completed";
  longTurn.status = "completed";
  longStream.update(longTurn, "h", "a", "m");
  assert.equal(longStream.events.at(-1)?.event, "message_stop");
  assert.ok(longStream.events.length > 4500);

  // 4. engine-events willRetry + interrupted deduplicates item.id when retry opens an empty agentMessage with the same id.
  const mockEngine: any = {
    refusalText: () => undefined,
    clearApprovals: () => {},
    recordOutputFiles: () => {},
    steers: new Map(),
  };
  const conv: any = { id: "c1", mode: "chat", model: "m", turns: [] };
  const retryTurn = turn(
    [{ id: "msg-dup", type: "agentMessage", text: "Partial before retry", lifecycleStatus: "inProgress" }],
    "inProgress",
  );
  retryTurn.id = "t-retry";
  conv.turns.push(retryTurn);
  applyTurnEvent.call(mockEngine, conv, retryTurn, "error", {
    turnId: "t-retry",
    willRetry: true,
    error: { message: "stream dropped" },
  });
  // Retry starts an empty agentMessage with the same item.id before user interrupts.
  retryTurn.items.push({ id: "msg-dup", type: "agentMessage", text: "", lifecycleStatus: "inProgress" });
  applyTurnEvent.call(mockEngine, conv, retryTurn, "turn/completed", {
    turn: { id: "t-retry", status: "interrupted" },
  });
  assert.equal(retryTurn.items.filter((i) => i.id === "msg-dup").length, 1);
  assert.equal(retryTurn.items[0].text, "Partial before retry");
  assert.equal(completionBlocks(retryTurn)[0].text, "Partial before retry");
});


test("Chat streams final search queries and late sources, then reopens the same links", () => {
  const s = new RestCompletionTextStream();
  const t = turn([{ id: "s", type: "webSearch", query: "", action: { type: "search" }, lifecycleStatus: "inProgress" }], "inProgress");
  const update = () => s.update(t, "h", "a", "m");
  update();
  t.items[0].query = "CAA";
  update();
  assert.equal(reduce(s)[0].partial_json, "");

  t.items[0].action = { type: "search", queries: ["CAA", "FIB"] };
  t.items[0].lifecycleStatus = "completed";
  t.items.push({ id: "reply", type: "agentMessage", text: "Reading", lifecycleStatus: "inProgress" });
  update();
  assert.deepEqual(JSON.parse(reduce(s)[0].buffered_input), { query: "CAA · FIB" });
  assert.doesNotMatch(reduce(s)[1].content[0].text, /Links: /);
  const source = { title: "DNS", url: "https://example.test/dns" };
  t.items[0].sources = [source];
  t.items[1].text += " complete";
  t.status = "completed";
  update();
  assert.equal(s.events.at(-1)?.event, "message_stop");
  const blocks = reduce(s);
  assert.deepEqual(JSON.parse(blocks[1].content[0].text.split("Links: ")[1]), [source]);
  assert.equal(blocks[2].text, "Reading complete");
  const history = conversationRestMessages({ id: "c", createdAt: 1, updatedAt: 1, turns: [t] } as Conversation);
  const restored = history.messages.find(message => message.sender === "assistant")!;
  assert.deepEqual(restored.content[0].input, { query: "CAA · FIB" });
  assert.deepEqual(restored.content[1].content, blocks[1].content);
});

test("late sources for openPage and findInPage update WebFetch without losing the reply", () => {
  const source = { title: "DNS", url: "https://example.test/dns" };
  const t = turn([
    { id: "open", type: "webSearch", action: { type: "openPage", url: source.url }, lifecycleStatus: "completed" },
    { id: "find", type: "webSearch", action: { type: "findInPage", url: source.url, pattern: "CAA" }, lifecycleStatus: "completed" },
    { id: "reply", type: "agentMessage", text: "Reading", lifecycleStatus: "inProgress" },
  ], "inProgress");
  const s = new RestCompletionTextStream();
  s.update(t, "h", "a", "m");
  assert.equal(reduce(s)[4].text, "Reading");
  t.items[0].sources = [source];
  t.items[1].sources = [source];
  t.items[2].text += " complete";
  t.status = "completed";
  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");
  const blocks = reduce(s);
  const history = conversationRestMessages({ id: "c", createdAt: 1, turns: [t] } as Conversation);
  for (const index of [1, 3]) {
    assert.equal(blocks[index].name, "WebFetch");
    assert.deepEqual(JSON.parse(blocks[index].content[0].text).sources, [source]);
    assert.deepEqual(history.messages[1].content[index], blocks[index]);
  }
  assert.equal(blocks[4].text, "Reading complete");

  const changed = new RestCompletionTextStream();
  t.status = "inProgress";
  changed.update(t, "h", "a", "m");
  t.items[0].action.url = "https://example.test/another-page";
  changed.update(t, "h", "a", "m");
  assert.equal(changed.events.at(-1)?.event, "error");
});

function retryReply(c: Conversation, t: Turn, delta: string) {
  const send = (method: string, params: object) =>
    applyTurnEvent.call({} as Engine, c, t, method, { turnId: t.id, ...params });
  send("error", { willRetry: true, error: { message: "Reconnecting... 1/5" } });
  send("item/agentMessage/delta", { itemId: "reply", delta });
}

test("a Codex retry between reads replaces only the open message even when its id is reused", () => {
  const t = turn([
    { id: "intro", type: "agentMessage", text: "Intro", lifecycleStatus: "completed" },
    { id: "reply", type: "agentMessage", text: "Partial", lifecycleStatus: "inProgress" },
  ], "inProgress");
  const c = { id: "c", mode: "chat", createdAt: 1, turns: [t] } as Conversation;
  const s = new RestCompletionTextStream();
  const update = () => s.update(structuredClone(t), "h", "a", "m");
  update();
  retryReply(c, t, "New");
  assert.equal(t.streamRetry, undefined);
  update();
  assert.deepEqual(reduce(s).map(block => block.text), ["Intro", "New"]);
  t.items[1].text += " answer";
  t.status = "completed";
  update();
  assert.equal(s.events.at(-1)?.event, "message_stop");
  assert.deepEqual(s.events.filter(e => e.event === "content_block_retract").map(e => e.data.from_index), [1]);
  assert.deepEqual(reduce(s).map(block => block.text), ["Intro", "New answer"]);
  assert.equal(conversationRestMessages(c).messages[1].text, "Intro\n\nNew answer");

  const changed = new RestCompletionTextStream();
  t.status = "inProgress";
  changed.update(t, "h", "a", "m");
  t.items[1].text = "Unexpected rewrite";
  changed.update(t, "h", "a", "m");
  assert.equal(changed.events.at(-1)?.event, "error");
});

test("a retry and a late source in the same read restore one answer", () => {
  const source = { title: "DNS", url: "https://example.test/dns" };
  const t = turn([
    { id: "fetch", type: "webSearch", action: { type: "openPage", url: source.url }, lifecycleStatus: "completed" },
    { id: "reply", type: "agentMessage", text: "Partial", lifecycleStatus: "inProgress" },
  ], "inProgress");
  const s = new RestCompletionTextStream();
  s.update(t, "h", "a", "m");
  t.items[0].sources = [source];
  retryReply({ id: "c", mode: "chat", createdAt: 1, turns: [t] } as Conversation, t, "Replacement");
  t.status = "completed";
  s.update(t, "h", "a", "m");
  assert.equal(s.events.at(-1)?.event, "message_stop");
  const blocks = reduce(s);
  assert.deepEqual(JSON.parse(blocks[1].content[0].text).sources, [source]);
  assert.deepEqual(blocks.filter(block => block.type === "text").map(block => block.text), ["Replacement"]);
});

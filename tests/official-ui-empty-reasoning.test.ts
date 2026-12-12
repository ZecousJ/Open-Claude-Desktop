import test from "node:test";
import assert from "node:assert/strict";
import { completionBlocks } from "../electron/official-ui/api/completion-content";
import { conversationRestMessages } from "../electron/official-ui/api/conversations";
import { RestCompletionTextStream } from "../electron/official-ui/api/rest-completion-stream";
import { isDownloadsPath } from "../src/downloads/apps";

const makeTurn = (items: any[], status: "inProgress" | "completed" = "completed") =>
  ({
    id: "turn-1",
    prompt: "123",
    status,
    createdAt: 1_700_000_000_000,
    items,
  }) as any;

test("empty reasoning items never emit dead thinking blocks in live stream or saved history", () => {
  const emptyReasoning = {
    id: "rs-empty",
    type: "reasoning",
    summary: [],
    content: [],
    status: "inProgress",
  };
  const reply = {
    id: "msg-1",
    type: "agentMessage",
    text: "我在，有什么需要帮忙的？",
    status: "completed",
  };

  // In-progress empty reasoning emits zero thinking blocks and holds prefix cleanly.
  assert.deepEqual(completionBlocks(makeTurn([emptyReasoning], "inProgress")), []);

  // Completed turn with empty reasoning + reply emits only the text block.
  const finishedTurn = makeTurn([{ ...emptyReasoning, status: "completed" }, reply], "completed");
  const blocks = completionBlocks(finishedTurn);
  assert.deepEqual(
    blocks.map((block) => block.start.type),
    ["text"],
  );

  // Live stream transitions from empty reasoning -> completed reply without error or thinking block.
  const stream = new RestCompletionTextStream();
  stream.update(makeTurn([emptyReasoning], "inProgress"), "h-1", "a-1", "gpt-6.2");
  stream.update(finishedTurn, "h-1", "a-1", "gpt-6.2");
  const blockStarts = stream.events
    .filter((event) => event.event === "content_block_start")
    .map((event) => (event.data.content_block as any).type);
  assert.deepEqual(blockStarts, ["text"]);
  assert.equal(stream.events.at(-1)?.event, "message_stop");

  // Reopened conversation history also omits the empty thinking block.
  const { messages } = conversationRestMessages({
    id: "conv-1",
    turns: [finishedTurn],
  } as any);
  const assistant = messages.find((message: any) => message.sender === "assistant");
  assert.ok(assistant);
  assert.deepEqual(
    assistant.content.map((block: any) => block.type),
    ["text"],
  );
});

test("non-empty reasoning items still emit thinking blocks normally", () => {
  const turn = makeTurn(
    [
      {
        id: "rs-real",
        type: "reasoning",
        summary: ["Checking workspace"],
        content: ["Inspecting config files"],
        status: "completed",
      },
      {
        id: "msg-2",
        type: "agentMessage",
        text: "Done.",
        status: "completed",
      },
    ],
    "completed",
  );
  const blocks = completionBlocks(turn);
  assert.deepEqual(
    blocks.map((block) => block.start.type),
    ["thinking", "text"],
  );
  assert.equal(blocks[0].text, "Inspecting config files");
});

test("isDownloadsPath matches both /downloads and singular /download", () => {
  assert.equal(isDownloadsPath("/downloads"), true);
  assert.equal(isDownloadsPath("/downloads/"), true);
  assert.equal(isDownloadsPath("/download"), true);
  assert.equal(isDownloadsPath("/download/"), true);
  assert.equal(isDownloadsPath("/Downloads"), true);
  assert.equal(isDownloadsPath("/downloads/extra"), false);
  assert.equal(isDownloadsPath("/new"), false);
});

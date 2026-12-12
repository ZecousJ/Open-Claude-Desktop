import {
  completionBlocks,
  type CompletionBlock,
  type CompletionOutputContext,
} from "./completion-content";
import type { Turn } from "../../../shared/types";
export interface CompletionEvent {
  event: string;
  data: Record<string, unknown>;
}
/** Translate actual turn snapshots into official SSE content events. */
export class RestCompletionTextStream {
  readonly events: CompletionEvent[] = [];
  done = false;
  private blocks: {
    key: string;
    start: string;
    text: string;
    summaries: string[];
    closed: boolean;
    textBlock: boolean;
  }[] = [];
  private readonly elicitations = new Map<string, string>();
  private started = false;
  private messageRetryCount = 0;
  private bytes = 0;
  private push(event: string, data: Record<string, unknown>) {
    this.pushAll([{ event, data }]);
  }
  private pushAll(entries: readonly CompletionEvent[]) {
    let added = 0;
    for (const entry of entries) {
      const size = Buffer.byteLength(JSON.stringify(entry));
      if (size > 200 * 1024) throw Error("Completion stream limit exceeded.");
      added += size;
    }
    if (
      this.bytes + added > 4 * 1024 * 1024 ||
      this.events.length + entries.length > 32768
    )
      throw Error("Completion stream limit exceeded.");
    this.events.push(...entries);
    this.bytes += added;
  }
  private deltaEvents(
    index: number,
    type: unknown,
    delta: string,
  ): CompletionEvent[] {
    const entries: CompletionEvent[] = [];
    const thinking = type === "thinking";
    const tool = type === "tool_use";
    while (delta.length) {
      let size = Math.min(delta.length, 4096);
      const last = delta.charCodeAt(size - 1);
      if (size < delta.length && last >= 0xd800 && last <= 0xdbff) size--;
      entries.push({
        event: "content_block_delta",
        data: {
          type: "content_block_delta",
          index,
          delta: thinking
            ? { type: "thinking_delta", thinking: delta.slice(0, size) }
            : tool
              ? {
                  type: "input_json_delta",
                  partial_json: delta.slice(0, size),
                }
              : { type: "text_delta", text: delta.slice(0, size) },
        },
      });
      delta = delta.slice(size);
    }
    return entries;
  }
  updateElicitations(
    offers: readonly {
      type: string;
      tool_use_id: string;
      elicitation_id: string;
      [key: string]: unknown;
    }[],
  ) {
    if (this.done) return;
    const available = new Set(offers.map((offer) => offer.elicitation_id));
    for (const [id, toolUseId] of this.elicitations) {
      if (!available.has(id)) {
        this.push("mcp_elicitation_complete", {
          type: "mcp_elicitation_complete",
          tool_use_id: toolUseId,
        });
        this.elicitations.delete(id);
      }
    }
    for (const offer of offers) {
      if (this.elicitations.has(offer.elicitation_id)) continue;
      const matches = this.blocks.filter((block) => {
        const start = JSON.parse(block.start);
        return start.type === "tool_use" && start.id === offer.tool_use_id;
      });
      if (matches.length !== 1) continue;
      this.push("mcp_elicitation", offer);
      this.elicitations.set(offer.elicitation_id, offer.tool_use_id);
    }
  }
  private validatedText(block: CompletionBlock): string {
    let next = block.text ?? "";
    const tail = next.charCodeAt(next.length - 1);
    if (tail >= 0xd800 && tail <= 0xdbff && !block.complete)
      next = next.slice(0, -1);
    for (let i = 0; i < next.length; i++) {
      const code = next.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const low = next.charCodeAt(++i);
        if (!(low >= 0xdc00 && low <= 0xdfff))
          throw Error("Invalid UTF-16");
      } else if (code >= 0xdc00 && code <= 0xdfff)
        throw Error("Invalid UTF-16");
    }
    return next;
  }
  private isFinalizingCitations(
    current: RestCompletionTextStream["blocks"][number],
    block: CompletionBlock,
    isLast: boolean,
  ): boolean {
    return (
      current.textBlock &&
      block.complete &&
      isLast &&
      current.key === block.key &&
      block.start.type === "text" &&
      block.start.text === "" &&
      Array.isArray(block.start.citations) &&
      block.start.citations.length > 0 &&
      current.start === JSON.stringify({ ...block.start, citations: [] })
    );
  }
  private isUpdatingOpenToolStart(
    current: RestCompletionTextStream["blocks"][number],
    block: CompletionBlock,
    isLast: boolean,
  ): boolean {
    if (
      !isLast ||
      current.closed ||
      current.key !== block.key ||
      current.text !== "" ||
      block.start.type !== "tool_use"
    )
      return false;
    const prev = JSON.parse(current.start);
    return (
      prev.type === "tool_use" &&
      prev.id === block.start.id &&
      prev.name !== block.start.name
    );
  }
  private revisedWebSearch(
    current: RestCompletionTextStream["blocks"][number],
    block: CompletionBlock,
  ): boolean {
    if (!block.webSearch || current.key !== block.key) return false;
    const prev = JSON.parse(current.start);
    if (prev.name !== block.start.name || prev.type !== block.start.type) return false;
    return prev.type === "tool_use"
      ? prev.id === block.start.id && current.text !== "" && current.text !== block.text
      : prev.tool_use_id === block.start.tool_use_id && current.start !== JSON.stringify(block.start);
  }
  private retractAndReplayFrom(
    content: readonly CompletionBlock[],
    fromIndex: number,
  ) {
    const entries: CompletionEvent[] = [
      {
        event: "content_block_retract",
        data: {
          type: "content_block_retract",
          from_index: fromIndex,
        },
      },
    ];
    const nextBlocks: RestCompletionTextStream["blocks"] = [];
    for (let index = fromIndex; index < content.length; index++) {
      const block = content[index];
      if (index > fromIndex && !nextBlocks[nextBlocks.length - 1].closed)
        throw Error("Previous content is unfinished");
      const next = this.validatedText(block);
      const summaries = block.summaries ?? [];
      entries.push({
        event: "content_block_start",
        data: {
          type: "content_block_start",
          index,
          content_block: block.start,
        },
      });
      entries.push(...this.deltaEvents(index, block.start.type, next));
      for (const summary of summaries) {
        entries.push({
          event: "content_block_delta",
          data: {
            type: "content_block_delta",
            index,
            delta: { type: "thinking_summary_delta", summary: { summary } },
          },
        });
      }
      if (block.complete) {
        entries.push({
          event: "content_block_stop",
          data: {
            type: "content_block_stop",
            index,
            ...(block.start.type === "tool_use"
              ? { buffered_input: next }
              : {}),
          },
        });
        if (block.authRequired) {
          entries.push({
            event: "mcp_auth_required",
            data: {
              type: "mcp_auth_required",
              server_id: block.authRequired.server_id,
              tool_use_id: block.authRequired.tool_use_id,
              error_code: block.authRequired.error_code,
            },
          });
        }
      }
      nextBlocks.push({
        key: block.key,
        start: JSON.stringify(block.start),
        text: next,
        summaries: [...summaries],
        closed: block.complete,
        textBlock: block.start.type === "text",
      });
    }
    this.pushAll(entries);
    this.blocks.splice(fromIndex, this.blocks.length - fromIndex, ...nextBlocks);
  }
  private canReplayTail(
    content: readonly CompletionBlock[],
    afterIndex: number,
  ): boolean {
    for (let idx = afterIndex + 1; idx < this.blocks.length; idx++) {
      const prev = this.blocks[idx];
      const candidate = content[idx];
      if (!candidate || candidate.key !== prev.key) return false;
      if (this.revisedWebSearch(prev, candidate)) continue;
      const shape = JSON.stringify(candidate.start);
      const citationsOnly = this.isFinalizingCitations(prev, candidate, true);
      const openTool = this.isUpdatingOpenToolStart(
        prev,
        candidate,
        idx === this.blocks.length - 1,
      );
      if (!citationsOnly && !openTool && prev.start !== shape) return false;
      const nextText = this.validatedText(candidate);
      const summaries = candidate.summaries ?? [];
      if (
        !nextText.startsWith(prev.text) ||
        summaries.length < prev.summaries.length ||
        prev.summaries.some((v, i) => summaries[i] !== v) ||
        (prev.closed &&
          (nextText !== prev.text ||
            summaries.length !== prev.summaries.length))
      )
        return false;
    }
    return true;
  }
  private tryReemitGatewayFallback(
    turn: Turn,
    content: readonly CompletionBlock[],
    fromIndex: number,
  ): boolean {
    const fallbackKeys = new Set<string>();
    for (const item of turn.items) {
      if (item.gatewayFallback === true) {
        fallbackKeys.add(item.id);
        fallbackKeys.add(`${item.id}:use`);
        fallbackKeys.add(`${item.id}:result`);
      }
    }
    if (!fallbackKeys.size || !fallbackKeys.has(content[fromIndex].key))
      return false;
    let prevIdx = fromIndex;
    let nextIdx = fromIndex;
    while (prevIdx < this.blocks.length && nextIdx < content.length) {
      const prev = this.blocks[prevIdx];
      const candidate = content[nextIdx];
      if (candidate.key === prev.key) {
        const shape = JSON.stringify(candidate.start);
        const citationsOnly = this.isFinalizingCitations(prev, candidate, true);
        if (!citationsOnly && prev.start !== shape) return false;
        const nextText = this.validatedText(candidate);
        const summaries = candidate.summaries ?? [];
        if (
          !nextText.startsWith(prev.text) ||
          summaries.length < prev.summaries.length ||
          prev.summaries.some((v, i) => summaries[i] !== v) ||
          (prev.closed &&
            (nextText !== prev.text ||
              summaries.length !== prev.summaries.length))
        )
          return false;
        prevIdx++;
        nextIdx++;
      } else if (fallbackKeys.has(candidate.key) && candidate.complete) {
        nextIdx++;
      } else {
        return false;
      }
    }
    if (prevIdx !== this.blocks.length) return false;
    this.retractAndReplayFrom(content, fromIndex);
    return true;
  }
  fail(message: string, type = "completion_error") {
    if (this.done) return;
    // Reserve one bounded terminal error even after a content limit.
    this.events.push({
      event: "error",
      data: { type: "error", error: { type, message } },
    });
    this.done = true;
  }
  update(
    turn: Turn,
    humanId: string,
    assistantId: string,
    model: string,
    output?: CompletionOutputContext,
  ) {
    if (this.done) return;
    try {
      if (
        !turn ||
        !["inProgress", "completed", "failed", "interrupted"].includes(
          turn.status,
        ) ||
        !Array.isArray(turn.items) ||
        turn.items.some(
          (item) =>
            !item ||
            typeof item.type !== "string" ||
            (item.type === "agentMessage" && typeof item.text !== "string"),
        )
      ) {
        this.fail("The completion snapshot is invalid.");
        return;
      }
      const content = completionBlocks(turn, output);
      const last = this.blocks.at(-1);
      const retryCount = turn.messageRetryCount ?? 0;
      if (last && !last.closed) {
        const item = turn.items.find(
          (item) => item.id === last.key || `${item.id}:use` === last.key,
        );
        const replaced = retryCount > this.messageRetryCount &&
          last.textBlock && item?.type === "agentMessage" &&
          !content.find(block => block.key === last.key)?.text?.startsWith(last.text);
        if (!item || replaced) {
          this.blocks.pop();
          this.push("content_block_retract", {
            type: "content_block_retract",
            from_index: this.blocks.length,
          });
        }
      }
      this.messageRetryCount = retryCount;
      if (content.length < this.blocks.length)
        throw Error("Content was removed");
      if (!this.started) {
        this.push("message_start", {
          type: "message_start",
          message: {
            uuid: assistantId,
            parent_uuid: humanId,
            role: "assistant",
            model,
            content: [],
          },
        });
        this.started = true;
      }
      for (const [index, block] of content.entries()) {
        const shape = JSON.stringify(block.start);
        let current = this.blocks[index];
        if (!current) {
          if (index > 0 && !this.blocks[index - 1].closed)
            throw Error("Previous content is unfinished");
          this.push("content_block_start", {
            type: "content_block_start",
            index,
            content_block: block.start,
          });
          current = {
            key: block.key,
            start: shape,
            text: "",
            summaries: [],
            closed: false,
            textBlock: block.start.type === "text",
          };
          this.blocks.push(current);
        }
        if (this.revisedWebSearch(current, block)) {
          if (!this.canReplayTail(content, index))
            throw Error("Content changed after delivery");
          this.retractAndReplayFrom(content, index);
          break;
        }
        const finalizingCitations = this.isFinalizingCitations(
          current,
          block,
          true,
        );
        const updatingOpenTool = this.isUpdatingOpenToolStart(
          current,
          block,
          index === this.blocks.length - 1,
        );
        if (
          !finalizingCitations &&
          !updatingOpenTool &&
          (current.key !== block.key || current.start !== shape)
        ) {
          if (
            current.key !== block.key &&
            this.tryReemitGatewayFallback(turn, content, index)
          )
            break;
          throw Error("Content identity changed");
        }
        const next = this.validatedText(block);
        const summaries = block.summaries ?? [];
        if (
          !next.startsWith(current.text) ||
          summaries.length < current.summaries.length ||
          current.summaries.some((v, i) => summaries[i] !== v) ||
          (current.closed &&
            (next !== current.text ||
              summaries.length !== current.summaries.length))
        )
          throw Error("Content changed after delivery");
        if (updatingOpenTool) {
          const entries: CompletionEvent[] = [
            {
              event: "content_block_retract",
              data: {
                type: "content_block_retract",
                from_index: index,
              },
            },
            {
              event: "content_block_start",
              data: {
                type: "content_block_start",
                index,
                content_block: block.start,
              },
            },
            ...this.deltaEvents(index, block.start.type, next),
          ];
          if (block.complete) {
            entries.push({
              event: "content_block_stop",
              data: {
                type: "content_block_stop",
                index,
                buffered_input: next,
              },
            });
            if (block.authRequired) {
              entries.push({
                event: "mcp_auth_required",
                data: {
                  type: "mcp_auth_required",
                  server_id: block.authRequired.server_id,
                  tool_use_id: block.authRequired.tool_use_id,
                  error_code: block.authRequired.error_code,
                },
              });
            }
          }
          this.pushAll(entries);
          current.start = shape;
          current.text = next;
          current.closed = block.complete;
          continue;
        }
        if (finalizingCitations) {
          if (index < this.blocks.length - 1) {
            if (!this.canReplayTail(content, index))
              throw Error("Content changed after delivery");
            this.retractAndReplayFrom(content, index);
            break;
          }
          this.pushAll([
            {
              event: "content_block_retract",
              data: {
                type: "content_block_retract",
                from_index: index,
              },
            },
            {
              event: "content_block_start",
              data: {
                type: "content_block_start",
                index,
                content_block: block.start,
              },
            },
            ...this.deltaEvents(index, block.start.type, next),
            {
              event: "content_block_stop",
              data: {
                type: "content_block_stop",
                index,
              },
            },
          ]);
          current.start = shape;
          current.text = next;
          current.closed = true;
          continue;
        }
        this.pushAll(
          this.deltaEvents(index, block.start.type, next.slice(current.text.length)),
        );
        for (const summary of summaries.slice(current.summaries.length))
          this.push("content_block_delta", {
            type: "content_block_delta",
            index,
            delta: { type: "thinking_summary_delta", summary: { summary } },
          });
        current.text = next;
        current.summaries = [...summaries];
        if (block.complete && !current.closed) {
          this.push("content_block_stop", {
            type: "content_block_stop",
            index,
            ...(block.start.type === "tool_use"
              ? { buffered_input: next }
              : {}),
          });
          if (block.authRequired) {
            this.push("mcp_auth_required", {
              type: "mcp_auth_required",
              server_id: block.authRequired.server_id,
              tool_use_id: block.authRequired.tool_use_id,
              error_code: block.authRequired.error_code,
            });
          }
          current.closed = true;
        }
      }
      if (turn.status !== "inProgress") this.updateElicitations([]);
      if (turn.status === "failed" || turn.status === "interrupted") {
        this.fail(
          turn.status === "interrupted"
            ? "The response was interrupted."
            : "The response failed. Reopen the conversation to inspect its state.",
          turn.status === "interrupted" ? "cancelled" : "completion_error",
        );
        return;
      }
      if (turn.status === "completed") {
        const stopReasons: Record<string, string> = {
          length: "max_tokens",
          tool_use_limit: "tool_use_limit",
          conversation_length_limit: "conversation_length_limit",
          usage_limit: "usage_limit",
        };
        if (turn.stopReason && !stopReasons[turn.stopReason]) {
          this.fail(
            "The response ended early. Reopen the conversation to review its limit or recovery state.",
          );
          return;
        }
        this.push("message_delta", {
          type: "message_delta",
          delta: {
            stop_reason: turn.stopReason
              ? stopReasons[turn.stopReason]
              : "end_turn",
            stop_sequence: null,
          },
        });
        this.push("message_stop", { type: "message_stop" });
        this.done = true;
      }
    } catch {
      this.fail(
        "The response content changed, is unsupported, or exceeded the stream limit. Reopen the conversation.",
      );
    }
  }
  batch(cursor: number) {
    if (
      !Number.isSafeInteger(cursor) ||
      cursor < 0 ||
      cursor > this.events.length
    )
      throw Error("Invalid completion cursor.");
    const events: CompletionEvent[] = [];
    let bytes = 0;
    for (const event of this.events.slice(cursor, cursor + 64)) {
      const size = Buffer.byteLength(JSON.stringify(event));
      if (bytes + size > 240 * 1024) break;
      events.push(event);
      bytes += size;
    }
    const next = cursor + events.length;
    return {
      cursor: next,
      events,
      done: this.done && next === this.events.length,
      ...(next < this.events.length ? { has_more: true } : {}),
    };
  }
}

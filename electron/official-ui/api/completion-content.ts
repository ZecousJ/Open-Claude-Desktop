/** Recorded engine content only. No tool invocation, permission or approval is created here. */
import { createHash } from "node:crypto";
import path from "node:path";
import { webSearchDetails } from "../web-search-details";
import type { Conversation, Item, Turn } from "../../../shared/types";
import { projectWebCitationText } from "../../../shared/web-citation-text";
import { generatedOutputAttachments } from "./generated-output-files";
import { mcpAuthRequired, type McpAuthRequired } from "./connector-auth";
import { researchTaskId } from "./research-projection";
import type { ResearchReportArtifact } from "./research-report-artifact";
import { recordedToolFailed } from "../native/code-tool-transcript";
export interface CompletionBlock {
  key: string;
  start: Record<string, unknown>;
  text?: string;
  summaries?: string[];
  webSearch?: true;
  authRequired?: McpAuthRequired;
  complete: boolean;
}
const terminal = new Set([
  "completed",
  "failed",
  "declined",
  "interrupted",
  "cancelled",
  "canceled",
]);
const skippedTurnMetadataTypes = new Set([
  "diff",
  "outputFiles",
  "contextCompaction",
  "taskPlan",
  "userMessage",
  "subAgentActivity",
  "hookPrompt",
  "agentNotice",
  "enteredReviewMode",
  "exitedReviewMode",
  "worktreeNotice",
  "peerMessage",
]);
const MAX_TOOL_INPUT_BYTES = 64 * 1024;
const DEFAULT_MAX_TOOL_OUTPUT_BYTES = 64 * 1024;
const TRUNCATION_MARKER = "\n...[truncated]";

export interface CompletionOutputContext {
  organization: string;
  conversationId: string;
  conversation?: Conversation;
  researchArtifact?: ResearchReportArtifact;
  researchEdit?: boolean;
}
export interface CompletionBlockOptions {
  maxToolOutputBytes?: number;
}
function truncateUtf8(
  text: string,
  maxBytes: number,
  marker = TRUNCATION_MARKER,
): string {
  if (maxBytes <= 0) return "";
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;
  const markerBytes = Buffer.byteLength(marker, "utf8");
  if (maxBytes <= markerBytes) return marker.slice(0, maxBytes);
  const budget = maxBytes - markerBytes;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (Buffer.byteLength(text.slice(0, mid), "utf8") <= budget) lo = mid;
    else hi = mid - 1;
  }
  if (lo > 0) {
    const code = text.charCodeAt(lo - 1);
    if (code >= 0xd800 && code <= 0xdbff) lo--;
  }
  return text.slice(0, lo) + marker;
}
function boundToolInput(value: unknown, maxBytes = MAX_TOOL_INPUT_BYTES) {
  const encoded = JSON.stringify(value);
  if (encoded !== undefined && Buffer.byteLength(encoded, "utf8") <= maxBytes)
    return JSON.parse(encoded);
  return {
    truncated: true,
    preview: truncateUtf8(encoded ?? "", Math.max(0, maxBytes - 64)),
  };
}
function boundToolOutput(
  value: unknown,
  maxBytes = DEFAULT_MAX_TOOL_OUTPUT_BYTES,
) {
  const encoded = JSON.stringify(value);
  if (encoded !== undefined && Buffer.byteLength(encoded, "utf8") <= maxBytes)
    return JSON.parse(encoded);
  if (typeof value === "string") return truncateUtf8(value, maxBytes);
  return truncateUtf8(encoded ?? String(value ?? ""), maxBytes);
}
/** Preserve order, identities and observed results; never synthesize a successful tool result. */
export function completionBlocks(
  turn: Turn,
  output?: CompletionOutputContext,
  options?: CompletionBlockOptions,
): CompletionBlock[] {
  const maxToolOutputBytes = Math.max(
    64,
    options?.maxToolOutputBytes ?? DEFAULT_MAX_TOOL_OUTPUT_BYTES,
  );
  const blocks: CompletionBlock[] = [];
  const ids = new Set<string>();
  const researchTask = output?.conversation && researchTaskId(output.organization, output.conversation, turn);
  const report = output?.researchArtifact;
  const research = "launch_extended_search_task";
  if (researchTask) {
    const id = `${researchTask}:research`;
    blocks.push(
      { key: id, start: { type: "tool_use", id, name: research, input: {}, partial_json: "" }, text: "{}", complete: true },
      { key: `${id}:result`, start: { type: "tool_result", tool_use_id: id, name: research, is_error: false,
        content: [{ type: "text", text: JSON.stringify({ task_id: researchTask }) }] }, complete: true },
    );
  }
  // Research has its own progress and source reader. Codex can revise its
  // intermediate tools and reasoning before it saves the final report.
  const researchOutput = !!researchTask || !!output?.researchEdit || !!report;
  const items = researchOutput
    ? turn.status === "inProgress" ? [] : turn.items.filter(item => item.type === "agentMessage")
    : turn.items;
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id))
      throw Error("Invalid item identity");
    ids.add(item.id);
    if (
      skippedTurnMetadataTypes.has(item.type) ||
      (item.type === "agentMessage" && item.id === report?.sourceItemId)
    )
      continue;
    const finished =
      turn.status !== "inProgress" ||
      terminal.has(item.lifecycleStatus ?? item.status ?? "");
    if (
      item.type === "agentMessage" ||
      item.type === "plan" ||
      item.type === "reasoning"
    ) {
      if (
        (item.type === "agentMessage" || item.text !== undefined) &&
        typeof item.text !== "string"
      )
        throw Error("Invalid content text");
      const thinking = item.type === "reasoning";
      if (
        (!thinking && item.content?.length) ||
        item.resource_links?.length ||
        item.display_content
      )
        throw Error("Unsupported rich message");
      if (item.summary !== undefined && !Array.isArray(item.summary))
        throw Error("Invalid reasoning summary");
      const summaries = Array.isArray(item.summary)
        ? item.summary.filter((s): s is string => typeof s === "string")
        : [];
      const reasoningContent =
        thinking && Array.isArray(item.content)
          ? item.content
              .filter((s): s is string => typeof s === "string")
              .join("\n")
          : "";
      const text = (thinking ? reasoningContent || item.text : item.text) || "";
      if (
        thinking &&
        !text.trim() &&
        (!finished || summaries.every((s) => !s.trim()))
      ) {
        if (!finished) break;
        continue;
      }
      const projected = thinking ? undefined : projectWebCitationText(text, !finished);
      blocks.push({
        key: item.id,
        start: projected
          ? {
              type: "text",
              text: "",
              citations: finished ? officialCitations(item, text, projected) : [],
            }
          : { type: "thinking", thinking: "", summaries: [], signature: null },
        text: projected?.text ?? text,
        // Engine summaryTextDelta appends to the same summary string; the
        // official reducer only appends whole summary objects. Publish once stable.
        ...(thinking
          ? { summaries: finished ? summaries : [] }
          : {}),
        complete: finished,
      });
      if (!finished) break;
      continue;
    }
    if (
      ![
        "mcpToolCall",
        "dynamicToolCall",
        "commandExecution",
        "fileChange",
        "webSearch",
        "imageView",
        "imageGeneration",
        "collabAgentToolCall",
        "sleep",
      ].includes(item.type)
    )
      throw Error("Unsupported recorded content");
    const id = `${turn.id}:${item.id}`;
    const fileChange = item.type === "fileChange";
    const rawStatus = fileChange
      ? (item.status ?? item.lifecycleStatus)
      : (item.lifecycleStatus ?? item.status);
    // The engine can drop a provisional write when its tool event never arrives.
    if (fileChange && !terminal.has(rawStatus ?? "")) {
      if (turn.status === "inProgress") break;
      continue;
    }
    const status = terminal.has(rawStatus ?? "")
      ? rawStatus
      : turn.status !== "inProgress" &&
          terminal.has(turn.status) &&
          (!rawStatus ||
            turn.status === "failed" ||
            turn.status === "interrupted" ||
            (item.type === "imageGeneration" &&
              (rawStatus === "incomplete" || rawStatus === "generating")))
        ? rawStatus === "incomplete"
          ? "failed"
          : turn.status
        : rawStatus;
    const done = terminal.has(status ?? "");
    if (
      !done &&
      (turn.status !== "inProgress" ||
        !["inProgress", "running", "generating", ""].includes(status ?? ""))
    )
      throw Error("Unfinished tool result");
    if (
      !done &&
      (item.type === "collabAgentToolCall" ||
        ((item.type === "mcpToolCall" || item.type === "dynamicToolCall") &&
          !(typeof item.tool === "string" && item.tool.trim())))
    )
      break;
    const name = recordedToolName(item, done);
    if (typeof name !== "string" || !name || name.length > 256)
      throw Error("Invalid recorded tool name");
    const search = name === "WebSearch" && item.type === "webSearch"
      ? webSearchDetails(item, maxToolOutputBytes - Buffer.byteLength(TRUNCATION_MARKER)) : undefined;
    const tool = search ?? recordedTool(item, status, maxToolOutputBytes);
    if (done && !tool) throw Error("Unsupported recorded tool data");
    blocks.push({
      key: `${item.id}:use`,
      start: { type: "tool_use", id, name, input: {}, partial_json: "" },
      text: done ? JSON.stringify(boundToolInput(tool!.input)) : "",
      complete: done,
      ...(search && { webSearch: true }),
      authRequired: mcpAuthRequired(item, id, output?.conversationId),
    });
    if (!done) break;
    const unconfirmedToolCompletion =
      (item.type === "mcpToolCall" || item.type === "dynamicToolCall") &&
      (item.status === "inProgress" || item.status === "running");
    const failed =
      status !== "completed" ||
      unconfirmedToolCompletion ||
      recordedToolFailed(item) ||
      item.failure != null ||
      (typeof item.exitCode === "number" && item.exitCode !== 0);
    const result = boundToolOutput(tool!.output, maxToolOutputBytes);
    blocks.push({
      key: `${item.id}:result`,
      ...(item.type === "webSearch" && (search || item.sources?.length) && { webSearch: true }),
      start: {
        type: "tool_result",
        tool_use_id: id,
        name,
        content: [
          {
            type: "text",
            text: typeof result === "string" ? result : JSON.stringify(result),
          },
        ],
        is_error: failed,
      },
      complete: true,
    });
  }
  if (
    turn.status !== "inProgress" &&
    turn.items.some((item) => item.generatedFiles?.length)
  ) {
    if (!output) throw Error("Generated file organization is unavailable");
    const files = generatedOutputAttachments(
      output.organization,
      output.conversationId,
      turn,
      true,
    );
    if (files.length) {
      const id = `${turn.id}:files`;
      // The original file cards use an attachment ID for preview and download.
      // A stored-copy ID on a present_files result only enables download.
      blocks.push(
        {
          key: "files:use",
          start: {
            type: "tool_use",
            id,
            name: "SendUserFile",
            tool_display_name: "Shared files",
            input: {},
            partial_json: "",
          },
          text: "{}",
          complete: true,
        },
        {
          key: "files:result",
          start: {
            type: "tool_result",
            tool_use_id: id,
            name: "SendUserFile",
            is_error: false,
            content: [],
            display: "attach",
            attachments: files.map((file) => ({
              path: file.sessionPath,
              size: Number(file.fileSize),
              isImage: file.mediaType.startsWith("image/"),
              ...(file.unavailable
                ? { unavailable: true, unavailable_text: file.unavailableText }
                : { file_uuid: file.id }),
            })),
          },
          complete: true,
        },
      );
    }
  }
  if (report && turn.status !== "inProgress") {
    const id = `${report.versionUuid}:artifact`;
    const name = "artifacts";
    const input = { command: report.version === 1 ? "create" : "rewrite", id: report.artifactIdentifier,
      type: "text/markdown", title: report.title, content: report.markdown,
      version_uuid: report.versionUuid, version_number: report.version };
    // The report is already complete. Supplying the final input in one event
    // lets the original drawer index the finished artifact immediately.
    const encoded = JSON.stringify(input);
    const inline = Buffer.byteLength(encoded) < 128 * 1024;
    blocks.push(
      { key: id, start: { type: "tool_use", id, name, input: inline ? input : {}, partial_json: "" }, complete: true,
        ...(inline ? {} : { text: encoded }) },
      { key: `${id}:result`, start: { type: "tool_result", tool_use_id: id, name, is_error: false, content: [] }, complete: true },
    );
  }
  if (Buffer.byteLength(JSON.stringify(blocks)) > 2 * 1024 * 1024)
    throw Error("Content limit exceeded");
  return blocks;
}
function recordedToolName(item: Item, done = false): string | undefined {
  if (item.type === "fileChange") return "Edit";
  if (item.type === "commandExecution") return "Bash";
  if (item.type === "webSearch") {
    const actionType = (item.action as { type?: string } | undefined)?.type;
    return actionType === "openPage" ||
      actionType === "open_page" ||
      actionType === "findInPage" ||
      actionType === "find_in_page"
      ? "WebFetch"
      : "WebSearch";
  }
  if (item.type === "imageView") return "Read";
  if (item.type === "imageGeneration") return "ImageGeneration";
  if (item.type === "sleep") return "Sleep";
  if (item.type === "collabAgentToolCall") {
    const tool = typeof item.tool === "string" ? item.tool.trim() : "";
    return tool === "workflow" ? "Workflow" : tool || undefined;
  }
  if (item.type === "mcpToolCall" || item.type === "dynamicToolCall") {
    if (typeof item.tool === "string" && item.tool.trim()) return item.tool;
    if (done) return item.type === "mcpToolCall" ? "MCP tool" : "Dynamic tool";
    return undefined;
  }
  return item.tool;
}

function recordedTool(
  item: Item,
  status: string | undefined,
  maxOutputBytes = DEFAULT_MAX_TOOL_OUTPUT_BYTES,
): { input: unknown; output: unknown } | undefined {
  const unconfirmedToolCompletion =
    (item.type === "mcpToolCall" || item.type === "dynamicToolCall") &&
    (item.status === "inProgress" || item.status === "running");
  const reportedStatus = unconfirmedToolCompletion
    ? "interrupted"
    : typeof item.status === "string" && terminal.has(item.status)
      ? item.status
      : status;
  if (item.type === "mcpToolCall" || item.type === "dynamicToolCall") {
    let rawInput: unknown = item.input ?? item.arguments ?? item.params ?? {};
    if (typeof rawInput === "string") {
      try {
        const parsed = JSON.parse(rawInput);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
          rawInput = parsed;
      } catch {
        /* Preserve literal string and wrap below. */
      }
    }
    const input =
      rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)
        ? rawInput
        : { value: rawInput };
    let output: unknown;
    if (item.result != null) {
      output = item.result;
    } else if (item.error != null) {
      output = item.error;
    } else if (item.contentItems !== undefined) {
      output = {
        contentItems: item.contentItems,
        ...(typeof item.success === "boolean" ? { success: item.success } : {}),
      };
    } else if (typeof item.success === "boolean") {
      output = {
        success: item.success,
        ...(reportedStatus ? { status: reportedStatus } : {}),
      };
    } else {
      output = { status: reportedStatus ?? "completed" };
    }
    return { input, output };
  }
  if (item.type === "sleep") {
    return {
      input: {},
      output: {
        ...(typeof item.durationMs === "number"
          ? { durationMs: item.durationMs }
          : {}),
        ...(reportedStatus && typeof item.durationMs !== "number"
          ? { status: reportedStatus }
          : {}),
        ...(item.error !== undefined ? { error: item.error } : {}),
      },
    };
  }
  if (item.type === "fileChange" && Array.isArray(item.changes)) {
    const changes = item.changes.map(({ path, kind }) => ({ path, kind }));
    return {
      input: { file_path: changes.map((change) => change.path) },
      output: {
        changes,
        ...(item.error !== undefined ? { error: item.error } : {}),
      },
    };
  }
  if (item.type === "commandExecution" && typeof item.command === "string") {
    const outputBudget = Math.max(
      64,
      maxOutputBytes > 1024 ? maxOutputBytes - 512 : Math.floor(maxOutputBytes * 0.75),
    );
    return {
      input: { command: item.command, ...(item.cwd ? { cwd: item.cwd } : {}) },
      output: {
        output: truncateUtf8(item.aggregatedOutput ?? "", outputBudget),
        ...(item.exitCode !== undefined ? { exitCode: item.exitCode } : {}),
        ...(item.error !== undefined ? { error: item.error } : {}),
      },
    };
  }
  if (item.type === "webSearch") {
    const action = item.action;
    const input = action ?? { query: item.query ?? "" };
    return {
      input,
      output: {
        ...(item.sources !== undefined ? { sources: item.sources } : {}),
        ...(item.result !== undefined ? { result: item.result } : {}),
        ...(item.error !== undefined ? { error: item.error } : {}),
        action: input,
      },
    };
  }
  if (item.type === "imageView") {
    const file =
      typeof item.path === "string" && item.path
        ? path.posix.basename(item.path.replaceAll("\\", "/"))
        : "";
    const failed = status !== "completed" || recordedToolFailed(item);
    if (!file && !failed) return;
    return {
      input: file ? { file_path: file } : {},
      output: {
        ...(file ? { path: file } : {}),
        viewedImage: !failed,
        ...(item.error !== undefined ? { error: item.error } : {}),
      },
    };
  }
  if (item.type === "imageGeneration") {
    const file =
      typeof item.savedPath === "string" && item.savedPath
        ? path.posix.basename(item.savedPath.replaceAll("\\", "/"))
        : "";
    return {
      input: {
        ...(typeof item.prompt === "string" && item.prompt
          ? { prompt: item.prompt }
          : {}),
      },
      output: {
        ...(reportedStatus ? { status: reportedStatus } : {}),
        ...(file ? { file } : {}),
        ...(typeof item.revisedPrompt === "string" && item.revisedPrompt
          ? { revisedPrompt: item.revisedPrompt }
          : {}),
        ...(item.failure !== undefined ? { failure: item.failure } : {}),
        ...(item.error !== undefined ? { error: item.error } : {}),
      },
    };
  }
  if (item.type === "collabAgentToolCall") {
    return {
      input: {
        ...(typeof item.prompt === "string" && item.prompt
          ? { prompt: item.prompt }
          : {}),
      },
      output: {
        ...(reportedStatus ? { status: reportedStatus } : {}),
        ...(item.error !== undefined ? { error: item.error } : {}),
      },
    };
  }
  return;
}

/** Pinned Chat citation readers require UUID, span and webpage metadata. Source
 * offsets are UTF-16; pinned shared-l-p-m-w-2::uf counts Unicode code points.
 * Convert only valid scalar boundaries. No network read. */
function officialCitations(
  item: Item,
  text: string,
  projected: ReturnType<typeof projectWebCitationText>,
) {
  if (!Array.isArray(item.citations) || !item.citations.length) return [];
  if (
    Array.from(text).some(
      (c) =>
        c.length === 1 &&
        c.charCodeAt(0) >= 0xd800 &&
        c.charCodeAt(0) <= 0xdfff,
    )
  )
    return [];
  const splitsSurrogate = (value: string, n: number) =>
    n > 0 &&
    n < value.length &&
    /[\uD800-\uDBFF]/.test(value[n - 1]) &&
    /[\uDC00-\uDFFF]/.test(value[n]);
  return item.citations.slice(0, 200).flatMap((c) => {
    if (
      !c ||
      typeof c.url !== "string" ||
      c.url.length > 2048 ||
      !Number.isSafeInteger(c.start) ||
      !Number.isSafeInteger(c.end) ||
      c.start < 0 ||
      c.end < c.start ||
      c.end > text.length ||
      (c.title !== undefined && typeof c.title !== "string")
    )
      return [];
    if (splitsSurrogate(text, c.start) || splitsSurrogate(text, c.end))
      return [];
    const displayStart = projected.displayOffset(c.start);
    const displayEnd = projected.displayOffset(c.end);
    if (
      splitsSurrogate(projected.text, displayStart) ||
      splitsSurrogate(projected.text, displayEnd)
    )
      return [];
    let url: URL;
    try {
      url = new URL(c.url);
    } catch {
      return [];
    }
    if (!["http:", "https:"].includes(url.protocol)) return [];
    const hash = createHash("sha256")
      .update(JSON.stringify([item.id, c.url, c.start, c.end]))
      .digest("hex");
    return [
      {
        uuid: `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`,
        url: c.url,
        title: c.title ?? url.hostname,
        start_index: Array.from(projected.text.slice(0, displayStart)).length,
        end_index: Array.from(projected.text.slice(0, displayEnd)).length,
        metadata: {
          type: "webpage_metadata",
          site_domain: url.hostname,
          site_name: url.hostname,
        },
      },
    ];
  });
}

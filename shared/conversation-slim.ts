import type { Conversation, Item, Turn } from "./types";

/**
 * The web app's snapshot sends each conversation with its commands' long
 * texts cut (src-web loads over the network; a workspace's command output
 * was 80% of a 1 MB snapshot). A command shows collapsed until opened, and
 * the app loads the conversation's full turns when it opens it
 * (`conversationTurns`), so only what the first screen needs travels first.
 */
export const slimTextLimit = 1024;

function slimString<T>(text: T, markCut: () => void): T {
  if (typeof text !== "string" || text.length <= slimTextLimit) return text;
  markCut();
  return `${text.slice(0, slimTextLimit)}…` as T;
}

function slimValue(value: unknown, markCut: () => void): unknown {
  if (typeof value === "string") return slimString(value, markCut);
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((entry) => {
      const slim = slimValue(entry, markCut);
      if (slim !== entry) changed = true;
      return slim;
    });
    return changed ? next : value;
  }
  if (value && typeof value === "object") {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const slim = slimValue(v, markCut);
      if (slim !== v) changed = true;
      out[k] = slim;
    }
    return changed ? out : value;
  }
  return value;
}

function slimGeneratedFiles(
  files: Item["generatedFiles"],
  markCut: () => void,
): Item["generatedFiles"] {
  if (!Array.isArray(files)) return files;
  let changed = false;
  const next = files.map((file) => {
    if (typeof file?.content !== "string" || file.content.length <= slimTextLimit)
      return file;
    changed = true;
    markCut();
    const { content, ...rest } = file;
    void content;
    return rest;
  });
  return changed ? next : files;
}

function slimItem(item: Item): Item {
  let cut = false;
  const markCut = () => {
    cut = true;
  };
  const shorten = <T>(text: T): T => slimString(text, markCut);

  let next: Record<string, unknown> | undefined;
  const set = (key: string, value: unknown) => {
    if (!next) next = { ...item };
    next[key] = value;
  };

  if (Array.isArray(item.generatedFiles)) {
    const slimFiles = slimGeneratedFiles(item.generatedFiles, markCut);
    if (slimFiles !== item.generatedFiles) set("generatedFiles", slimFiles);
  }

  if (item.type === "commandExecution") {
    const raw = item as Item & {
      aggregatedOutput?: unknown;
      commandActions?: unknown;
    };
    if ("aggregatedOutput" in item) {
      const v = shorten(raw.aggregatedOutput);
      if (v !== raw.aggregatedOutput) set("aggregatedOutput", v);
    }
    if ("command" in item) {
      const v = shorten(raw.command);
      if (v !== raw.command) set("command", v);
    }
    if ("commandActions" in item && Array.isArray(raw.commandActions)) {
      let actionsChanged = false;
      const actions = raw.commandActions.map((action: unknown) => {
        if (action && typeof action === "object" && "command" in action) {
          const cmd = (action as { command: unknown }).command;
          const slimCmd = shorten(cmd);
          if (slimCmd !== cmd) {
            actionsChanged = true;
            return { ...(action as Record<string, unknown>), command: slimCmd };
          }
        }
        return action;
      });
      if (actionsChanged) set("commandActions", actions);
    }
  } else if (item.type === "fileChange" && Array.isArray(item.changes)) {
    let changesChanged = false;
    const changes = item.changes.map((change) => {
      if (typeof change?.diff === "string" && change.diff.length > slimTextLimit) {
        changesChanged = true;
        return { ...change, diff: shorten(change.diff) };
      }
      return change;
    });
    if (changesChanged) set("changes", changes);
  } else if (item.type === "diff") {
    if (typeof item.text === "string" && item.text.length > slimTextLimit)
      set("text", shorten(item.text));
    if (typeof item.diff === "string" && item.diff.length > slimTextLimit)
      set("diff", shorten(item.diff));
  } else if (item.type === "mcpToolCall" || item.type === "dynamicToolCall") {
    for (const key of ["result", "arguments", "display_content", "content"] as const) {
      if (key in item) {
        const v = slimValue(item[key], markCut);
        if (v !== item[key]) set(key, v);
      }
    }
  }

  return cut && next ? (next as unknown as Item) : item;
}

function slimTurns(turns: Turn[]): { turns: Turn[]; cut: boolean } {
  let any = false;
  const next = turns.map((turn) => {
    const items = turn.items.map(slimItem);
    if (items.every((item, i) => item === turn.items[i])) return turn;
    any = true;
    return { ...turn, items };
  });
  return { turns: any ? next : turns, cut: any };
}

/** The conversation as the web snapshot sends it; `slim` when something was cut. */
export function slimConversation(conversation: Conversation): Conversation {
  const main = slimTurns(conversation.turns);
  let branchesCut = false;
  const savedBranches = conversation.savedBranches?.map((branch) => {
    const slim = slimTurns(branch.turns);
    if (!slim.cut) return branch;
    branchesCut = true;
    return { ...branch, turns: slim.turns };
  });
  if (!main.cut && !branchesCut) return conversation;
  return {
    ...conversation,
    turns: main.turns,
    ...(branchesCut ? { savedBranches } : {}),
    slim: true,
  };
}

/** Keep the row state and turn identities until the selected transcript is loaded. */
export function conversationIndexRow(conversation: Conversation): Conversation {
  if (!conversation.turns.length && !conversation.savedBranches?.length) return conversation;
  const { savedBranches, ...row } = conversation;
  void savedBranches;
  return {
    ...row,
    slim: true,
    turns: conversation.turns.map(({ id, createdAt, status }) => ({
      id,
      createdAt,
      status,
      prompt: "",
      items: [],
      attachments: [],
    })),
  };
}

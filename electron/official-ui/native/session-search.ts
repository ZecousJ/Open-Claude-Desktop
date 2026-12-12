import type { Conversation } from "../../../shared/types";
import { conversationSearchMatches } from "../api/conversation-search";

export interface LocalSessionSearchHit {
  sessionId: string;
  snippet?: string;
}

function snippetAround(text: string, start: number, end: number): string {
  const clean = text.replace(/\s+/g, " ");
  const from = Math.max(0, start - 36);
  const to = Math.min(clean.length, Math.max(end + 64, from + 110));
  const prefix = from > 0 ? "…" : "";
  const suffix = to < clean.length ? "…" : "";
  return `${prefix}${clean.slice(from, to).trim()}${suffix}`;
}

function findMatchSnippet(c: Conversation, query: string): string | undefined {
  for (const turn of c.turns ?? []) {
    if (turn.prompt) {
      const m = conversationSearchMatches(turn.prompt, query)[0];
      if (m) return snippetAround(turn.prompt, m.start, m.end);
    }
    for (const item of turn.items ?? []) {
      if (item.type !== "agentMessage" || !item.text) continue;
      const m = conversationSearchMatches(item.text, query)[0];
      if (m) return snippetAround(item.text, m.start, m.end);
    }
  }
  if (c.title) {
    const m = conversationSearchMatches(c.title, query)[0];
    if (m) return snippetAround(c.title, m.start, m.end);
  }
  if (c.cwd) {
    const m = conversationSearchMatches(c.cwd, query)[0];
    if (m) return snippetAround(c.cwd, m.start, m.end);
  }
  return undefined;
}

/** Shared LocalSessions / LocalAgentModeSessions content search adapter. */
export function searchLocalSessions(
  conversations: readonly Conversation[],
  rawQuery: unknown,
  rawOptions: unknown,
  toPublicId: (id: string) => string,
): LocalSessionSearchHit[] {
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (!query || query.length > 200) return [];
  const rawLimit =
    rawOptions && typeof rawOptions === "object" && "limit" in rawOptions
      ? Number((rawOptions as { limit?: unknown }).limit)
      : 50;
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
    : 50;
  const ordered = [...conversations].sort(
    (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
  );
  const hits: LocalSessionSearchHit[] = [];
  for (const c of ordered) {
    if (c.incognito) continue;
    const snippet = findMatchSnippet(c, query);
    if (snippet === undefined) continue;
    hits.push({ sessionId: toPublicId(c.id), snippet });
    if (hits.length >= limit) break;
  }
  return hits;
}

/**
 * Reflect (Monthly Recap) & Time-Spent local API adapter (official 18.35363.2).
 *
 * Implements:
 * - GET / POST / PATCH / PUT /api/organizations/:org/reflections/settings
 * - GET / POST / DELETE       /api/organizations/:org/reflections/time_spent
 * - GET                       /api/organizations/:org/reflections
 * - GET / POST / DELETE       /api/organizations/:org/reflections/recaps
 * - GET / POST / DELETE       /api/organizations/:org/reflections/recaps/:month
 * - POST                      /api/organizations/:org/reflections/recaps/generate
 *
 * Aggregates locally across Chat, Cowork, and Code sessions stored in Claudex
 * with strict per-account scoping and durable permanent delete.
 */
import type http from "node:http";
import { z } from "zod";
import type { Conversation, Mode, Project } from "../../../shared/types";
import type { AdapterContext } from "./context";
import { empty, organizationUuid, reply } from "./context";
import { RequestBodyError, readBoundedJson } from "./request-body";
import { inAdapterScope, newAdapterScope } from "./scope";
import { flushState, readState, writeState } from "./state";

const STATE_KEY = "reflections";
const MAX_BODY_BYTES = 64 * 1024;
const MAX_DAILY_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIVE_TURN_GAP_MS = 10 * 60 * 1000;
const MIN_TURN_ACTIVE_MS = 60 * 1000;
const DEFAULT_SINGLE_TURN_MS = 90 * 1000;
const MAX_STORED_DAYS = 730;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface ReflectionQuietHours {
  days: number[];
  start: string;
  end: string;
}

export interface ReflectionSettings {
  enabled: boolean;
  time_alert_daily_minutes: number | null;
  quiet_hours: ReflectionQuietHours[];
  snoozed_until: string | null;
  timezone: string;
}

export interface ReflectionResolvedState {
  local_date: string;
  total_ms: number | null;
  threshold_ms: number | null;
  quiet_until_ms: number | null;
  quiet_windows: Array<{ start_ms: number; end_ms: number }>;
  snoozed_until_ms: number | null;
  resets_at_ms: number;
}

export interface ReflectionTimeSpentDay {
  date: string;
  ms: number;
  unfocused_ms: number;
  updated_at: string;
}

export interface ReflectionModeSummary {
  session_count: number;
  turn_count: number;
  message_count: number;
  estimated_time_ms: number;
}

export interface ReflectionTopProject {
  project_id: string;
  name: string;
  session_count: number;
  turn_count: number;
  estimated_time_ms: number;
}

export interface ReflectionTopTopic {
  topic: string;
  session_count: number;
  modes: Mode[];
}

export interface ReflectionTopModel {
  model: string;
  session_count: number;
  turn_count: number;
}

export interface MonthlyRecap {
  id: string;
  month: string;
  timezone: string;
  generated_at: string;
  source: "local";
  session_count: number;
  turn_count: number;
  message_count: number;
  active_days: number;
  active_dates: string[];
  estimated_time_ms: number;
  recorded_time_ms: number;
  total_time_ms: number;
  by_mode: Record<Mode, ReflectionModeSummary>;
  top_projects: ReflectionTopProject[];
  top_topics: ReflectionTopTopic[];
  top_models: ReflectionTopModel[];
  tokens: {
    input_tokens: number;
    output_tokens: number;
  };
}

interface ReflectionsStoreState {
  settings: ReflectionSettings;
  timeSpent: Record<string, ReflectionTimeSpentDay>;
  recaps: Record<string, MonthlyRecap>;
  deletedMonths: string[];
}

const quietHoursSchema = z.object({
  days: z.array(z.number().int().min(0).max(6)).max(7),
  start: z.string().regex(HHMM_RE),
  end: z.string().regex(HHMM_RE),
});

const settingsPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    time_alert_daily_minutes: z
      .number()
      .int()
      .min(0)
      .max(1440)
      .nullable()
      .optional(),
    quiet_hours: z.array(quietHoursSchema).max(14).optional(),
    snoozed_until: z.string().max(64).nullable().optional(),
    timezone: z.string().min(1).max(100).optional(),
  })
  .strict();

const timeSpentPostSchema = z.object({
  ms: z.number().finite().min(0).max(MAX_DAILY_MS),
  unfocused_ms: z.number().finite().min(0).max(MAX_DAILY_MS).optional(),
  date: z.string().regex(DATE_RE).optional(),
  timezone: z.string().min(1).max(100).optional(),
});

const recapGenerateSchema = z.object({
  month: z.string().regex(MONTH_RE).optional(),
  timezone: z.string().min(1).max(100).optional(),
});

function defaultSettings(timezone = "UTC"): ReflectionSettings {
  return {
    enabled: true,
    time_alert_daily_minutes: null,
    quiet_hours: [],
    snoozed_until: null,
    timezone,
  };
}

function defaultState(): ReflectionsStoreState {
  return {
    settings: defaultSettings(),
    timeSpent: {},
    recaps: {},
    deletedMonths: [],
  };
}

function validTimezone(tz: unknown): string {
  if (typeof tz !== "string" || !tz.trim() || tz.length > 100) return "UTC";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz.trim() }).format(new Date(0));
    return tz.trim();
  } catch {
    return "UTC";
  }
}

function localDateParts(ms: number, timezone: string): {
  year: number;
  month: number;
  day: number;
  weekday: number;
  dateStr: string;
  monthStr: string;
} {
  const tz = validTimezone(timezone);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = fmt.formatToParts(new Date(ms));
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(get("year")) || new Date(ms).getUTCFullYear();
  const month = Number(get("month")) || new Date(ms).getUTCMonth() + 1;
  const day = Number(get("day")) || new Date(ms).getUTCDate();
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = weekdayMap[get("weekday")] ?? new Date(ms).getUTCDay();
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return {
    year,
    month,
    day,
    weekday,
    dateStr: `${year}-${m}-${d}`,
    monthStr: `${year}-${m}`,
  };
}

function parseHhMm(value: string): { hour: number; minute: number } {
  const [h, m] = value.split(":");
  return { hour: Number(h) || 0, minute: Number(m) || 0 };
}

function dayStartUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function resolveReflectionState(
  settings: ReflectionSettings,
  timeSpent: Record<string, ReflectionTimeSpentDay>,
  timezone?: string,
  nowMs = Date.now(),
): ReflectionResolvedState {
  const tz = validTimezone(timezone ?? settings.timezone);
  const today = localDateParts(nowMs, tz);
  const todayEntry = timeSpent[today.dateStr];
  const totalMs = todayEntry ? Math.round(todayEntry.ms) : 0;
  const thresholdMs =
    settings.time_alert_daily_minutes !== null &&
    settings.time_alert_daily_minutes > 0
      ? settings.time_alert_daily_minutes * 60 * 1000
      : null;

  const baseDayMs = dayStartUtcMs(today.dateStr);
  const quietWindows: Array<{ start_ms: number; end_ms: number }> = [];
  let quietUntilMs: number | null = null;

  for (const rule of settings.quiet_hours) {
    if (!rule.days.includes(today.weekday)) continue;
    const start = parseHhMm(rule.start);
    const end = parseHhMm(rule.end);
    const startMs = baseDayMs + (start.hour * 60 + start.minute) * 60_000;
    let endMs = baseDayMs + (end.hour * 60 + end.minute) * 60_000;
    if (endMs <= startMs) endMs += MAX_DAILY_MS;
    quietWindows.push({ start_ms: startMs, end_ms: endMs });
    if (nowMs >= startMs && nowMs < endMs) {
      quietUntilMs = quietUntilMs === null ? endMs : Math.max(quietUntilMs, endMs);
    }
  }

  let snoozedUntilMs: number | null = null;
  if (settings.snoozed_until) {
    const parsed = Date.parse(settings.snoozed_until);
    if (Number.isFinite(parsed) && parsed > nowMs) snoozedUntilMs = parsed;
  }

  const resetsAtMs = baseDayMs + MAX_DAILY_MS;
  return {
    local_date: today.dateStr,
    total_ms: totalMs,
    threshold_ms: thresholdMs,
    quiet_until_ms: quietUntilMs,
    quiet_windows: quietWindows,
    snoozed_until_ms: snoozedUntilMs,
    resets_at_ms: resetsAtMs,
  };
}

/**
 * Estimates active time spent in a conversation within `[monthStartMs, monthEndMs)`.
 * Consecutive turns are capped at `MAX_ACTIVE_TURN_GAP_MS` (10m) so idle periods
 * between visits are never overcounted.
 */
export function estimateSessionTimeMs(
  conversation: Conversation,
  monthStartMs: number,
  monthEndMs: number,
): { estimatedMs: number; activeTurns: number; activeTimestamps: number[] } {
  const turnTimestamps = (conversation.turns ?? [])
    .map((turn) => turn.createdAt)
    .filter(
      (ts) =>
        typeof ts === "number" &&
        Number.isFinite(ts) &&
        ts >= monthStartMs &&
        ts < monthEndMs,
    )
    .sort((a, b) => a - b);

  if (turnTimestamps.length > 0) {
    let total = 0;
    for (let i = 1; i < turnTimestamps.length; i++) {
      const gap = Math.max(0, turnTimestamps[i] - turnTimestamps[i - 1]);
      total += Math.min(gap, MAX_ACTIVE_TURN_GAP_MS);
    }
    const last = turnTimestamps[turnTimestamps.length - 1];
    const tailGap =
      Number.isFinite(conversation.updatedAt) &&
      conversation.updatedAt > last &&
      conversation.updatedAt < monthEndMs
        ? Math.min(conversation.updatedAt - last, MAX_ACTIVE_TURN_GAP_MS)
        : 0;
    const tail = Math.max(
      turnTimestamps.length === 1 ? DEFAULT_SINGLE_TURN_MS : MIN_TURN_ACTIVE_MS,
      tailGap,
    );
    return {
      estimatedMs: Math.round(total + tail),
      activeTurns: turnTimestamps.length,
      activeTimestamps: turnTimestamps,
    };
  }

  // Fallback when turns are omitted (e.g. slimmed conversation metadata).
  const createdInMonth =
    Number.isFinite(conversation.createdAt) &&
    conversation.createdAt >= monthStartMs &&
    conversation.createdAt < monthEndMs;
  const updatedInMonth =
    Number.isFinite(conversation.updatedAt) &&
    conversation.updatedAt >= monthStartMs &&
    conversation.updatedAt < monthEndMs;
  if (!createdInMonth && !updatedInMonth) {
    return { estimatedMs: 0, activeTurns: 0, activeTimestamps: [] };
  }
  const span =
    Number.isFinite(conversation.createdAt) &&
    Number.isFinite(conversation.updatedAt) &&
    conversation.updatedAt > conversation.createdAt
      ? Math.min(
          conversation.updatedAt - conversation.createdAt,
          15 * 60 * 1000,
        )
      : DEFAULT_SINGLE_TURN_MS;
  const anchor = updatedInMonth ? conversation.updatedAt : conversation.createdAt;
  return {
    estimatedMs: Math.round(Math.max(MIN_TURN_ACTIVE_MS, span)),
    activeTurns: 0,
    activeTimestamps: [anchor],
  };
}

function monthBoundsUtc(month: string): { startMs: number; endMs: number } {
  const [y, m] = month.split("-").map(Number);
  const startMs = Date.UTC(y, m - 1, 1, 0, 0, 0, 0);
  const endMs = Date.UTC(y, m, 1, 0, 0, 0, 0);
  return { startMs, endMs };
}

function normalizeTopicLabel(title: string | undefined): string | undefined {
  if (!title) return undefined;
  const cleaned = title.trim().replace(/\s+/g, " ");
  if (
    !cleaned ||
    cleaned.length < 3 ||
    /^(new chat|new conversation|untitled|untitled chat|new session)$/i.test(
      cleaned,
    )
  )
    return undefined;
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

export function discoverActivityMonths(
  conversations: readonly Conversation[],
  timeSpent: Record<string, ReflectionTimeSpentDay>,
  timezone = "UTC",
): string[] {
  const tz = validTimezone(timezone);
  const months = new Set<string>();
  for (const date of Object.keys(timeSpent)) {
    if (DATE_RE.test(date)) months.add(date.slice(0, 7));
  }
  for (const conv of conversations) {
    if (!conv || conv.incognito) continue;
    const turns = conv.turns ?? [];
    if (turns.length > 0) {
      for (const turn of turns) {
        if (typeof turn.createdAt === "number" && Number.isFinite(turn.createdAt))
          months.add(localDateParts(turn.createdAt, tz).monthStr);
      }
    } else {
      if (Number.isFinite(conv.updatedAt))
        months.add(localDateParts(conv.updatedAt, tz).monthStr);
      else if (Number.isFinite(conv.createdAt))
        months.add(localDateParts(conv.createdAt, tz).monthStr);
    }
  }
  return [...months].filter((m) => MONTH_RE.test(m)).sort().reverse();
}

export function computeMonthlyRecap(options: {
  month: string;
  conversations: readonly Conversation[];
  projects?: readonly Project[];
  timeSpent?: Record<string, ReflectionTimeSpentDay>;
  timezone?: string;
  nowMs?: number;
}): MonthlyRecap {
  const { month } = options;
  if (!MONTH_RE.test(month)) throw new Error("Invalid recap month.");
  const tz = validTimezone(options.timezone);
  const { startMs, endMs } = monthBoundsUtc(month);
  // Widen UTC scan by +/-14h so local-timezone dates at month edges are never dropped,
  // then filter exact local-month membership via `localDateParts(ts, tz).monthStr === month`.
  const scanStartMs = startMs - 14 * 3600_000;
  const scanEndMs = endMs + 14 * 3600_000;

  const projectNames = new Map<string, string>();
  for (const project of options.projects ?? []) {
    if (project?.id && project?.name) projectNames.set(project.id, project.name);
  }

  const byMode: Record<Mode, ReflectionModeSummary> = {
    chat: { session_count: 0, turn_count: 0, message_count: 0, estimated_time_ms: 0 },
    cowork: { session_count: 0, turn_count: 0, message_count: 0, estimated_time_ms: 0 },
    code: { session_count: 0, turn_count: 0, message_count: 0, estimated_time_ms: 0 },
  };
  const activeDates = new Set<string>();
  const projectAgg = new Map<
    string,
    { project_id: string; name: string; session_count: number; turn_count: number; estimated_time_ms: number }
  >();
  const topicAgg = new Map<string, { topic: string; session_count: number; modes: Set<Mode> }>();
  const modelAgg = new Map<string, { model: string; session_count: number; turn_count: number }>();

  let sessionCount = 0;
  let turnCount = 0;
  let messageCount = 0;
  let estimatedTimeMs = 0;
  let inputTokens = 0;
  let outputTokens = 0;

  for (const conv of options.conversations) {
    if (!conv || conv.incognito) continue;
    const mode: Mode =
      conv.mode === "code" || conv.mode === "cowork" ? conv.mode : "chat";

    // Filter turns strictly belonging to `month` in `tz`.
    const turnsInMonth = (conv.turns ?? []).filter(
      (turn) =>
        typeof turn.createdAt === "number" &&
        Number.isFinite(turn.createdAt) &&
        turn.createdAt >= scanStartMs &&
        turn.createdAt < scanEndMs &&
        localDateParts(turn.createdAt, tz).monthStr === month,
    );

    const metaInMonth =
      (conv.turns?.length ?? 0) === 0 &&
      ((Number.isFinite(conv.updatedAt) &&
        conv.updatedAt >= scanStartMs &&
        conv.updatedAt < scanEndMs &&
        localDateParts(conv.updatedAt, tz).monthStr === month) ||
        (Number.isFinite(conv.createdAt) &&
          conv.createdAt >= scanStartMs &&
          conv.createdAt < scanEndMs &&
          localDateParts(conv.createdAt, tz).monthStr === month));

    if (turnsInMonth.length === 0 && !metaInMonth) continue;

    const scopedConv: Conversation =
      turnsInMonth.length > 0 ? { ...conv, turns: turnsInMonth } : conv;
    const timing = estimateSessionTimeMs(scopedConv, scanStartMs, scanEndMs);
    for (const ts of timing.activeTimestamps) {
      const parts = localDateParts(ts, tz);
      if (parts.monthStr === month) activeDates.add(parts.dateStr);
    }

    const convTurns = turnsInMonth.length;
    const convMessages = turnsInMonth.reduce(
      (acc, turn) =>
        acc +
        1 +
        (turn.status === "completed" || (turn.items?.length ?? 0) > 0 ? 1 : 0),
      0,
    );

    sessionCount += 1;
    turnCount += convTurns;
    messageCount += convMessages;
    estimatedTimeMs += timing.estimatedMs;

    byMode[mode].session_count += 1;
    byMode[mode].turn_count += convTurns;
    byMode[mode].message_count += convMessages;
    byMode[mode].estimated_time_ms += timing.estimatedMs;

    for (const turn of turnsInMonth) {
      if (typeof turn.inputTokens === "number" && Number.isFinite(turn.inputTokens))
        inputTokens += Math.max(0, Math.round(turn.inputTokens));
      if (typeof turn.outputTokens === "number" && Number.isFinite(turn.outputTokens))
        outputTokens += Math.max(0, Math.round(turn.outputTokens));
    }
    if (
      convTurns === 0 &&
      conv.usage &&
      Number.isFinite(conv.usage.inputTokens) &&
      Number.isFinite(conv.usage.outputTokens)
    ) {
      inputTokens += Math.max(0, Math.round(conv.usage.inputTokens));
      outputTokens += Math.max(0, Math.round(conv.usage.outputTokens));
    }

    if (conv.projectId) {
      const existing = projectAgg.get(conv.projectId) ?? {
        project_id: conv.projectId,
        name: projectNames.get(conv.projectId) ?? conv.projectId,
        session_count: 0,
        turn_count: 0,
        estimated_time_ms: 0,
      };
      existing.session_count += 1;
      existing.turn_count += convTurns;
      existing.estimated_time_ms += timing.estimatedMs;
      projectAgg.set(conv.projectId, existing);
    }

    const topic = normalizeTopicLabel(conv.title);
    if (topic) {
      const key = topic.toLowerCase();
      const existing = topicAgg.get(key) ?? {
        topic,
        session_count: 0,
        modes: new Set<Mode>(),
      };
      existing.session_count += 1;
      existing.modes.add(mode);
      topicAgg.set(key, existing);
    }

    if (conv.model) {
      const existing = modelAgg.get(conv.model) ?? {
        model: conv.model,
        session_count: 0,
        turn_count: 0,
      };
      existing.session_count += 1;
      existing.turn_count += convTurns;
      modelAgg.set(conv.model, existing);
    }
  }

  let recordedTimeMs = 0;
  for (const [date, entry] of Object.entries(options.timeSpent ?? {})) {
    if (!date.startsWith(`${month}-`)) continue;
    const ms = Number.isFinite(entry.ms) ? Math.max(0, Math.round(entry.ms)) : 0;
    if (ms > 0) {
      recordedTimeMs += ms;
      activeDates.add(date);
    }
  }

  const sortedDates = [...activeDates].sort();
  const topProjects = [...projectAgg.values()]
    .sort(
      (a, b) =>
        b.session_count - a.session_count ||
        b.turn_count - a.turn_count ||
        b.estimated_time_ms - a.estimated_time_ms,
    )
    .slice(0, 5);

  const topTopics = [...topicAgg.values()]
    .sort((a, b) => b.session_count - a.session_count || a.topic.localeCompare(b.topic))
    .slice(0, 8)
    .map((entry) => ({
      topic: entry.topic,
      session_count: entry.session_count,
      modes: [...entry.modes],
    }));

  const topModels = [...modelAgg.values()]
    .sort((a, b) => b.turn_count - a.turn_count || b.session_count - a.session_count)
    .slice(0, 5);

  return {
    id: `recap_${month}`,
    month,
    timezone: tz,
    generated_at: new Date(options.nowMs ?? Date.now()).toISOString(),
    source: "local",
    session_count: sessionCount,
    turn_count: turnCount,
    message_count: messageCount,
    active_days: sortedDates.length,
    active_dates: sortedDates,
    estimated_time_ms: estimatedTimeMs,
    recorded_time_ms: recordedTimeMs,
    total_time_ms: Math.max(recordedTimeMs, estimatedTimeMs),
    by_mode: byMode,
    top_projects: topProjects,
    top_topics: topTopics,
    top_models: topModels,
    tokens: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
    },
  };
}

function sanitizeStoredState(raw: unknown): ReflectionsStoreState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaultState();
  const obj = raw as Record<string, unknown>;
  const rawSettings =
    obj.settings && typeof obj.settings === "object" && !Array.isArray(obj.settings)
      ? (obj.settings as Record<string, unknown>)
      : {};
  const settings: ReflectionSettings = {
    enabled: rawSettings.enabled !== false,
    time_alert_daily_minutes:
      typeof rawSettings.time_alert_daily_minutes === "number" &&
      Number.isInteger(rawSettings.time_alert_daily_minutes) &&
      rawSettings.time_alert_daily_minutes >= 0 &&
      rawSettings.time_alert_daily_minutes <= 1440
        ? rawSettings.time_alert_daily_minutes
        : null,
    quiet_hours: Array.isArray(rawSettings.quiet_hours)
      ? rawSettings.quiet_hours
          .map((item) => quietHoursSchema.safeParse(item))
          .filter((parsed) => parsed.success)
          .map((parsed) => parsed.data)
      : [],
    snoozed_until:
      typeof rawSettings.snoozed_until === "string" &&
      Number.isFinite(Date.parse(rawSettings.snoozed_until))
        ? rawSettings.snoozed_until
        : null,
    timezone: validTimezone(rawSettings.timezone),
  };
  const timeSpent: Record<string, ReflectionTimeSpentDay> = {};
  if (obj.timeSpent && typeof obj.timeSpent === "object" && !Array.isArray(obj.timeSpent)) {
    for (const [date, value] of Object.entries(obj.timeSpent as Record<string, unknown>)) {
      if (!DATE_RE.test(date) || !value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      const ms =
        typeof entry.ms === "number" && Number.isFinite(entry.ms)
          ? Math.min(Math.max(0, Math.round(entry.ms)), MAX_DAILY_MS)
          : 0;
      const unfocused =
        typeof entry.unfocused_ms === "number" && Number.isFinite(entry.unfocused_ms)
          ? Math.min(Math.max(0, Math.round(entry.unfocused_ms)), MAX_DAILY_MS)
          : 0;
      timeSpent[date] = {
        date,
        ms,
        unfocused_ms: unfocused,
        updated_at:
          typeof entry.updated_at === "string"
            ? entry.updated_at
            : new Date(0).toISOString(),
      };
    }
  }
  const recaps: Record<string, MonthlyRecap> = {};
  if (obj.recaps && typeof obj.recaps === "object" && !Array.isArray(obj.recaps)) {
    for (const [month, value] of Object.entries(obj.recaps as Record<string, unknown>)) {
      if (MONTH_RE.test(month) && value && typeof value === "object") {
        recaps[month] = value as MonthlyRecap;
      }
    }
  }
  const deletedMonths = Array.isArray(obj.deletedMonths)
    ? [...new Set(obj.deletedMonths.filter((m): m is string => typeof m === "string" && MONTH_RE.test(m)))]
    : [];
  return { settings, timeSpent, recaps, deletedMonths };
}

function pruneTimeSpent(timeSpent: Record<string, ReflectionTimeSpentDay>) {
  const keys = Object.keys(timeSpent).sort();
  if (keys.length <= MAX_STORED_DAYS) return;
  for (const key of keys.slice(0, keys.length - MAX_STORED_DAYS)) {
    delete timeSpent[key];
  }
}

async function allAccountConversations(ctx: AdapterContext): Promise<Conversation[]> {
  const byId = new Map<string, Conversation>();
  const lists = await Promise.all([
    ctx.listConversations().catch(() => [] as Conversation[]),
    ctx.localListConversations?.().catch(() => [] as Conversation[]) ??
      Promise.resolve([] as Conversation[]),
  ]);
  for (const list of lists) {
    for (const conv of list) {
      if (!conv?.id || conv.incognito) continue;
      const prev = byId.get(conv.id);
      if (!prev || (conv.turns?.length ?? 0) > (prev.turns?.length ?? 0)) {
        byId.set(conv.id, conv);
      }
    }
  }
  return [...byId.values()];
}

export async function reflectionsRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  p: string,
  url: URL,
  ctx: AdapterContext,
): Promise<boolean> {
  const match = /^\/api\/organizations\/([^/]+)\/reflections(?:\/(.+))?$/.exec(p);
  if (!match) return false;

  const [, org, rest = ""] = match;
  const method = req.method ?? "GET";
  const account = ctx.account();
  const activation = ctx.sessionIdentity?.();
  if (!account || org !== organizationUuid(account.id)) {
    return reply(
      res,
      { error: { type: "not_found_error", message: "Organization not found." } },
      404,
    );
  }
  const ensureCurrent = () =>
    ctx.isCurrent?.() !== false &&
    ctx.account()?.id === account.id &&
    ctx.sessionIdentity?.() === activation;

  if (!ensureCurrent()) {
    return reply(
      res,
      { error: { type: "api_error", message: "The account changed during this request." } },
      409,
    );
  }

  if (ctx.readOnly && method !== "GET") {
    return reply(
      res,
      {
        error: {
          type: "not_supported_error",
          message: "Reflection changes are unavailable in this read-only host.",
        },
      },
      501,
    );
  }

  const scope = newAdapterScope(account.id, ctx.stateDirectory?.(), activation);
  const load = () =>
    inAdapterScope(scope, () =>
      sanitizeStoredState(readState<unknown>(STATE_KEY, defaultState())),
    );
  const save = (next: ReflectionsStoreState) => {
    inAdapterScope(scope, () => {
      writeState(STATE_KEY, () => next);
      flushState(STATE_KEY);
    });
  };

  try {
    // 1. Settings: GET / POST / PATCH / PUT /reflections/settings
    if (rest === "settings") {
      if (method === "GET") {
        const state = load();
        const tz = url.searchParams.get("timezone") ?? state.settings.timezone;
        const resolved = resolveReflectionState(state.settings, state.timeSpent, tz);
        return reply(res, { ...state.settings, timezone: validTimezone(tz), resolved });
      }
      if (method === "POST" || method === "PATCH" || method === "PUT") {
        const rawBody = await readBoundedJson(req, MAX_BODY_BYTES);
        if (!ensureCurrent()) {
          return reply(
            res,
            { error: { type: "api_error", message: "The account changed during this request." } },
            409,
          );
        }
        const parsed = settingsPatchSchema.safeParse(rawBody);
        if (!parsed.success) {
          return reply(
            res,
            {
              error: {
                type: "invalid_request_error",
                message: "Choose valid reflection settings.",
              },
            },
            400,
          );
        }
        const patch = parsed.data;
        if (
          patch.snoozed_until !== undefined &&
          patch.snoozed_until !== null &&
          !Number.isFinite(Date.parse(patch.snoozed_until))
        ) {
          return reply(
            res,
            {
              error: {
                type: "invalid_request_error",
                message: "Choose a valid snooze timestamp.",
              },
            },
            400,
          );
        }
        const state = load();
        const nextSettings: ReflectionSettings = {
          ...state.settings,
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(patch.time_alert_daily_minutes !== undefined
            ? { time_alert_daily_minutes: patch.time_alert_daily_minutes }
            : {}),
          ...(patch.quiet_hours !== undefined ? { quiet_hours: patch.quiet_hours } : {}),
          ...(patch.snoozed_until !== undefined
            ? { snoozed_until: patch.snoozed_until }
            : {}),
          ...(patch.timezone !== undefined
            ? { timezone: validTimezone(patch.timezone) }
            : {}),
        };
        const next: ReflectionsStoreState = { ...state, settings: nextSettings };
        save(next);
        const tz = url.searchParams.get("timezone") ?? nextSettings.timezone;
        const resolved = resolveReflectionState(nextSettings, next.timeSpent, tz);
        return reply(res, { ...nextSettings, timezone: validTimezone(tz), resolved });
      }
      return reply(
        res,
        { error: { type: "invalid_request_error", message: "Method not allowed." } },
        405,
      );
    }

    // 2. Time spent: GET / POST / DELETE /reflections/time_spent
    if (rest === "time_spent") {
      if (method === "GET") {
        const state = load();
        const monthFilter = url.searchParams.get("month");
        const days = Object.values(state.timeSpent)
          .filter((entry) => !monthFilter || entry.date.startsWith(`${monthFilter}-`))
          .sort((a, b) => a.date.localeCompare(b.date));
        const totalMs = days.reduce((sum, entry) => sum + entry.ms, 0);
        const unfocusedMs = days.reduce((sum, entry) => sum + entry.unfocused_ms, 0);
        return reply(res, { days, total_ms: totalMs, unfocused_ms: unfocusedMs });
      }
      if (method === "POST") {
        const rawBody = await readBoundedJson(req, MAX_BODY_BYTES);
        if (!ensureCurrent()) {
          return reply(
            res,
            { error: { type: "api_error", message: "The account changed during this request." } },
            409,
          );
        }
        const parsed = timeSpentPostSchema.safeParse(rawBody);
        if (!parsed.success) {
          return reply(
            res,
            {
              error: {
                type: "invalid_request_error",
                message: "Choose a valid time_spent payload.",
              },
            },
            400,
          );
        }
        const state = load();
        const tz = validTimezone(parsed.data.timezone ?? state.settings.timezone);
        const date = parsed.data.date ?? localDateParts(Date.now(), tz).dateStr;
        const current = state.timeSpent[date] ?? {
          date,
          ms: 0,
          unfocused_ms: 0,
          updated_at: new Date().toISOString(),
        };
        const updated: ReflectionTimeSpentDay = {
          date,
          ms: Math.min(MAX_DAILY_MS, Math.round(current.ms + parsed.data.ms)),
          unfocused_ms: Math.min(
            MAX_DAILY_MS,
            Math.round(current.unfocused_ms + (parsed.data.unfocused_ms ?? 0)),
          ),
          updated_at: new Date().toISOString(),
        };
        const nextTimeSpent = { ...state.timeSpent, [date]: updated };
        pruneTimeSpent(nextTimeSpent);
        const next: ReflectionsStoreState = {
          ...state,
          settings: { ...state.settings, timezone: tz },
          timeSpent: nextTimeSpent,
        };
        save(next);
        const resolved = resolveReflectionState(next.settings, nextTimeSpent, tz);
        return reply(res, {
          total_ms: updated.ms,
          unfocused_ms: updated.unfocused_ms,
          date,
          resolved,
        });
      }
      if (method === "DELETE") {
        const state = load();
        const dateFilter = url.searchParams.get("date");
        const monthFilter = url.searchParams.get("month");
        const nextTimeSpent = { ...state.timeSpent };
        if (dateFilter) {
          delete nextTimeSpent[dateFilter];
        } else if (monthFilter && MONTH_RE.test(monthFilter)) {
          for (const key of Object.keys(nextTimeSpent)) {
            if (key.startsWith(`${monthFilter}-`)) delete nextTimeSpent[key];
          }
        } else {
          for (const key of Object.keys(nextTimeSpent)) delete nextTimeSpent[key];
        }
        save({ ...state, timeSpent: nextTimeSpent });
        return empty(res);
      }
      return reply(
        res,
        { error: { type: "invalid_request_error", message: "Method not allowed." } },
        405,
      );
    }

    // 3. Monthly Recaps list: GET /reflections or /reflections/recaps
    if (rest === "" || rest === "recaps") {
      if (method === "GET") {
        const state = load();
        const tz = validTimezone(
          url.searchParams.get("timezone") ?? state.settings.timezone,
        );
        const [conversations, snapshot] = await Promise.all([
          allAccountConversations(ctx),
          ctx.snapshot().catch(() => ({ projects: [] as Project[] })),
        ]);
        if (!ensureCurrent()) {
          return reply(
            res,
            { error: { type: "api_error", message: "The account changed during this request." } },
            409,
          );
        }
        const deleted = new Set(state.deletedMonths);
        const discovered = discoverActivityMonths(conversations, state.timeSpent, tz);
        const months = new Set<string>([
          ...Object.keys(state.recaps),
          ...discovered.filter((m) => !deleted.has(m)),
        ]);
        const recaps: MonthlyRecap[] = [...months]
          .sort()
          .reverse()
          .map(
            (month) =>
              state.recaps[month] ??
              computeMonthlyRecap({
                month,
                conversations,
                projects: snapshot.projects,
                timeSpent: state.timeSpent,
                timezone: tz,
              }),
          );
        return reply(res, { recaps, data: recaps });
      }
      if (method === "DELETE" && rest === "recaps") {
        const state = load();
        const tz = validTimezone(state.settings.timezone);
        const conversations = await allAccountConversations(ctx);
        if (!ensureCurrent()) {
          return reply(
            res,
            { error: { type: "api_error", message: "The account changed during this request." } },
            409,
          );
        }
        const discovered = discoverActivityMonths(conversations, state.timeSpent, tz);
        const deletedMonths = [
          ...new Set([
            ...state.deletedMonths,
            ...Object.keys(state.recaps),
            ...discovered,
          ]),
        ].sort();
        const includeTimeSpent =
          url.searchParams.get("include_time_spent") === "true";
        save({
          ...state,
          recaps: {},
          deletedMonths,
          ...(includeTimeSpent ? { timeSpent: {} } : {}),
        });
        return empty(res);
      }
      return reply(
        res,
        { error: { type: "invalid_request_error", message: "Method not allowed." } },
        405,
      );
    }

    // 4. Generate recap: POST /reflections/recaps/generate
    if (rest === "recaps/generate" && method === "POST") {
      const rawBody = await readBoundedJson(req, MAX_BODY_BYTES).catch((err: unknown) => {
        if (err instanceof RequestBodyError) throw err;
        return {};
      });
      if (!ensureCurrent()) {
        return reply(
          res,
          { error: { type: "api_error", message: "The account changed during this request." } },
          409,
        );
      }
      const parsed = recapGenerateSchema.safeParse(rawBody);
      if (!parsed.success) {
        return reply(
          res,
          {
            error: {
              type: "invalid_request_error",
              message: "Choose a valid month (YYYY-MM) for recap generation.",
            },
          },
          400,
        );
      }
      const state = load();
      const tz = validTimezone(parsed.data.timezone ?? state.settings.timezone);
      const month = parsed.data.month ?? localDateParts(Date.now(), tz).monthStr;
      const [conversations, snapshot] = await Promise.all([
        allAccountConversations(ctx),
        ctx.snapshot().catch(() => ({ projects: [] as Project[] })),
      ]);
      if (!ensureCurrent()) {
        return reply(
          res,
          { error: { type: "api_error", message: "The account changed during this request." } },
          409,
        );
      }
      const recap = computeMonthlyRecap({
        month,
        conversations,
        projects: snapshot.projects,
        timeSpent: state.timeSpent,
        timezone: tz,
      });
      save({
        ...state,
        recaps: { ...state.recaps, [month]: recap },
        deletedMonths: state.deletedMonths.filter((m) => m !== month),
      });
      return reply(res, recap, 201);
    }

    // 5. Single month recap: /reflections/recaps/:month or /reflections/:month(/generate)
    const monthMatch =
      /^(?:recaps\/)?(\d{4}-(?:0[1-9]|1[0-2]))(?:\/(generate))?$/.exec(rest);
    if (monthMatch) {
      const [, month, action] = monthMatch;
      const state = load();
      const tz = validTimezone(
        url.searchParams.get("timezone") ?? state.settings.timezone,
      );

      if (method === "GET" && !action) {
        if (state.deletedMonths.includes(month) && !state.recaps[month]) {
          return reply(
            res,
            { error: { type: "not_found_error", message: "Monthly recap not found." } },
            404,
          );
        }
        if (state.recaps[month]) return reply(res, state.recaps[month]);
        const [conversations, snapshot] = await Promise.all([
          allAccountConversations(ctx),
          ctx.snapshot().catch(() => ({ projects: [] as Project[] })),
        ]);
        if (!ensureCurrent()) {
          return reply(
            res,
            { error: { type: "api_error", message: "The account changed during this request." } },
            409,
          );
        }
        const recap = computeMonthlyRecap({
          month,
          conversations,
          projects: snapshot.projects,
          timeSpent: state.timeSpent,
          timezone: tz,
        });
        if (recap.session_count === 0 && recap.recorded_time_ms === 0) {
          return reply(
            res,
            { error: { type: "not_found_error", message: "Monthly recap not found." } },
            404,
          );
        }
        return reply(res, recap);
      }

      if (method === "POST") {
        const [conversations, snapshot] = await Promise.all([
          allAccountConversations(ctx),
          ctx.snapshot().catch(() => ({ projects: [] as Project[] })),
        ]);
        if (!ensureCurrent()) {
          return reply(
            res,
            { error: { type: "api_error", message: "The account changed during this request." } },
            409,
          );
        }
        const recap = computeMonthlyRecap({
          month,
          conversations,
          projects: snapshot.projects,
          timeSpent: state.timeSpent,
          timezone: tz,
        });
        save({
          ...state,
          recaps: { ...state.recaps, [month]: recap },
          deletedMonths: state.deletedMonths.filter((m) => m !== month),
        });
        return reply(res, recap, 201);
      }

      if (method === "DELETE" && !action) {
        const nextRecaps = { ...state.recaps };
        delete nextRecaps[month];
        const deletedMonths = [...new Set([...state.deletedMonths, month])].sort();
        const nextTimeSpent = { ...state.timeSpent };
        if (url.searchParams.get("include_time_spent") === "true") {
          for (const key of Object.keys(nextTimeSpent)) {
            if (key.startsWith(`${month}-`)) delete nextTimeSpent[key];
          }
        }
        save({
          ...state,
          recaps: nextRecaps,
          deletedMonths,
          timeSpent: nextTimeSpent,
        });
        return empty(res);
      }
      return reply(
        res,
        { error: { type: "invalid_request_error", message: "Method not allowed." } },
        405,
      );
    }

    return reply(
      res,
      { error: { type: "not_found_error", message: "Reflection resource not found." } },
      404,
    );
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return reply(
        res,
        { error: { type: "invalid_request_error", message: error.message } },
        error.status,
      );
    }
    return reply(
      res,
      {
        error: {
          type: "api_error",
          message:
            error instanceof Error ? error.message : "Reflection request failed.",
        },
      },
      500,
    );
  }
}

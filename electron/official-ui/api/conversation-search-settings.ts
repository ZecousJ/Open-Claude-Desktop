import type http from "node:http";
import type { Conversation } from "../../../shared/types";
import { organizationUuid, reply, type AdapterContext } from "./context";

const THINKING_MODES = new Set(["auto", "standard", "off"]);
const EFFORT_LEVELS = new Set(["low", "medium", "high", "xhigh", "max", "ultra"]);
const ALLOWED_SETTINGS_KEYS = new Set([
  "enabled_web_search",
  "compass_mode",
  "thinking_mode",
  "effort_level",
  "display_settings",
]);

function isValidDisplaySettings(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "open_view") return false;
  const openView = (value as Record<string, unknown>).open_view;
  if (openView === null) return true;
  if (typeof openView !== "object" || Array.isArray(openView)) return false;
  try {
    return Buffer.byteLength(JSON.stringify(openView), "utf8") <= 2048;
  } catch {
    return false;
  }
}

export async function saveConversationSearchSettings(
  res: http.ServerResponse,
  path: string,
  body: unknown,
  pageId: string,
  resolve: (id: string) => string,
  ctx: AdapterContext,
  row: (conversation: Conversation) => unknown,
): Promise<boolean> {
  const error = (status: number, message: string) => reply(res, {
    type: "error", error: { type: "api_error", message,
      details: { error_visibility: "user_facing" } },
  }, status);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !("settings" in body))
    return error(400, "Update conversation settings separately.");
  const rawSettings = body.settings;
  if (!rawSettings || typeof rawSettings !== "object" || Array.isArray(rawSettings))
    return error(400, "Invalid conversation settings payload.");
  const settings = rawSettings as Record<string, unknown>;
  const keys = Object.keys(settings);
  if (keys.length === 0 || keys.some((key) => !ALLOWED_SETTINGS_KEYS.has(key)))
    return error(400, "Unsupported conversation setting.");
  const hasWebSearch = Object.hasOwn(settings, "enabled_web_search");
  const hasCompassMode = Object.hasOwn(settings, "compass_mode");
  const hasThinkingMode = Object.hasOwn(settings, "thinking_mode");
  const hasEffortLevel = Object.hasOwn(settings, "effort_level");
  const hasDisplaySettings = Object.hasOwn(settings, "display_settings");
  if (hasWebSearch && typeof settings.enabled_web_search !== "boolean")
    return error(400, "Only a boolean enabled_web_search setting is supported.");
  if (hasCompassMode && settings.compass_mode !== null && settings.compass_mode !== "advanced")
    return error(400, "Unsupported compass_mode setting.");
  if (hasThinkingMode && settings.thinking_mode !== null &&
      (typeof settings.thinking_mode !== "string" || !THINKING_MODES.has(settings.thinking_mode)))
    return error(400, "Unsupported thinking_mode setting.");
  if (hasEffortLevel && settings.effort_level !== null &&
      (typeof settings.effort_level !== "string" || !EFFORT_LEVELS.has(settings.effort_level)))
    return error(400, "Unsupported effort_level setting.");
  if (hasDisplaySettings && !isValidDisplaySettings(settings.display_settings))
    return error(400, "Unsupported display_settings payload.");
  const wantsWebSearchWrite = hasWebSearch;
  const wantsResearchEnable = hasCompassMode && settings.compass_mode === "advanced";
  if ((wantsWebSearchWrite || wantsResearchEnable) &&
      (ctx.readOnly || ctx.strictActionSemantics) && ctx.allowCompletionWebSearch !== true)
    return error(403, "Use the supported conversation settings control on this host.");
  const owner = ctx.account()?.id, identity = ctx.sessionIdentity?.(), directory = ctx.stateDirectory?.();
  const org = /^\/api\/organizations\/([^/]+)\//.exec(path)?.[1];
  if (!owner || org !== organizationUuid(owner))
    return error(404, "Conversation not found.");
  const id = resolve(pageId);
  const current = () => ctx.account()?.id === owner &&
    ctx.sessionIdentity?.() === identity && ctx.stateDirectory?.() === directory &&
    ctx.isCurrent?.() !== false && resolve(pageId) === id;
  const owned = (c: Awaited<ReturnType<AdapterContext["loadConversation"]>>) =>
    c?.id === id &&
    (c.mode === "chat" || (c.mode === "cowork" && (!ctx.readOnly || ctx.officialCoworkHistory === true))) &&
    (!c.sessionAuthors?.ownerAccountUuid || c.sessionAuthors.ownerAccountUuid === owner);
  try {
    if (!current()) return error(409, "The account changed during this request.");
    const before = await ctx.loadConversation(id);
    if (!current()) return error(409, "The account changed during this request.");
    if (!owned(before)) return error(404, "Conversation not found.");
    let wroteWebSearch: boolean | undefined;
    let wroteResearch: boolean | undefined;
    if (hasWebSearch) {
      const enabled = settings.enabled_web_search as boolean;
      await ctx.call("setConversationWebSearch", id, enabled);
      wroteWebSearch = enabled;
    }
    if (hasCompassMode) {
      const wantResearch = settings.compass_mode === "advanced";
      if (Boolean(before?.research) !== wantResearch) {
        await ctx.call("setConversationResearch", id, wantResearch);
        wroteResearch = wantResearch;
      }
    }
    if (!current()) return error(409, "The account changed before the save could be confirmed.");
    const saved = wroteWebSearch !== undefined || wroteResearch !== undefined
      ? await ctx.loadConversation(id)
      : before;
    if (!current() || !owned(saved) || saved?.createdAt !== before?.createdAt ||
        (wroteWebSearch !== undefined && Boolean(saved?.webSearch) !== wroteWebSearch) ||
        (wroteResearch !== undefined && Boolean(saved?.research) !== wroteResearch))
      return error(409, "The conversation setting could not be confirmed. Reopen the conversation.");
    return reply(res, row(saved!));
  } catch {
    return error(503, "The conversation setting could not be confirmed. Reopen the conversation before retrying.");
  }
}

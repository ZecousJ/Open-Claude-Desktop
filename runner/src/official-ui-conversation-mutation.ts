import {
  officialUiConversationMutation,
  officialUiRequestMaxBytes,
  parseOfficialChatReadState,
  type OfficialUiReadRequest,
} from "../../shared/official-ui-web";

const uuidRe = /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/;
const thinkingModes = new Set(["auto", "standard", "off"]);
const effortLevels = new Set(["low", "medium", "high", "xhigh", "max", "ultra"]);
const allowedSettingsKeys = new Set([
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

function isValidSettingsPatch(
  raw: unknown,
  allowWebSearch: boolean,
): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const settings = raw as Record<string, unknown>;
  const keys = Object.keys(settings);
  if (keys.length === 0 || keys.some((key) => !allowedSettingsKeys.has(key)))
    return false;
  if (Object.hasOwn(settings, "enabled_web_search")) {
    if (!allowWebSearch || typeof settings.enabled_web_search !== "boolean")
      return false;
  }
  if (Object.hasOwn(settings, "compass_mode")) {
    if (settings.compass_mode !== null && settings.compass_mode !== "advanced")
      return false;
    if (settings.compass_mode === "advanced" && !allowWebSearch) return false;
  }
  if (Object.hasOwn(settings, "thinking_mode")) {
    if (
      settings.thinking_mode !== null &&
      (typeof settings.thinking_mode !== "string" ||
        !thinkingModes.has(settings.thinking_mode))
    )
      return false;
  }
  if (Object.hasOwn(settings, "effort_level")) {
    if (
      settings.effort_level !== null &&
      (typeof settings.effort_level !== "string" ||
        !effortLevels.has(settings.effort_level))
    )
      return false;
  }
  if (Object.hasOwn(settings, "display_settings")) {
    if (!isValidDisplaySettings(settings.display_settings)) return false;
  }
  return true;
}

function isValidName(value: unknown): boolean {
  return typeof value === "string" && !!value.trim() && value.length <= 1000;
}

/** Fail closed before dispatching a Web mutation to the desktop route adapter. */
export function validateOfficialConversationMutation(
  request: OfficialUiReadRequest,
  options: { allowWebSearch?: boolean } = {},
): boolean {
  const kind = officialUiConversationMutation(request.method, request.path);
  if (
    !kind ||
    (request.body !== undefined && !(request.body instanceof Uint8Array))
  )
    return false;
  const bytes = request.body ?? new Uint8Array();
  if (bytes.byteLength > officialUiRequestMaxBytes) return false;
  if (
    bytes.length &&
    !/^application\/json(?:\s*;.*)?$/i.test(request.contentType ?? "")
  )
    return false;
  try {
    const body = bytes.length
      ? JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
      : {};
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    const keys = Object.keys(body);
    const isSettingsUpdate =
      kind === "update" &&
      keys.length === 1 &&
      keys[0] === "settings" &&
      isValidSettingsPatch(body.settings, options.allowWebSearch === true);
    if (request.path.endsWith("?via=auto"))
      return kind === "update" && keys.length === 1 && keys[0] === "name" && isValidName(body.name);
    if (request.path.endsWith("?rendering_mode=raw"))
      return (
        isSettingsUpdate ||
        (kind === "update" &&
          keys.length === 1 &&
          ((keys[0] === "is_archived" && typeof body.is_archived === "boolean") ||
            (keys[0] === "is_starred" && typeof body.is_starred === "boolean") ||
            (keys[0] === "name" && isValidName(body.name))))
      );
    if (kind === "update")
      return (
        isSettingsUpdate ||
        (keys.length > 0 &&
          keys.every((key) =>
            key === "name"
              ? isValidName(body.name)
              : (key === "is_starred" || key === "is_archived") &&
                typeof body[key] === "boolean",
          ))
      );
    if (kind === "read")
      return !!parseOfficialChatReadState(request.method, body);
    if (kind === "stop")
      return keys.length === 0 || keys.length === 1 && keys[0] === "completion_request_id" &&
        typeof body.completion_request_id === "string" &&
        uuidRe.test(body.completion_request_id);
    return keys.length === 0;
  } catch {
    return false;
  }
}

import { branchPrefixProblem } from "./branch-prefix";
import {
  preference,
  preferenceDefaults,
  type SettingsPreferences,
} from "./settings-extras";
import type { OfficialUiReadRequest } from "./official-ui-web";
import { isOfficialAccountSettingsPath } from "./official-ui-account-prefs";

export type CodeSettingsPatch = Pick<
  SettingsPreferences,
  | "codeBranchPrefix"
  | "defaultTranscriptView"
  | "ccPromptSuggestions"
  | "prAutoArchive"
  | "prAutoCreate"
  | "prAutoCreateDraft"
  | "prAutoFix"
> & { workflows?: { enabled: boolean } };
const transcriptViews = ["normal", "thinking", "verbose"] as const;
const isTranscriptView = (
  value: unknown,
): value is (typeof transcriptViews)[number] =>
  typeof value === "string" &&
  (transcriptViews as readonly string[]).includes(value);
export const officialCodeSettingsPath = "/api/claudex/code-settings";
const booleanSettings = [
  ["ccr_prompt_suggestions", "ccPromptSuggestions"],
  ["ccr_auto_archive_on_pr_close", "prAutoArchive"],
  ["ccr_auto_create_pr_on_push", "prAutoCreate"],
  ["ccr_auto_create_pr_as_draft", "prAutoCreateDraft"],
  ["ccr_autofix_on_pr_create", "prAutoFix"],
] as const;

export function savedCodeSettings(
  settings: SettingsPreferences,
): CodeSettingsPatch {
  const { codeBranchPrefix, defaultTranscriptView } = settings;
  return {
    ...(typeof codeBranchPrefix === "string" &&
    branchPrefixProblem(codeBranchPrefix) === null
      ? {
          codeBranchPrefix:
            codeBranchPrefix || preferenceDefaults.codeBranchPrefix,
        }
      : {}),
    ...(isTranscriptView(defaultTranscriptView)
      ? { defaultTranscriptView }
      : {}),
    ...(typeof settings.workflows?.enabled === "boolean"
      ? { workflows: { enabled: settings.workflows.enabled } }
      : {}),
    ...Object.fromEntries(booleanSettings.flatMap(([, key]) =>
      typeof settings[key] === "boolean" ? [[key, settings[key]]] : [],
    )),
  };
}

/** The account switch changes only enabled. Size and keyword preferences stay on each host. */
export function codeSettingsUpdate(settings: SettingsPreferences, patch: CodeSettingsPatch) {
  if (!patch.workflows) return patch;
  return {
    ...patch,
    workflows: settings.workflows?.enabled === patch.workflows.enabled
      ? settings.workflows
      : { ...settings.workflows, enabled: patch.workflows.enabled },
  };
}

export function codeSettingsWire(patch: CodeSettingsPatch) {
  return {
    ...(patch.codeBranchPrefix !== undefined
      ? { ccr_branch_prefix: patch.codeBranchPrefix }
      : {}),
    ...(patch.defaultTranscriptView !== undefined
      ? { code_default_transcript_view: patch.defaultTranscriptView }
      : {}),
    ...(patch.workflows
      ? { ccr_dynamic_workflows: patch.workflows.enabled }
      : {}),
    ...Object.fromEntries(booleanSettings.flatMap(([wire, key]) =>
      patch[key] === undefined ? [] : [[wire, patch[key]]],
    )),
  };
}

export function officialCodeSettings(settings: SettingsPreferences) {
  const prefix = preference(settings, "codeBranchPrefix");
  return {
    ccr_branch_prefix:
      prefix && branchPrefixProblem(prefix) === null
        ? prefix
        : preferenceDefaults.codeBranchPrefix,
    code_default_transcript_view: preference(settings, "defaultTranscriptView"),
    ccr_prompt_suggestions: preference(settings, "ccPromptSuggestions"),
    ccr_dynamic_workflows: settings.workflows?.enabled !== false,
    ccr_auto_archive_on_pr_close: preference(settings, "prAutoArchive"),
    ccr_auto_create_pr_on_push: preference(settings, "prAutoCreate"),
    ccr_auto_create_pr_as_draft: settings.prAutoCreateDraft ?? true,
    ccr_autofix_on_pr_create: preference(settings, "prAutoFix"),
  };
}

export function parseOfficialCodeSettings(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return undefined;
  const hasPrefix = "ccr_branch_prefix" in body;
  const hasTranscriptView = "code_default_transcript_view" in body;
  const hasWorkflows = "ccr_dynamic_workflows" in body;
  const toggles = booleanSettings.filter(([wire]) => wire in body);
  if (!hasPrefix && !hasTranscriptView && !hasWorkflows && toggles.length === 0)
    return undefined;
  if (
    Object.keys(body).length !==
    Number(hasPrefix) + Number(hasTranscriptView) + Number(hasWorkflows) + toggles.length
  )
    throw Error("Update Code settings separately from other account settings.");

  const patch: CodeSettingsPatch = {};
  if (hasPrefix) {
    const prefix =
      typeof body.ccr_branch_prefix === "string"
        ? body.ccr_branch_prefix.trim()
        : undefined;
    if (prefix === undefined || branchPrefixProblem(prefix))
      throw Error("Choose a valid branch prefix.");
    patch.codeBranchPrefix =
      prefix || preferenceDefaults.codeBranchPrefix;
  }
  if (hasTranscriptView) {
    const view = Object.getOwnPropertyDescriptor(
      body,
      "code_default_transcript_view",
    )?.value;
    if (!isTranscriptView(view))
      throw Error("Choose a valid transcript view.");
    patch.defaultTranscriptView = view;
  }
  if (hasWorkflows) {
    if (typeof body.ccr_dynamic_workflows !== "boolean")
      throw Error("Choose whether to enable dynamic workflows.");
    patch.workflows = { enabled: body.ccr_dynamic_workflows };
  }
  for (const [wire, key] of toggles) {
    const enabled = Object.getOwnPropertyDescriptor(body, wire)?.value;
    if (typeof enabled !== "boolean")
      throw Error("Choose whether to enable this Code setting.");
    patch[key] = enabled;
  }
  return { patch, wire: codeSettingsWire(patch) };
}

export function parseOfficialCodeSettingsRequest(
  request: OfficialUiReadRequest,
) {
  if (
    request.method !== "PATCH" ||
    !isOfficialAccountSettingsPath(request.path) ||
    !(request.body instanceof Uint8Array) ||
    !/^application\/json(?:\s*;.*)?$/i.test(request.contentType ?? "")
  )
    return undefined;
  return parseOfficialCodeSettings(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(request.body)),
  );
}

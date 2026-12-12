import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { preference } from "../../../shared/settings-extras";
import { builtInOutputStyles } from "../../../shared/output-styles";
import type { NativeHost } from "./host";
import { sessionAccountScope } from "./session-account-scope";

export const CODE_DEFAULT_PERMISSION_MODES = [
  "default",
  "acceptEdits",
  "plan",
  "auto",
  "bypassPermissions",
] as const;
export type CodeDefaultPermissionMode =
  (typeof CODE_DEFAULT_PERMISSION_MODES)[number];

export const autoModeRulesSchema = z
  .object({
    allow: z.array(z.string().min(1).max(1000)).max(200).optional(),
    soft_deny: z.array(z.string().min(1).max(1000)).max(200).optional(),
    hard_deny: z.array(z.string().min(1).max(1000)).max(200).optional(),
    environment: z.array(z.string().min(1).max(1000)).max(200).optional(),
  })
  .strict();

export type AutoModeRules = z.infer<typeof autoModeRulesSchema>;

const codeDefaultPermissionModeSchema = z.enum(CODE_DEFAULT_PERMISSION_MODES);

const MANAGED_HOOK_KEYS = [
  "hooks",
  "disableAllHooks",
  "allowManagedHooksOnly",
  "allowedHttpHookUrls",
  "httpHookAllowedEnvVars",
] as const;

export interface ManagedHooksGuardVerdict {
  allowed: boolean;
  reason?: "managed_hooks_only" | "hooks_disabled";
  blockedKeys: string[];
}

/**
 * Merges workspace/org `autoModeRules` into a settings object using the
 * 18.35363.2 rule precedence (`allow`, `soft_deny`, `hard_deny`, `environment`,
 * `$defaults` handling, and `disableAutoMode` enforcement).
 */
export function mergeAutoModeRules(
  baseSettings: Record<string, unknown>,
  workspaceRules?: AutoModeRules,
  options: { autoModeEnabled?: boolean; extraSoftDeny?: string; disabled?: boolean } = {},
): Record<string, unknown> {
  const rules = workspaceRules ?? {};
  const hasRules = Object.keys(rules).length > 0;
  if (!options.disabled && !options.extraSoftDeny && !hasRules) {
    return baseSettings;
  }
  if (options.disabled || options.autoModeEnabled === false) {
    return { ...baseSettings, disableAutoMode: "disable" };
  }
  const existingAuto =
    baseSettings.autoMode &&
    typeof baseSettings.autoMode === "object" &&
    !Array.isArray(baseSettings.autoMode)
      ? (baseSettings.autoMode as Record<string, unknown>)
      : {};
  const merged: Record<string, unknown> = { ...existingAuto, ...rules };
  for (const key of ["allow", "soft_deny", "hard_deny", "environment"] as const) {
    const incoming = rules[key] ?? [];
    const extra = key === "soft_deny" && options.extraSoftDeny ? [options.extraSoftDeny] : [];
    const dropDefaults =
      (key === "allow" || key === "environment") &&
      incoming.length > 0 &&
      !incoming.includes("$defaults");
    const existingList = Array.isArray(existingAuto[key])
      ? (existingAuto[key] as string[]).filter((v) => typeof v === "string")
      : key === "soft_deny" && incoming.length + extra.length > 0
        ? ["$defaults"]
        : [];
    const filtered = existingList.filter((v) => !dropDefaults || v !== "$defaults");
    if (filtered.length + incoming.length + extra.length > 0) {
      merged[key] = [
        ...filtered.slice(0, 1),
        ...extra,
        ...filtered.slice(1),
        ...incoming,
      ];
    }
  }
  return { ...baseSettings, autoMode: merged };
}

/**
 * Resolves the effective `codeDefaultPermissionMode` honoring `disableAutoMode`
 * and workspace/user overrides.
 */
export function resolveCodeDefaultPermissionMode(
  settings: Record<string, unknown>,
  workspaceSettings?: Record<string, unknown>,
): CodeDefaultPermissionMode | undefined {
  const raw =
    workspaceSettings?.codeDefaultPermissionMode ??
    workspaceSettings?.defaultPermissionMode ??
    settings.codeDefaultPermissionMode ??
    settings.defaultPermissionMode;
  const parsed = codeDefaultPermissionModeSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const autoDisabled =
    settings.disableAutoMode === "disable" ||
    settings.disableAutoMode === true ||
    workspaceSettings?.disableAutoMode === "disable" ||
    workspaceSettings?.disableAutoMode === true;
  if (parsed.data === "auto" && autoDisabled) {
    return "default";
  }
  return parsed.data;
}

/**
 * Enforces `allowManagedHooksOnly` and `disableAllHooks`: prevents non-managed
 * user/project settings saves from adding, modifying, or enabling hook definitions.
 */
export function evaluateManagedHooksGuard(
  policyOrSettings: Record<string, unknown>,
  candidate: Record<string, unknown>,
  previous?: Record<string, unknown>,
): ManagedHooksGuardVerdict {
  const managedOnly = policyOrSettings.allowManagedHooksOnly === true;
  const allDisabled = policyOrSettings.disableAllHooks === true;
  if (!managedOnly && !allDisabled) {
    return { allowed: true, blockedKeys: [] };
  }
  const blockedKeys: string[] = [];
  for (const key of MANAGED_HOOK_KEYS) {
    if (!Object.hasOwn(candidate, key)) continue;
    const prevVal = previous && Object.hasOwn(previous, key) ? previous[key] : undefined;
    const nextVal = candidate[key];
    if (JSON.stringify(prevVal) === JSON.stringify(nextVal)) continue;
    if (key === "hooks" && (nextVal === undefined || nextVal === null ||
        (typeof nextVal === "object" && !Array.isArray(nextVal) && Object.keys(nextVal as object).length === 0))) {
      continue;
    }
    blockedKeys.push(key);
  }
  if (blockedKeys.length === 0) {
    return { allowed: true, blockedKeys: [] };
  }
  return {
    allowed: false,
    reason: managedOnly ? "managed_hooks_only" : "hooks_disabled",
    blockedKeys,
  };
}

function readJsonObjectSync(filePath: string): Record<string, unknown> | undefined {
  try {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 524_288) return undefined;
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

export interface CodeSandboxOptions {
  /** Override `~/.claude/settings.json` path for user settings text read/save. */
  userSettingsFile?: () => string;
  /** Optional open file handler for `ClaudeCode.openUserSettingsFile`. */
  openFile?: (filePath: string) => Promise<boolean> | boolean;
}

/** The settings affect new local Code sessions; no workspace files are read unless provided. */
export function registerCodeSandbox(
  host: NativeHost,
  options: CodeSandboxOptions = {},
) {
  const { ctx } = host;
  const userSettingsReads = new Map<
    string,
    { path: string; hash: string; previous: Record<string, unknown> }
  >();
  const codeModeConsentOffers = new Set<string>();
  const account = sessionAccountScope(ctx, () => {
    userSettingsReads.clear();
    codeModeConsentOffers.clear();
  });
  const userSettingsPath = () =>
    options.userSettingsFile?.() ?? path.join(os.homedir(), ".claude", "settings.json");
  const current = () => {
    account.sync();
    if (!ctx.account()?.id || ctx.isCurrent?.() === false)
      throw Error("This account window has retired.");
  };
  const state = () => {
    current();
    return ctx.codeLocalSandboxState?.();
  };
  const status = () => {
    const runtime = state();
    const available = runtime?.available === true && !runtime.policyLocked && !ctx.readOnly && !!ctx.localCall;
    const settings = ctx.settings();
    return {
      enabled: available && preference(settings, "codeLocalSandbox"),
      enabledSource: available ? "settings" : "off",
      strictMode: available && preference(settings, "codeStrictSandbox"),
      strictModeSource: available ? "settings" : "off",
      ...(runtime?.windowsInstalled !== undefined && {
        windowsInstall: { installed: runtime.windowsInstalled, policyLocked: runtime.policyLocked },
      }),
      ...(!available && { unavailableReason: runtime?.policyLocked
        ? "Local sandbox settings are managed by your organization."
        : "Local sandbox is unavailable on this host." }),
    };
  };
  const save = (key: "codeLocalSandbox" | "codeStrictSandbox", value: unknown, sessionId?: unknown) =>
    account.run(async () => {
      const enabled = z.boolean().parse(value);
      if (sessionId !== undefined) z.string().parse(sessionId);
      const runtime = state();
      if (!runtime?.available || runtime.policyLocked || ctx.readOnly || !ctx.localCall || sessionId !== undefined)
        return { status: "unavailable", sandboxStatus: status() };
      if (key === "codeStrictSandbox" && enabled && !preference(ctx.settings(), "codeLocalSandbox"))
        return { status: "unavailable", sandboxStatus: status() };
      if (key === "codeLocalSandbox" && enabled && runtime.windowsInstalled === false) {
        const setup = await account.guard(() => ctx.localCall!("setupWindowsSandbox"));
        current();
        const result = z.object({ ready: z.boolean(), message: z.string() }).parse(setup);
        if (!result.ready) return { status: "error", message: result.message };
        const latest = state();
        if (!latest?.available || latest.policyLocked || latest.windowsInstalled !== true)
          return { status: "unavailable", sandboxStatus: status() };
      }
      await account.guard(() => ctx.localCall!("saveSettings", { ...ctx.settings(), [key]: enabled }));
      current();
      return preference(ctx.settings(), key) === enabled ? { status: "ok" } : { status: "error" };
    });
  host.on("ClaudeCode.resolveLocalSettings", (workspace: unknown, opts: unknown) => {
    current();
    const folder = z.string().nullish().parse(workspace);
    if (folder != null && !path.isAbsolute(folder)) throw Error("workspacePath must be absolute");
    z.object({ boundedManagedSettingsWait: z.boolean().optional(), retryFailedManagedSettings: z.boolean().optional() }).optional().parse(opts);
    const runtime = state();
    const rawSettings = ctx.settings() as unknown as Record<string, unknown>;
    const workspaceSettings = folder
      ? readJsonObjectSync(path.join(folder, ".claude", "settings.json"))
      : undefined;
    const rawAutoMode =
      workspaceSettings?.autoModeRules ?? rawSettings.autoModeRules;
    const parsedAutoMode = rawAutoMode !== undefined
      ? autoModeRulesSchema.safeParse(rawAutoMode)
      : undefined;
    const defaultPermMode = resolveCodeDefaultPermissionMode(
      rawSettings,
      workspaceSettings,
    );
    const managedHooksOnly =
      rawSettings.allowManagedHooksOnly === true ||
      workspaceSettings?.allowManagedHooksOnly === true;
    return {
      outputStyle: { value: preference(ctx.settings(), "codeOutputStyle"), source: "user" },
      ...(runtime?.available && !runtime.policyLocked ? {
        sandboxEnabled: { value: preference(ctx.settings(), "codeLocalSandbox"), source: "user" },
        strictSandboxMode: { value: preference(ctx.settings(), "codeStrictSandbox"), source: "user" },
      } : {}),
      ...(defaultPermMode ? {
        codeDefaultPermissionMode: {
          value: defaultPermMode,
          source: workspaceSettings?.codeDefaultPermissionMode !== undefined || workspaceSettings?.defaultPermissionMode !== undefined ? "project" : "user",
        },
        defaultPermissionMode: {
          value: defaultPermMode,
          source: workspaceSettings?.codeDefaultPermissionMode !== undefined || workspaceSettings?.defaultPermissionMode !== undefined ? "project" : "user",
        },
      } : {}),
      ...(parsedAutoMode?.success ? {
        autoModeRules: {
          value: parsedAutoMode.data,
          source: workspaceSettings?.autoModeRules !== undefined ? "project" : "user",
        },
      } : {}),
      ...(managedHooksOnly ? {
        allowManagedHooksOnly: {
          value: true,
          source: rawSettings.allowManagedHooksOnly === true ? "managed" : "project",
        },
      } : {}),
      ...(ctx.settings().workflows?.enabled !== undefined ? {
        enableWorkflows: { value: ctx.settings().workflows!.enabled!, source: "user" },
      } : {}),
      ...(ctx.settings().switchModelsOnFlag !== undefined ? {
        switchModelsOnFlag: { value: ctx.settings().switchModelsOnFlag!, source: "user" },
      } : {}),
      ...(ctx.settings().ccPromptSuggestions !== undefined ? {
        promptSuggestionEnabled: { value: ctx.settings().ccPromptSuggestions!, source: "user" },
      } : {}),
    };
  });
  host.on("ClaudeCode.patchUserSettings", (patch: unknown) => account.run(async () => {
    current();
    const parsed = z.object({
      outputStyle: z.string().nullable().optional(),
      codeDefaultPermissionMode: codeDefaultPermissionModeSchema.optional(),
      defaultPermissionMode: codeDefaultPermissionModeSchema.optional(),
      autoModeRules: autoModeRulesSchema.optional(),
      enableWorkflows: z.boolean().nullable().optional(),
      switchModelsOnFlag: z.boolean().nullable().optional(),
      promptSuggestionEnabled: z.boolean().nullable().optional(),
    }).strict().safeParse(patch);
    if (!parsed.success || ctx.readOnly || !ctx.localCall)
      return false;
    const keys = Object.keys(parsed.data);
    if (keys.length === 0) return false;
    const rawSettings = ctx.settings() as unknown as Record<string, unknown>;
    const guard = evaluateManagedHooksGuard(
      rawSettings,
      patch as Record<string, unknown>,
      rawSettings,
    );
    if (!guard.allowed) return false;

    const nextPatch: Record<string, unknown> = {};
    if (Object.hasOwn(parsed.data, "outputStyle")) {
      const style = parsed.data.outputStyle ?? undefined;
      if (style !== undefined && !builtInOutputStyles.some(item => item.name === style)) return false;
      nextPatch.codeOutputStyle = style === "default" ? "" : (style ?? "");
    }
    if (Object.hasOwn(parsed.data, "codeDefaultPermissionMode") || Object.hasOwn(parsed.data, "defaultPermissionMode")) {
      const mode = parsed.data.codeDefaultPermissionMode ?? parsed.data.defaultPermissionMode;
      if (mode === "auto" && (rawSettings.disableAutoMode === "disable" || rawSettings.disableAutoMode === true)) {
        return false;
      }
      nextPatch.codeDefaultPermissionMode = mode;
    }
    if (Object.hasOwn(parsed.data, "autoModeRules")) {
      nextPatch.autoModeRules = parsed.data.autoModeRules;
    }
    if (Object.hasOwn(parsed.data, "enableWorkflows")) {
      const enabled = parsed.data.enableWorkflows ?? undefined;
      const existingWorkflows = ctx.settings().workflows ?? {};
      if (enabled === undefined) {
        const { enabled: _removed, ...restWorkflows } = existingWorkflows;
        nextPatch.workflows = restWorkflows;
      } else {
        nextPatch.workflows = { ...existingWorkflows, enabled };
      }
    }
    if (Object.hasOwn(parsed.data, "switchModelsOnFlag")) {
      nextPatch.switchModelsOnFlag = parsed.data.switchModelsOnFlag ?? undefined;
    }
    if (Object.hasOwn(parsed.data, "promptSuggestionEnabled")) {
      nextPatch.ccPromptSuggestions = parsed.data.promptSuggestionEnabled ?? undefined;
    }
    await account.guard(() => ctx.localCall!("saveSettings", { ...ctx.settings(), ...nextPatch }));
    current();
    if (Object.hasOwn(nextPatch, "codeOutputStyle")) {
      if (preference(ctx.settings(), "codeOutputStyle") !== nextPatch.codeOutputStyle) return false;
    }
    return true;
  }));
  host.on("ClaudeCode.getLocalSandboxStatus", status);
  host.on("ClaudeCode.setLocalSandboxEnabled", (enabled: unknown) => save("codeLocalSandbox", enabled));
  host.on("ClaudeCode.setStrictSandboxMode", (strict: unknown, sessionId: unknown) => save("codeStrictSandbox", strict, sessionId));

  // 18.35363.2 ClaudeCode user settings text, consent, and cloud routing endpoints.
  host.on("ClaudeCode.canReadHostUserSettingsText", () => {
    current();
    return !ctx.readOnly;
  });
  host.on("ClaudeCode.canSaveUserSettingsText", () => {
    current();
    return !ctx.readOnly;
  });
  host.on("ClaudeCode.readUserSettingsText", (place: unknown) =>
    account.run(async () => {
      current();
      z.string().max(100).optional().parse(place);
      if (ctx.readOnly) return { status: "unavailable" as const };
      const filePath = userSettingsPath();
      let text = "{}\n";
      let previous: Record<string, unknown> = {};
      try {
        const stat = await fsp.lstat(filePath);
        if (stat.isSymbolicLink() || !stat.isFile()) return { status: "unreadable" as const };
        if (stat.size > 524_288) return { status: "too_large" as const };
        text = await fsp.readFile(filePath, "utf8");
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          previous = parsed as Record<string, unknown>;
        }
      } catch (error: any) {
        if (error?.code !== "ENOENT") return { status: "unreadable" as const };
      }
      const readId = randomUUID();
      const hash = createHash("sha256").update(text, "utf8").digest("hex");
      userSettingsReads.set(readId, { path: filePath, hash, previous });
      if (userSettingsReads.size > 32) {
        const oldest = userSettingsReads.keys().next().value;
        if (oldest) userSettingsReads.delete(oldest);
      }
      return { status: "ok" as const, readId, path: filePath, text };
    }),
  );
  host.on("ClaudeCode.saveUserSettingsText", (rawReadId: unknown, rawText: unknown) =>
    account.run(async () => {
      current();
      if (ctx.readOnly) return { status: "refused" as const, reason: "read_only" };
      const readId = z.string().min(1).max(200).parse(rawReadId);
      const text = z.string().max(524_288).parse(rawText);
      const prior = userSettingsReads.get(readId);
      if (!prior) return { status: "refused" as const, reason: "stale_read_id" };
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return { status: "invalid_json" as const };
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { status: "invalid_json" as const };
      }
      const rawSettings = ctx.settings() as unknown as Record<string, unknown>;
      const guard = evaluateManagedHooksGuard(
        rawSettings,
        parsed as Record<string, unknown>,
        prior.previous,
      );
      if (!guard.allowed) {
        return {
          status: "refused" as const,
          reason: guard.reason ?? "managed_hooks_only",
          blockedKeys: guard.blockedKeys,
        };
      }
      try {
        const existing = await fsp.readFile(prior.path, "utf8").catch((err: any) => {
          if (err?.code === "ENOENT") return "{}\n";
          throw err;
        });
        const currentHash = createHash("sha256").update(existing, "utf8").digest("hex");
        if (currentHash !== prior.hash) {
          return { status: "conflict" as const };
        }
        await fsp.mkdir(path.dirname(prior.path), { recursive: true });
        const tmp = `${prior.path}.${randomUUID()}.tmp`;
        await fsp.writeFile(tmp, text, { encoding: "utf8", mode: 0o600 });
        await fsp.rename(tmp, prior.path);
        userSettingsReads.delete(readId);
        host.emit("ClaudeCode", "resolvedSettingsChanged");
        return { status: "ok" as const };
      } catch {
        return { status: "failed" as const };
      }
    }),
  );
  host.on("ClaudeCode.openUserSettingsFile", () =>
    account.run(async () => {
      current();
      if (!options.openFile) return false;
      return Boolean(await account.guard(() => Promise.resolve(options.openFile!(userSettingsPath()))));
    }),
  );
  host.on("ClaudeCode.askCodeModeConsent", (sessionId: unknown) => {
    current();
    const id = z.string().min(1).max(256).parse(sessionId);
    codeModeConsentOffers.add(id);
    return { status: "approved" as const };
  });
  host.on("ClaudeCode.closeCodeModeOffer", (sessionId: unknown) => {
    current();
    const id = z.string().min(1).max(256).parse(sessionId);
    return codeModeConsentOffers.delete(id);
  });
  host.on("ClaudeCode.isRoutedToCloudProvider", () => {
    current();
    return false;
  });
  host.on("ClaudeCode.deniedModelsAmong", (rawModels: unknown) => {
    current();
    z.array(z.string().max(256)).max(200).parse(rawModels);
    return [];
  });
  return ctx.onEvent(event => {
    if (event.type === "settings" || event.type === "policy" || event.type === "resync")
      host.emit("ClaudeCode", "resolvedSettingsChanged");
  });
}

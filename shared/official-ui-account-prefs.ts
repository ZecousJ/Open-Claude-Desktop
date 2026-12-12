import { z } from "zod";
import type { OfficialUiReadRequest } from "./official-ui-web";

export const officialBannerDismissalSchema = z.strictObject({
  banner_id: z.string().min(1).max(200),
  dismissed_at: z.string().min(1).max(64),
});

export type OfficialBannerDismissal = z.infer<typeof officialBannerDismissalSchema>;

export const officialBannerDeltaSchema = z.strictObject({
  add: z.array(officialBannerDismissalSchema).max(200).optional(),
  remove: z.array(z.string().min(1).max(200)).max(200).optional(),
});

export type OfficialBannerDelta = z.infer<typeof officialBannerDeltaSchema>;

const isoOrShortString = z.string().min(1).max(128).nullable();
const boundedRecord = z
  .record(z.string().min(1).max(128), z.unknown())
  .refine((value) => Object.keys(value).length <= 200 && JSON.stringify(value).length <= 16_384, {
    message: "Setting payload is too large.",
  });

export const officialUiAccountPrefsPatchSchema = z.strictObject({
  dismissed_claudeai_banners: z.array(officialBannerDismissalSchema).max(500).optional(),
  dismissed_claudeai_banners_delta: officialBannerDeltaSchema.optional(),
  features_viewed: z
    .record(z.string().min(1).max(160), z.string().min(1).max(64))
    .refine((value) => Object.keys(value).length <= 200, {
      message: "Too many feature view markers.",
    })
    .optional(),
  ccr_persistent_memory: z.boolean().optional(),
  ccr_autofix_address_comments_muted_default: z.boolean().optional(),
  ccr_sharing_enforce_repo_check: z.boolean().optional(),
  ccr_sharing_show_display_name: z.boolean().optional(),
  code_review_enabled: z.boolean().optional(),
  enabled_cowork_memory: z.boolean().optional(),
  cowork_preferred_browser: isoOrShortString.optional(),
  cowork_onboarding_completed_at: isoOrShortString.optional(),
  cowork_remote_control_enabled: z.boolean().optional(),
  dictation_language_code: isoOrShortString.optional(),
  voice_language_code: isoOrShortString.optional(),
  voice_preference: isoOrShortString.optional(),
  voice_speed: z.number().min(0.25).max(4).nullable().optional(),
  paprika_mode: isoOrShortString.optional(),
  grove_enabled: z.boolean().optional(),
  dramatic_shrimp_enabled: z.boolean().optional(),
  dramatic_shrimp_disabled_at: isoOrShortString.optional(),
  iron_swift_inline_opt_out: z.boolean().optional(),
  iron_swift_inline_opt_out_at: isoOrShortString.optional(),
  has_finished_claudeai_onboarding: z.boolean().optional(),
  has_started_claudeai_onboarding: z.boolean().optional(),
  browser_extension_settings: boundedRecord.nullable().optional(),
  artifact_pins_by_org: boundedRecord.optional(),
  enabled_bananagrams: z.boolean().optional(),
  enabled_cli_ops: z.boolean().optional(),
  enabled_foccacia: z.boolean().optional(),
  enabled_sourdough: z.boolean().optional(),
  enabled_saffron: z.boolean().optional(),
  wiggle_egress_spotlight_viewed_at: isoOrShortString.optional(),
});

export type OfficialUiAccountPrefsPatch = z.infer<typeof officialUiAccountPrefsPatchSchema>;

export const officialUiAccountPrefKeys = new Set<string>(
  Object.keys(officialUiAccountPrefsPatchSchema.shape),
);

export type StoredOfficialUiAccountPrefs = Omit<
  OfficialUiAccountPrefsPatch,
  "dismissed_claudeai_banners_delta"
>;

export function parseOfficialUiAccountPrefs(
  body: unknown,
): OfficialUiAccountPrefsPatch | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body)) return undefined;
  const keys = Object.keys(body);
  if (keys.length === 0) return undefined;
  if (!keys.some((key) => officialUiAccountPrefKeys.has(key))) return undefined;
  const parsed = officialUiAccountPrefsPatchSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error("Invalid account settings.");
  }
  return parsed.data;
}

export function isOfficialAccountSettingsPath(path: string): boolean {
  if (path === "/api/account/settings") return true;
  if (!path.startsWith("/api/account/settings?")) return false;
  try {
    const url = new URL(path, "http://localhost");
    if (url.pathname !== "/api/account/settings" || url.hash) return false;
    for (const [key, value] of url.searchParams.entries()) {
      if (key === "via" && value === "bg") continue;
      if (key === "opt_in_only_if_unset" && value === "grove_enabled") continue;
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function parseOfficialUiAccountPrefsRequest(
  request: OfficialUiReadRequest,
): OfficialUiAccountPrefsPatch | undefined {
  if (
    request.method !== "PATCH" ||
    !isOfficialAccountSettingsPath(request.path) ||
    !(request.body instanceof Uint8Array) ||
    !/^application\/json(?:\s*;.*)?$/i.test(request.contentType ?? "")
  ) {
    return undefined;
  }
  return parseOfficialUiAccountPrefs(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(request.body)),
  );
}

export function mergeDismissedBanners(
  existing: readonly OfficialBannerDismissal[] | undefined,
  incomingList: readonly OfficialBannerDismissal[] | undefined,
  delta: OfficialBannerDelta | undefined,
): OfficialBannerDismissal[] {
  const map = new Map<string, OfficialBannerDismissal>();
  if (delta) {
    for (const entry of existing ?? []) {
      map.set(entry.banner_id, entry);
    }
    for (const entry of incomingList ?? []) {
      map.set(entry.banner_id, entry);
    }
    for (const bannerId of delta.remove ?? []) {
      map.delete(bannerId);
    }
    for (const entry of delta.add ?? []) {
      map.set(entry.banner_id, entry);
    }
  } else if (incomingList) {
    for (const entry of incomingList) {
      map.set(entry.banner_id, entry);
    }
  } else {
    for (const entry of existing ?? []) {
      map.set(entry.banner_id, entry);
    }
  }
  const merged = [...map.values()];
  return merged.length > 500 ? merged.slice(merged.length - 500) : merged;
}

export function applyOfficialUiAccountPrefsPatch(
  existing: StoredOfficialUiAccountPrefs,
  patch: OfficialUiAccountPrefsPatch,
): {
  next: StoredOfficialUiAccountPrefs;
  wire: Record<string, unknown>;
} {
  const next: StoredOfficialUiAccountPrefs = { ...existing };
  const wire: Record<string, unknown> = {};

  if (
    patch.dismissed_claudeai_banners !== undefined ||
    patch.dismissed_claudeai_banners_delta !== undefined
  ) {
    const merged = mergeDismissedBanners(
      existing.dismissed_claudeai_banners,
      patch.dismissed_claudeai_banners,
      patch.dismissed_claudeai_banners_delta,
    );
    next.dismissed_claudeai_banners = merged;
    // Never echo dismissed_claudeai_banners_delta: the client's HA() validator
    // rejects responses that include the delta field.
    wire.dismissed_claudeai_banners = merged;
  }

  if (patch.features_viewed !== undefined) {
    const mergedViewed: Record<string, string> = {
      ...(existing.features_viewed ?? {}),
      ...patch.features_viewed,
    };
    const entries = Object.entries(mergedViewed);
    const bounded =
      entries.length > 200
        ? Object.fromEntries(entries.slice(entries.length - 200))
        : mergedViewed;
    next.features_viewed = bounded;
    wire.features_viewed = bounded;
  }

  for (const [key, value] of Object.entries(patch)) {
    if (
      key === "dismissed_claudeai_banners" ||
      key === "dismissed_claudeai_banners_delta" ||
      key === "features_viewed" ||
      value === undefined
    ) {
      continue;
    }
    (next as Record<string, unknown>)[key] = value;
    wire[key] = value;
  }

  return { next, wire };
}

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { BrowserWindow } from "electron";
import {
  designSourceCount,
  designSourceLimit,
  designSourcesTotal,
  type DesignSource,
} from "../../../shared/collections-api";
import {
  DesignSystemStore,
  designSources,
} from "../../artifacts/design-systems";
import type { NativeHost } from "./host";
import { sessionAccountScope } from "./session-account-scope";

const nodeRequire = createRequire(import.meta.url);
function loadElectron(): typeof import("electron") {
  return nodeRequire("electron") as typeof import("electron");
}

/** Exact 18.35363.2 EIPC types for `claude.settings` -> `DesignSystems`. */
export type DesignSystemsAvailability = "off" | "not_ready" | "ready";
export type DesignSystemSource = "person" | "organization";
export type DesignSystemLeftOutReason =
  | "name_or_place"
  | "over_file_bound"
  | "kind"
  | "not_utf8"
  | "not_as_listed";
export type DesignSystemAddReason =
  | "no_folder_allowed"
  | "file_check_in_force"
  | "folder_refused"
  | "no_longer_listed";
export type DesignSystemAddOutcome =
  | "added"
  | "cancelled"
  | "not_confirmed"
  | "busy"
  | "stalled"
  | "unavailable"
  | "refused"
  | "too_many_entries"
  | "too_many_files"
  | "too_large"
  | "none_kept"
  | "no_files"
  | "unreadable"
  | "unknown"
  | "failed";

export interface DesignSystemItem {
  id: string;
  title: string;
  updatedAt: number;
  isDefault: boolean;
  source?: DesignSystemSource;
  isOrgDefault?: boolean;
  isOrgDefaultOff?: boolean;
}

export interface DesignSystemsSnapshot {
  availability: DesignSystemsAvailability;
  items: DesignSystemItem[];
}

export interface DesignSystemLeftOut {
  nameOrPlace: number;
  overFileBound: number;
  kind: number;
  notUtf8: number;
  notAsListed: number;
  named: { name: string; reason: DesignSystemLeftOutReason }[];
}

export interface DesignSystemAddResult {
  ending: DesignSystemAddOutcome;
  reason?: DesignSystemAddReason;
  id?: string;
  leftOut?: DesignSystemLeftOut;
}

export interface DesignSystemsNativeOptions {
  /** Override root directory storing design-systems.json & preferences (defaults to ctx.stateDirectory()). */
  stateDirectory?: () => string | undefined;
  /** Injectable folder picker for native dialog / deterministic testing. */
  pickFolder?: (window?: BrowserWindow) => Promise<string | undefined>;
  /** Optional callback when the default design system ID changes. */
  onDefaultChange?: (id: string | null) => void | Promise<void>;
  /** Clock provider for deterministic testing. */
  now?: () => number;
}

interface DesignSystemsPreferences {
  defaultId: string | null;
  orgDefaultOff: boolean;
  picks: Record<string, string[]>;
}

const PREFS_FILENAME = "design-systems-prefs.json";
const MAX_FOLDER_ENTRIES = 2_000;
const MAX_KEPT_FILES = designSourceCount;
const MAX_NAMED_LEFT_OUT = 50;
const MAX_SESSION_PICKS = 128;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  ".cache",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  "target",
]);

const IGNORED_FILES = new Set([
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  "composer.lock",
  "cargo.lock",
  "gemfile.lock",
  "poetry.lock",
  ".ds_store",
]);

const SUPPORTED_EXTENSIONS = new Set([
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".styl",
  ".tokens",
  ".json",
  ".md",
  ".mdx",
  ".txt",
  ".html",
  ".htm",
  ".svg",
  ".tsx",
  ".jsx",
  ".ts",
  ".js",
  ".mjs",
  ".cjs",
  ".vue",
  ".svelte",
]);

function isUuid36(value: unknown): value is string {
  return typeof value === "string" && value.length === 36 && UUID_RE.test(value);
}

function isValidSessionId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 128;
}

function designFileRank(relPath: string): number | undefined {
  const normalized = relPath.replace(/\\/g, "/");
  const lower = normalized.toLowerCase();
  const base = path.posix.basename(lower);
  if (IGNORED_FILES.has(base)) return undefined;
  const ext = path.posix.extname(base);
  if (!SUPPORTED_EXTENSIONS.has(ext)) return undefined;
  if (/(?:^|\/)(?:tokens?|theme|palette|colors?|typography|design[-_]?system)[^/]*\.(?:css|scss|less|json|md)$/i.test(lower))
    return 0;
  if (/^tailwind\.config\./i.test(base) || ext === ".css" || ext === ".scss" || ext === ".sass" || ext === ".less")
    return 1;
  if (ext === ".md" || ext === ".mdx" || ext === ".json" || ext === ".svg")
    return 2;
  return 3;
}

function decodeStrictUtf8(buffer: Buffer): string | undefined {
  if (buffer.includes(0)) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return undefined;
  }
}

function readPreferences(root: string): DesignSystemsPreferences {
  const file = path.join(root, PREFS_FILENAME);
  if (!fs.existsSync(file)) {
    return { defaultId: null, orgDefaultOff: false, picks: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<DesignSystemsPreferences>;
    return {
      defaultId: isUuid36(parsed.defaultId) ? parsed.defaultId : null,
      orgDefaultOff: parsed.orgDefaultOff === true,
      picks:
        parsed.picks && typeof parsed.picks === "object" && !Array.isArray(parsed.picks)
          ? Object.fromEntries(
              Object.entries(parsed.picks)
                .filter(([k, v]) => isValidSessionId(k) && Array.isArray(v))
                .slice(-MAX_SESSION_PICKS)
                .map(([k, v]) => [k, v.filter(isUuid36)]),
            )
          : {},
    };
  } catch {
    return { defaultId: null, orgDefaultOff: false, picks: {} };
  }
}

function writePreferences(root: string, prefs: DesignSystemsPreferences) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = path.join(root, PREFS_FILENAME);
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(prefs, null, 2), { mode: 0o600 });
  fs.renameSync(temp, file);
}

function scanDesignSystemFolder(folder: string): {
  outcome: "ok" | "too_many_entries" | "no_files" | "none_kept" | "unreadable";
  sources: DesignSource[];
  leftOut: DesignSystemLeftOut;
} {
  const leftOut: DesignSystemLeftOut = {
    nameOrPlace: 0,
    overFileBound: 0,
    kind: 0,
    notUtf8: 0,
    notAsListed: 0,
    named: [],
  };
  const recordLeftOut = (name: string, reason: DesignSystemLeftOutReason) => {
    if (reason === "name_or_place") leftOut.nameOrPlace++;
    else if (reason === "over_file_bound") leftOut.overFileBound++;
    else if (reason === "kind") leftOut.kind++;
    else if (reason === "not_utf8") leftOut.notUtf8++;
    else leftOut.notAsListed++;
    if (leftOut.named.length < MAX_NAMED_LEFT_OUT && name.length >= 1) {
      leftOut.named.push({ name: name.slice(0, 256), reason });
    }
  };

  let rootReal: string;
  try {
    rootReal = fs.realpathSync(folder);
    if (!fs.statSync(rootReal).isDirectory()) {
      return { outcome: "unreadable", sources: [], leftOut };
    }
  } catch {
    return { outcome: "unreadable", sources: [], leftOut };
  }
  const rootPrefix = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;

  let visitedEntries = 0;
  let sawAnyFile = false;
  const candidates: { relPath: string; fullPath: string; rank: number }[] = [];

  const walk = (dir: string, relDir: string): boolean => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return true;
    }
    for (const entry of entries) {
      visitedEntries++;
      if (visitedEntries > MAX_FOLDER_ENTRIES) return false;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      let lstat: fs.Stats;
      try {
        lstat = fs.lstatSync(full);
      } catch {
        recordLeftOut(rel, "not_as_listed");
        continue;
      }
      if (lstat.isSymbolicLink()) {
        recordLeftOut(rel, "name_or_place");
        continue;
      }
      if (lstat.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name.toLowerCase()) || entry.name.startsWith(".")) {
          recordLeftOut(rel, "name_or_place");
          continue;
        }
        if (!walk(full, rel)) return false;
        continue;
      }
      if (!lstat.isFile()) {
        recordLeftOut(rel, "kind");
        continue;
      }
      sawAnyFile = true;
      let resolved: string;
      try {
        resolved = fs.realpathSync(full);
      } catch {
        recordLeftOut(rel, "not_as_listed");
        continue;
      }
      if (!resolved.startsWith(rootPrefix)) {
        recordLeftOut(rel, "name_or_place");
        continue;
      }
      const rank = designFileRank(rel);
      if (rank === undefined) {
        recordLeftOut(rel, "kind");
        continue;
      }
      if (lstat.size === 0) {
        recordLeftOut(rel, "kind");
        continue;
      }
      if (lstat.size > designSourceLimit * 4) {
        recordLeftOut(rel, "over_file_bound");
        continue;
      }
      candidates.push({ relPath: rel, fullPath: resolved, rank });
    }
    return true;
  };

  if (!walk(rootReal, "")) {
    return { outcome: "too_many_entries", sources: [], leftOut };
  }
  if (!sawAnyFile) {
    return { outcome: "no_files", sources: [], leftOut };
  }

  candidates.sort((a, b) => a.rank - b.rank || a.relPath.localeCompare(b.relPath));

  const kept: DesignSource[] = [];
  let totalChars = 0;
  for (const candidate of candidates) {
    if (kept.length >= MAX_KEPT_FILES) {
      recordLeftOut(candidate.relPath, "over_file_bound");
      continue;
    }
    let buf: Buffer;
    try {
      buf = fs.readFileSync(candidate.fullPath);
    } catch {
      recordLeftOut(candidate.relPath, "not_as_listed");
      continue;
    }
    const text = decodeStrictUtf8(buf);
    if (text === undefined) {
      recordLeftOut(candidate.relPath, "not_utf8");
      continue;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      recordLeftOut(candidate.relPath, "kind");
      continue;
    }
    const clipped = text.slice(0, designSourceLimit);
    if (totalChars + clipped.length > designSourcesTotal) {
      recordLeftOut(candidate.relPath, "over_file_bound");
      continue;
    }
    totalChars += clipped.length;
    kept.push({ name: candidate.relPath.slice(0, 200), text: clipped });
  }

  if (kept.length === 0) {
    return { outcome: "none_kept", sources: [], leftOut };
  }
  return { outcome: "ok", sources: designSources(kept), leftOut };
}

function hasAnyLeftOut(leftOut: DesignSystemLeftOut): boolean {
  return (
    leftOut.nameOrPlace > 0 ||
    leftOut.overFileBound > 0 ||
    leftOut.kind > 0 ||
    leftOut.notUtf8 > 0 ||
    leftOut.notAsListed > 0
  );
}

function uniqueFolderName(baseName: string, existingNames: Set<string>): string {
  const cleaned = baseName.trim().replace(/\s+/g, " ").slice(0, 72) || "Design system";
  if (!existingNames.has(cleaned.toLowerCase())) return cleaned;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${cleaned.slice(0, 70)} (${i})`;
    if (!existingNames.has(candidate.toLowerCase())) return candidate;
  }
  return `${cleaned.slice(0, 60)} ${randomUUID().slice(0, 8)}`;
}

/**
 * Registers the official 18.35363.2 `DesignSystems` EIPC domain (`claude.settings`)
 * backed by Claudex's local `DesignSystemStore`.
 */
export function registerDesignSystemsNative(
  host: NativeHost,
  options: DesignSystemsNativeOptions = {},
): () => void {
  let cachedRoot: string | undefined;
  let store: DesignSystemStore | undefined;
  let prefs: DesignSystemsPreferences | undefined;
  let addInFlight = false;

  const clearCache = () => {
    cachedRoot = undefined;
    store = undefined;
    prefs = undefined;
    addInFlight = false;
  };
  const scope = sessionAccountScope(host.ctx, clearCache);

  const resolveRoot = () =>
    options.stateDirectory?.() ?? host.ctx.stateDirectory?.();

  const ensureReady = (): {
    root: string;
    store: DesignSystemStore;
    prefs: DesignSystemsPreferences;
  } | null => {
    scope.sync();
    if (!host.ctx.account()?.id || host.ctx.isCurrent?.() === false) return null;
    const root = resolveRoot();
    if (!root) return null;
    if (cachedRoot !== root || !store || !prefs) {
      cachedRoot = root;
      store = new DesignSystemStore(root, options.now);
      prefs = readPreferences(root);
      const settingsDefault = host.ctx.settings?.()?.designSystem;
      if (!prefs.defaultId && isUuid36(settingsDefault)) {
        prefs.defaultId = settingsDefault;
      }
    }
    return { root, store, prefs };
  };

  const emitChanged = () => {
    host.emit("DesignSystems", "changed");
  };

  const pickFolder =
    options.pickFolder ??
    (async (window?: BrowserWindow) => {
      const { dialog } = loadElectron();
      const result = window && !window.isDestroyed()
        ? await dialog.showOpenDialog(window, {
            title: "Choose a design system folder",
            properties: ["openDirectory"],
          })
        : await dialog.showOpenDialog({
            title: "Choose a design system folder",
            properties: ["openDirectory"],
          });
      if (result.canceled || !result.filePaths.length) return undefined;
      return result.filePaths[0];
    });

  host.on("DesignSystems.get", (): DesignSystemsSnapshot =>
    scope.run(() => {
      const ready = ensureReady();
      if (!ready) return { availability: "not_ready", items: [] };
      try {
        const list = ready.store.list();
        const items: DesignSystemItem[] = list
          .filter((item) => isUuid36(item.id))
          .map((item) => ({
            id: item.id,
            title: item.name.slice(0, 560),
            updatedAt: item.updatedAt,
            isDefault: ready.prefs.defaultId === item.id,
            source: "person" as const,
            isOrgDefault: false,
            isOrgDefaultOff: ready.prefs.orgDefaultOff,
          }));
        return { availability: "ready", items };
      } catch {
        return { availability: "not_ready", items: [] };
      }
    }),
  );

  host.on("DesignSystems.remove", (rawId: unknown): boolean =>
    scope.run(() => {
      if (!isUuid36(rawId)) return false;
      const ready = ensureReady();
      if (!ready || host.ctx.readOnly) return false;
      const existing = ready.store.get(rawId);
      if (!existing) return false;
      ready.store.delete(rawId);
      let prefsChanged = false;
      if (ready.prefs.defaultId === rawId) {
        ready.prefs.defaultId = null;
        prefsChanged = true;
        void options.onDefaultChange?.(null);
      }
      for (const [sessionId, ids] of Object.entries(ready.prefs.picks)) {
        const filtered = ids.filter((id) => id !== rawId);
        if (filtered.length !== ids.length) {
          ready.prefs.picks[sessionId] = filtered;
          prefsChanged = true;
        }
      }
      if (prefsChanged) writePreferences(ready.root, ready.prefs);
      emitChanged();
      return true;
    }),
  );

  host.on("DesignSystems.setDefault", async (rawId: unknown): Promise<boolean> =>
    scope.run(async () => {
      if (rawId !== null && !isUuid36(rawId)) return false;
      const ready = ensureReady();
      if (!ready || host.ctx.readOnly) return false;
      if (rawId !== null && !ready.store.get(rawId)) return false;
      ready.prefs.defaultId = rawId;
      writePreferences(ready.root, ready.prefs);
      if (options.onDefaultChange) {
        await scope.guard(async () => {
          await options.onDefaultChange!(rawId);
        });
      }
      emitChanged();
      return true;
    }),
  );

  host.on("DesignSystems.setOrgDefaultOff", (rawOff: unknown): boolean =>
    scope.run(() => {
      if (typeof rawOff !== "boolean") return false;
      const ready = ensureReady();
      if (!ready || host.ctx.readOnly) return false;
      ready.prefs.orgDefaultOff = rawOff;
      writePreferences(ready.root, ready.prefs);
      emitChanged();
      return true;
    }),
  );

  host.on("DesignSystems.setPick", (rawSessionId: unknown, rawIds: unknown): boolean =>
    scope.run(() => {
      if (!isValidSessionId(rawSessionId) || !Array.isArray(rawIds)) return false;
      const ready = ensureReady();
      if (!ready || host.ctx.readOnly) return false;
      const validIds: string[] = [];
      const seen = new Set<string>();
      for (const candidate of rawIds) {
        if (!isUuid36(candidate)) return false;
        if (!ready.store.get(candidate)) return false;
        if (!seen.has(candidate)) {
          seen.add(candidate);
          validIds.push(candidate);
        }
      }
      const keys = Object.keys(ready.prefs.picks);
      if (!ready.prefs.picks[rawSessionId] && keys.length >= MAX_SESSION_PICKS) {
        delete ready.prefs.picks[keys[0]];
      }
      ready.prefs.picks[rawSessionId] = validIds;
      writePreferences(ready.root, ready.prefs);
      emitChanged();
      return true;
    }),
  );

  host.on(
    "DesignSystems.addFromFolder",
    async (rawId: unknown): Promise<DesignSystemAddResult> =>
      scope.run(async () => {
        if (rawId !== null && rawId !== undefined && !isUuid36(rawId)) {
          return { ending: "refused", reason: "no_longer_listed" };
        }
        const ready = ensureReady();
        if (!ready || host.ctx.readOnly) {
          return { ending: "unavailable" };
        }
        if (addInFlight) return { ending: "busy" };
        const targetId = rawId ?? null;
        if (targetId && !ready.store.get(targetId)) {
          return { ending: "refused", reason: "no_longer_listed" };
        }

        addInFlight = true;
        try {
          const callerWindow = host.caller ?? host.window;
          const folder = await scope.guard(() => pickFolder(callerWindow));
          if (!folder) return { ending: "cancelled" };

          const scanned = scanDesignSystemFolder(folder);
          if (scanned.outcome !== "ok") {
            return {
              ending: scanned.outcome,
              ...(hasAnyLeftOut(scanned.leftOut)
                ? { leftOut: scanned.leftOut }
                : {}),
            };
          }

          const currentReady = ensureReady();
          if (!currentReady) return { ending: "unavailable" };
          fs.mkdirSync(currentReady.root, { recursive: true, mode: 0o700 });

          let savedId: string;
          if (targetId) {
            const existing = currentReady.store.get(targetId);
            if (!existing) {
              return { ending: "refused", reason: "no_longer_listed" };
            }
            const updated = currentReady.store.save({
              id: existing.id,
              name: existing.name,
              sources: scanned.sources,
            });
            savedId = updated.id;
          } else {
            const existingNames = new Set(
              currentReady.store.list().map((item) => item.name.toLowerCase()),
            );
            const name = uniqueFolderName(path.basename(folder), existingNames);
            const created = currentReady.store.save({
              name,
              blurb: `Imported from ${path.basename(folder)}`,
              sources: scanned.sources,
            });
            savedId = created.id;
          }

          emitChanged();
          return {
            ending: "added",
            id: savedId,
            ...(hasAnyLeftOut(scanned.leftOut)
              ? { leftOut: scanned.leftOut }
              : {}),
          };
        } catch {
          return { ending: "failed" };
        } finally {
          addInFlight = false;
        }
      }),
  );

  return () => {
    clearCache();
  };
}

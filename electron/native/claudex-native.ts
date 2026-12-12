import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { MentionFile } from "../../shared/composer-api";
import { setNativeDiffAccelerator } from "../../shared/diff-model";

export interface ClaudexNativeAddon {
  nativeVersion(): string;
  listFolderNative(
    root: string,
    maxEntries?: number,
    maxDepth?: number,
    respectGitignore?: boolean,
  ): MentionFile[];
  mentionFilesNative(
    root: string,
    query: string,
    maxResults?: number,
    respectGitignore?: boolean,
  ): MentionFile[];
  rankMentionIndicesNative(
    paths: string[],
    query: string,
    maxResults?: number,
  ): number[];
  changedRangesPairNative(
    a: string,
    b: string,
  ): { removed: [number, number][]; inserted: [number, number][] };
  brandedModuleNative(text: string): string;
}

export interface NativeAddonCandidateOptions {
  envPath?: string;
  moduleUrl?: string;
  cwd?: string;
  resourcesPath?: string;
  platform?: NodeJS.Platform;
}

let cachedAddon: ClaudexNativeAddon | null | undefined;

function releaseLibName(platform: NodeJS.Platform): string {
  return platform === "darwin"
    ? "libclaudex_napi.dylib"
    : platform === "win32"
      ? "claudex_napi.dll"
      : "libclaudex_napi.so";
}

function toUnpackedAsarPath(filePath: string): string | null {
  const replaced = filePath.replace(/(^|[\\/])app\.asar([\\/]|$)/, "$1app.asar.unpacked$2");
  return replaced !== filePath ? replaced : null;
}

export function resolveNativeAddonCandidates(
  options: NativeAddonCandidateOptions = {},
): string[] {
  const envPath = options.envPath ?? process.env.CLAUDEX_NATIVE_ADDON;
  const cwd = options.cwd ?? process.cwd();
  const platform = options.platform ?? process.platform;
  const resourcesPath =
    options.resourcesPath ??
    (typeof (process as NodeJS.Process & { resourcesPath?: unknown }).resourcesPath === "string"
      ? (process as NodeJS.Process & { resourcesPath: string }).resourcesPath
      : undefined);

  const candidates: string[] = [];
  const push = (candidate: string | null | undefined) => {
    if (!candidate) return;
    if (!candidates.includes(candidate)) candidates.push(candidate);
  };

  push(envPath);

  const moduleUrl = options.moduleUrl ?? import.meta.url;
  if (moduleUrl && moduleUrl.startsWith("file:")) {
    try {
      const moduleDir = path.dirname(fileURLToPath(moduleUrl));
      const sameDir = path.join(moduleDir, "claudex-native.node");
      // In packaged Electron apps `main.js` runs from `app.asar/dist-electron/main.js`,
      // while native `.node` binaries live in `app.asar.unpacked/dist-electron/`.
      push(toUnpackedAsarPath(sameDir));
      push(sameDir);
      const repoDist = path.resolve(moduleDir, "..", "..", "dist-electron", "claudex-native.node");
      push(toUnpackedAsarPath(repoDist));
      push(repoDist);
    } catch {
      // Ignore malformed non-file URLs.
    }
  }

  if (resourcesPath) {
    push(path.join(resourcesPath, "app.asar.unpacked", "dist-electron", "claudex-native.node"));
  }

  push(path.resolve(cwd, "dist-electron", "claudex-native.node"));
  push(
    path.resolve(
      cwd,
      "native",
      "claudex-native",
      "target",
      "release",
      releaseLibName(platform),
    ),
  );

  if (typeof __dirname === "string") {
    const legacySameDir = path.join(__dirname, "claudex-native.node");
    push(toUnpackedAsarPath(legacySameDir));
    push(legacySameDir);
    push(path.resolve(__dirname, "..", "..", "dist-electron", "claudex-native.node"));
  }

  return candidates;
}

/**
 * Loads the optional Rust N-API accelerator (`claudex-native.node`) when built
 * for the current platform, or returns `null` so JS fallbacks run transparently.
 */
export function loadClaudexNative(): ClaudexNativeAddon | null {
  if (process.env.CLAUDEX_DISABLE_NATIVE === "1") return null;
  if (cachedAddon !== undefined) return cachedAddon;
  const req = createRequire(import.meta.url);
  for (const candidate of resolveNativeAddonCandidates()) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const mod = req(candidate) as Partial<ClaudexNativeAddon>;
      if (
        typeof mod.nativeVersion === "function" &&
        typeof mod.listFolderNative === "function" &&
        typeof mod.mentionFilesNative === "function" &&
        typeof mod.changedRangesPairNative === "function"
      ) {
        cachedAddon = mod as ClaudexNativeAddon;
        return cachedAddon;
      }
    } catch {
      // Incompatible architecture / ABI — fall back cleanly to JS.
    }
  }
  cachedAddon = null;
  return null;
}

/** Registers the Rust diff accelerator into `shared/diff-model` when available. */
export function enableNativeDiffAccelerator(): boolean {
  const addon = loadClaudexNative();
  if (!addon) {
    setNativeDiffAccelerator(null);
    return false;
  }
  setNativeDiffAccelerator({
    changedRangesPair(a, b) {
      const pair = addon.changedRangesPairNative(a, b);
      return [pair.removed, pair.inserted];
    },
  });
  return true;
}

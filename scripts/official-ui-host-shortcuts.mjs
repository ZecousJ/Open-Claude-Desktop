/**
 * Unbinds `ctrl+alt+a` / `cmd+alt+a` from `archive_code_session_chord` in Official UI.
 *
 * `Ctrl+Alt+A` (and `Cmd+Alt+A`) is the default global screenshot chord for WeChat/QQ
 * on Windows/macOS; triggering it inside Code unexpectedly archived the active session.
 * Archiving remains available via `Cmd/Ctrl+Shift+Backspace`, the session menu, and
 * user-configured shortcut overrides in Settings.
 */
import fs from "node:fs";
import path from "node:path";

export const hostShortcutsRevision = "claudex-host-shortcuts-v1";

const ARCHIVE_CHORD_PATTERN =
  /(archive_code_session_chord\s*:\s*\{[^{}]*?shortcut\s*:\s*\{\s*bindings\s*:\s*)\[\s*\{\s*key\s*:\s*"a"\s*,\s*code\s*:\s*"KeyA"\s*,\s*matchBy\s*:\s*"char"\s*,\s*modifiers\s*:\s*\[\s*"cmd"\s*,\s*"alt"\s*\]\s*,\s*platform\s*:\s*"mac"\s*\}\s*,\s*\{\s*key\s*:\s*"a"\s*,\s*code\s*:\s*"KeyA"\s*,\s*matchBy\s*:\s*"char"\s*,\s*modifiers\s*:\s*\[\s*"ctrl"\s*,\s*"alt"\s*\]\s*,\s*platform\s*:\s*"non-mac"\s*\}\s*,?\s*\]/g;

function assertMutableDir(dir) {
  const realDir = fs.realpathSync(dir);
  if (
    realDir.split(path.sep).includes(".restore") ||
    realDir.includes(`${path.sep}work${path.sep}official-18.35363.2`)
  ) {
    throw Error("Official source archives are immutable");
  }
  return realDir;
}

function toIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = assertMutableDir(dirOrIndex);
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".js")).sort();
    const map = new Map();
    for (const file of files) {
      map.set(file, fs.readFileSync(path.join(dir, file), "utf8"));
    }
    return {
      dir,
      files,
      map,
      get: (file) => map.get(file),
      has: (file) => map.has(file),
      set: (file, next) => map.set(file, next),
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    return {
      dir: null,
      files: [...dirOrIndex.keys()].filter((name) => name.endsWith(".js")).sort(),
      map: dirOrIndex,
      get: (file) => dirOrIndex.get(file),
      has: (file) => dirOrIndex.has(file),
      set: (file, next) => dirOrIndex.set(file, next),
      entries: () => dirOrIndex.entries(),
    };
  }
  if (
    dirOrIndex &&
    typeof dirOrIndex === "object" &&
    typeof dirOrIndex.get === "function" &&
    typeof dirOrIndex.set === "function" &&
    typeof dirOrIndex.entries === "function"
  ) {
    return dirOrIndex;
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

export function deriveOfficialUiHostShortcutsModule(file, source) {
  if (typeof source !== "string") return source;
  const matches = [...source.matchAll(ARCHIVE_CHORD_PATTERN)];
  if (matches.length !== 1) {
    throw Error(
      `Expected exactly 1 archive_code_session_chord ctrl+alt+a/cmd+alt+a binding in ${file}, found ${matches.length}.`,
    );
  }
  return source.replace(ARCHIVE_CHORD_PATTERN, "$1[]");
}

export function applyOfficialUiHostShortcuts(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    assertMutableDir(index.dir);
  }
  const candidates = [];
  for (const [file, source] of index.entries()) {
    if (
      typeof source === "string" &&
      source.includes("archive_code_session_chord:") &&
      source.includes('code:"KeyA"')
    ) {
      candidates.push([file, source]);
    } else if (
      typeof source === "string" &&
      /archive_code_session_chord\s*:/.test(source) &&
      /code\s*:\s*"KeyA"/.test(source)
    ) {
      candidates.push([file, source]);
    }
  }
  if (candidates.length !== 1) {
    throw Error(
      `Expected exactly 1 shortcut registry chunk defining archive_code_session_chord, found ${candidates.length}.`,
    );
  }
  const [file, source] = candidates[0];
  const next = deriveOfficialUiHostShortcutsModule(file, source);
  index.set(file, next);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    fs.writeFileSync(path.join(index.dir, file), next);
  }
  return {
    revision: hostShortcutsRevision,
    file,
  };
}

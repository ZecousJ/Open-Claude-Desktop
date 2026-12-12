/**
 * Official Claude Desktop 18.35363.2+ Code service error copy verification.
 *
 * In 18.35363.2 (`c221f58f5-DUGxR7qF.js`), upstream already binds the neutral
 * `overloadedWithoutComposer` (`id:"upWIU2py4i"`), `serverError` (`id:"IO8lP8Q0eK"`),
 * and `turnBusyWithoutComposer` (`id:"4dnLEFgpQ1"`) descriptor map directly to
 * `api_overloaded` (`bodyWithoutComposer`) and `api_server_error` (`body`) and
 * leaves the `{statusUrl}` block unbound. This script is therefore a documented
 * fail-closed native no-op: it resolves the chunk semantically and verifies the
 * neutral binding remains intact without mutating the chunk.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostCodeErrorRevision = "claudex-code-service-error-v2-native";
export const hostCodeErrorTarget = "c221f58f5-DUGxR7qF.js";
export const hostCodeErrorInputHashes = {
  [hostCodeErrorTarget]: "",
};
export const hostCodeErrorOriginalHashes = {
  [hostCodeErrorTarget]: "",
};
export const hostCodeErrorRules = [];

const sha = (source) => createHash("sha256").update(source).digest("hex");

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

function isCodeErrorChunk(source) {
  return (
    source.includes('id:"upWIU2py4i"') &&
    source.includes('id:"IO8lP8Q0eK"') &&
    source.includes("api_overloaded") &&
    source.includes("api_server_error")
  );
}

function assertNativeNeutralCodeError(file, source) {
  const neutralBinding = source.match(
    /(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*[A-Za-z_$][\w$]*\(\{overloadedWithoutComposer:\{[^}]*id:"upWIU2py4i"[^}]*\},serverError:\{[^}]*id:"IO8lP8Q0eK"/,
  );
  if (!neutralBinding) {
    throw Error(`Code server error neutral descriptor binding regressed in ${file}`);
  }
  const sym = neutralBinding[1];
  if (
    !source.includes(`bodyWithoutComposer:${sym}.overloadedWithoutComposer`) ||
    !source.includes(`body:${sym}.serverError`)
  ) {
    throw Error(`Code server error native neutral copy wiring regressed in ${file}`);
  }
}

export function deriveOfficialUiHostCodeErrorModule(file, source) {
  if (typeof source !== "string") return source;
  if (isCodeErrorChunk(source)) {
    assertNativeNeutralCodeError(file, source);
    return source;
  }
  if (file === hostCodeErrorTarget) {
    throw Error(`Code server error target fingerprint mismatch in ${file}`);
  }
  return source;
}

export function applyOfficialUiHostCodeError(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    assertMutableDir(index.dir);
  }
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (isCodeErrorChunk(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(`Semantic code error chunk resolution failed: expected 1 match, got ${hits.length}`);
  }
  const { file, source } = hits[0];
  if (typeof index.dir === "string" && index.dir.length > 0) {
    const target = path.join(fs.realpathSync(index.dir), file);
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw Error("Code server error verification requires a regular assembled file");
    }
  }
  const output = deriveOfficialUiHostCodeErrorModule(file, source);
  const digest = sha(output);
  return {
    revision: hostCodeErrorRevision,
    native: true,
    modules: [
      {
        file,
        originalSha256: digest,
        inputSha256: digest,
        outputSha256: digest,
        rules: [],
      },
    ],
  };
}

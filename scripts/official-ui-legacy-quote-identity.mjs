import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const legacyQuoteIdentityRevision =
  "original-legacy-quote-identity-v2-official-18";
export const legacyQuoteIdentityTarget = "cc1aae219-BPqHRzUn.js";
export const legacyQuoteIdentityInputSha256 =
  "ff84530aa982b34c2f2e09e7254fd4bb4384bb407aea949dfe59f56a97ad9cf4";

const targetSpec = {
  label: "legacy-quote-identity",
  includes: [
    "quote_message_uuid",
    "target_message_id:",
    "extracted_content",
  ],
};

const anchorRegex =
  /(function\s+[A-Za-z0-9_$]+\(e\)\{let\s+t=[A-Za-z0-9_$]+\(e\),n=[A-Za-z0-9_$]+\(e\.quote_message_uuid\?\?""\);return\{excerpt:\{text:e\.extracted_content,\.\.\.)([A-Za-z0-9_$]+)\(n\)(\?\{target_message_id:n\}:\{\}\},\.\.\.t===void 0\?\{\}:\{comment:t\}\}\})/;

const sha = (value) => createHash("sha256").update(value).digest("hex");

function matchesSpec(source) {
  return targetSpec.includes.every((needle) => source.includes(needle));
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Legacy quote derivation requires unlinked assembly output");
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const map = new Map();
    for (const file of files) {
      const full = path.join(dir, file);
      if (fs.lstatSync(full).isSymbolicLink()) continue;
      map.set(file, fs.readFileSync(full, "utf8"));
    }
    return {
      dir,
      fromDisk: true,
      files,
      map,
      get: (f) => map.get(f),
      has: (f) => map.has(f),
      set: (f, src) => {
        if (!map.has(f)) files.push(f);
        map.set(f, src);
      },
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    const files = [...dirOrIndex.keys()].filter((f) => f.endsWith(".js")).sort();
    return {
      dir: null,
      fromDisk: false,
      files,
      map: dirOrIndex,
      get: (f) => dirOrIndex.get(f),
      has: (f) => dirOrIndex.has(f),
      set: (f, src) => {
        if (!dirOrIndex.has(f)) files.push(f);
        dirOrIndex.set(f, src);
      },
      entries: () => dirOrIndex.entries(),
    };
  }
  if (
    dirOrIndex &&
    typeof dirOrIndex.entries === "function" &&
    typeof dirOrIndex.set === "function"
  ) {
    return { ...dirOrIndex, fromDisk: false };
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

export function deriveOfficialLegacyQuoteIdentityModule(file, source) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  if (!matchesSpec(source) && base !== legacyQuoteIdentityTarget) return source;
  const matches = [...source.matchAll(new RegExp(anchorRegex.source, "g"))];
  if (matches.length !== 1) {
    throw Error("Pinned legacy quote identity anchor mismatch");
  }
  const m = matches[0];
  const fn = m[2];
  const widened = `(${fn}(n)||/^msg_[A-Za-z0-9_]{1,252}$/.test(n)||(n.length<=256&&/^[A-Za-z0-9_.:-]{1,245}:(?:user|assistant)$/.test(n)))`;
  return (
    source.slice(0, m.index) +
    m[1] +
    widened +
    m[3] +
    source.slice(m.index + m[0].length)
  );
}

function manifestFor(file, inputSha256, outputSha256) {
  return {
    revision: legacyQuoteIdentityRevision,
    modules: [{ file, inputSha256, outputSha256 }],
  };
}

export function applyOfficialLegacyQuoteIdentity(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "${targetSpec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  const { file, source } = hits[0];
  if (index.fromDisk) {
    const full = path.join(index.dir, file);
    if (fs.realpathSync(full) !== full || !fs.lstatSync(full).isFile()) {
      throw Error("Linked legacy quote identity input");
    }
  }
  const output = deriveOfficialLegacyQuoteIdentityModule(file, source);
  index.set(file, output);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), output);
  }
  return manifestFor(file, sha(source), sha(output));
}

export function verifyOfficialLegacyQuoteIdentityManifest(manifest, files) {
  if (
    !manifest ||
    manifest.revision !== legacyQuoteIdentityRevision ||
    !Array.isArray(manifest.modules) ||
    manifest.modules.length !== 1
  ) {
    throw Error("Legacy quote identity manifest mismatch");
  }
  const mod = manifest.modules[0];
  const rows = files.filter((row) => row.path === "assets/v1/" + mod.file);
  if (rows.length !== 1 || rows[0].sha256 !== mod.outputSha256) {
    throw Error("Legacy quote identity manifest mismatch");
  }
}

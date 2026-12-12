/** Keep the original Chat/Sessions search independent of excluded scheduled tasks. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const chatSearchReadinessRevision = "original-chat-search-readiness-v2-official-18";
export const chatSearchReadinessTarget = "c2771e1f6-D_fiUOnV.js";
export const chatSearchReadinessInput =
  "fcf4d2686c119cd4affb7d21998f351335c96a7e5d092db756444c4cd177b937";
export const chatSearchReadinessOutput = "";
export const chatSearchReadinessRule = {
  before:
    "let fr=Ke&&qe&&en&&rn&&pt&&Kt&&zt&&fn&&St&&At&&mn&&Qt,pr=fr&&He&&Wn&&ft&&ur&&!nr&&!We&&Pn?.listingsPending!==!0,",
  after:
    'let fr=Ke&&qe&&en&&rn&&pt&&Kt&&zt&&fn&&St&&At&&(z?.type==="chat"||mn)&&Qt,pr=fr&&He&&Wn&&ft&&ur&&!nr&&!We&&Pn?.listingsPending!==!0,',
};

const targetSpec = {
  label: "chat-search-readiness",
  includes: [
    "listingsPending!==!0",
    "{filteredTasks:Q,isListSettled:mn",
    "fr=Ke&&qe&&en&&rn&&pt&&Kt&&zt&&fn&&St&&At&&",
  ],
};

const sha = (value) => createHash("sha256").update(value).digest("hex");

function matchesSpec(source) {
  return targetSpec.includes.every((needle) => source.includes(needle));
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Chat search readiness requires an explicit unlinked assembly output");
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

export function deriveOfficialChatSearchReadinessModule(file, source) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  if (!matchesSpec(source) && base !== chatSearchReadinessTarget) return source;
  const at = source.indexOf(chatSearchReadinessRule.before);
  if (at < 0 || source.indexOf(chatSearchReadinessRule.before, at + 1) >= 0) {
    throw Error("Chat search readiness anchor mismatch");
  }
  return (
    source.slice(0, at) +
    chatSearchReadinessRule.after +
    source.slice(at + chatSearchReadinessRule.before.length)
  );
}

const manifestFor = (file, inputSha256, outputSha256) => ({
  revision: chatSearchReadinessRevision,
  modules: [
    {
      file,
      inputSha256,
      outputSha256,
    },
  ],
});

export function applyOfficialChatSearchReadiness(dirOrIndex) {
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
      throw Error("Chat search readiness requires an unlinked module file");
    }
  }
  const value = deriveOfficialChatSearchReadinessModule(file, source);
  index.set(file, value);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), value);
  }
  return manifestFor(file, sha(source), sha(value));
}

export function verifyOfficialChatSearchReadinessManifest(
  manifest,
  files,
  outputSha256,
) {
  if (
    !manifest ||
    manifest.revision !== chatSearchReadinessRevision ||
    !Array.isArray(manifest.modules) ||
    manifest.modules.length !== 1
  ) {
    throw Error("Chat search readiness manifest mismatch");
  }
  const mod = manifest.modules[0];
  const expected = outputSha256 ?? mod.outputSha256;
  if (!/^[a-f0-9]{64}$/.test(expected ?? "") || mod.outputSha256 !== expected) {
    throw Error("Chat search readiness manifest mismatch");
  }
  const rows = files.filter((row) => row.path === "assets/v1/" + mod.file);
  if (rows.length !== 1 || rows[0].sha256 !== expected) {
    throw Error("Chat search readiness output mismatch");
  }
}

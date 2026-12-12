import fs from "node:fs";
import path from "node:path";

export const hostResearchSourcesRevision = "claudex-research-sources-v2";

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

function writeChunkIfBacked(index, file, content) {
  index.set(file, content);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    const dir = assertMutableDir(index.dir);
    const target = path.join(dir, file);
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      throw Error(`Research sources output requires an unlinked regular file: ${file}`);
    }
    fs.writeFileSync(target, content);
  }
}

function isResearchSourcesChunk(source) {
  return (
    source.includes('id:"DU/dbPu5mV"') &&
    source.includes('id:"2b/CKxnAiJ"') &&
    source.includes("n.agents.slice(1)")
  );
}

const researchExpandableAnchor =
  'shown:C>=2||n.agents.length>1,expandable:S.length>0},{title:v==="completed"&&w?w:g.formatMessage(';
const researchExpandableReplacement =
  'shown:C>=2||n.agents.length>1,expandable:S.length>0||(b>0&&_e(n.agents,g,m).length>0)},{title:v==="completed"&&w?w:g.formatMessage(';

export function deriveOfficialUiHostResearchSourcesModule(file, source) {
  if (typeof source !== "string" || !isResearchSourcesChunk(source)) return source;
  if (source.split(researchExpandableAnchor).length !== 2) {
    throw Error(`Pinned Research sources panel anchor mismatch in ${file}.`);
  }
  // The Runner returns one root task. The original source list already reads
  // that task, but the progress step normally expands only for child agents.
  return source.replace(researchExpandableAnchor, () => researchExpandableReplacement);
}

export function applyOfficialUiHostResearchSources(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (isResearchSourcesChunk(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(`Semantic research sources chunk resolution failed: expected 1 match, got ${hits.length}`);
  }
  const { file, source } = hits[0];
  const output = deriveOfficialUiHostResearchSourcesModule(file, source);
  writeChunkIfBacked(index, file, output);
  return { revision: hostResearchSourcesRevision, files: [file] };
}

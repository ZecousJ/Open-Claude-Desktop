/** Host-only feedback for original project consumers; no request, retry or rollback changes. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostProjectMoveRevision = "claudex-project-move-feedback-v2";

const removeTarget = "shared-18-Bt3NXvw5.js";
const moveTarget = "shared-36-Ca-J0nGa.js";

export const hostProjectMoveInputHashes = {
  [removeTarget]: "",
  [moveTarget]: "",
};
export const hostProjectMoveOriginalHashes = {
  [removeTarget]: "",
  [moveTarget]: "",
};

export const hostProjectMoveRules = [
  {
    file: removeTarget,
    role: "remove",
    name: "remove-partial-failure-feedback",
    before:
      'return c.moved.length>0?t&&a(s.formatMessage({defaultMessage:"Removed from project",id:"k72YqZL6HA"})):c.failed.length>0&&n&&o(',
    after:
      'return c.moved.length>0&&t&&a(s.formatMessage({defaultMessage:"Removed from project",id:"k72YqZL6HA"})),c.failed.length>0&&n&&o(',
  },
  {
    file: moveTarget,
    role: "move",
    name: "move-resolved-failure",
    before:
      'c.totalFailed>0&&m&&(l?r(i.formatMessage(a.moveFailedCount,{count:c.totalFailed}),{messageForLogging:"{count, plural, one {Failed to move # chat. You can try again.} other {Failed to move # chats. You can try again.}}"}):r(i.formatMessage(a.moveTargetGone),{messageForLogging:"This chat does not exist or was deleted"}))',
    after:
      'c.totalFailed>0&&m&&r(i.formatMessage(a.moveFailedCount,{count:c.totalFailed}),{messageForLogging:"Failed to move chats. You can try again."})',
  },
];

const sha = (value) => createHash("sha256").update(value).digest("hex");

function assertMutableDir(dir) {
  const supplied = path.resolve(dir);
  const realDir = fs.realpathSync(supplied);
  if (
    realDir.split(path.sep).includes(".restore") ||
    realDir.includes(`${path.sep}work${path.sep}official-18.35363.2`)
  ) {
    throw Error("Project move output must be unlinked; official sources are immutable");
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
    const location = path.join(dir, file);
    const stat = fs.lstatSync(location);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      throw Error("Project move output must be an unlinked regular file");
    }
    fs.writeFileSync(location, content);
  }
}

function isRemoveChunk(source) {
  return (
    source.includes("remove_from_project_refused") &&
    source.includes('id:"k72YqZL6HA"') &&
    source.includes('id:"KfioWboehU"')
  );
}

function isMoveChunk(source) {
  return (
    source.includes("moveFailedCount") &&
    source.includes("moveTargetGone") &&
    source.includes("This chat does not exist or was deleted")
  );
}

function detectRoles(source) {
  const roles = [];
  if (isRemoveChunk(source)) roles.push("remove");
  if (isMoveChunk(source)) roles.push("move");
  return roles;
}

export function deriveOfficialUiHostProjectMoveModule(file, source) {
  if (typeof source !== "string") return source;
  const roles = detectRoles(source);
  if (roles.length === 0) return source;
  let output = source;
  for (const rule of hostProjectMoveRules) {
    if (!roles.includes(rule.role)) continue;
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error(`Pinned project move anchor mismatch: ${rule.name} (${file})`);
    }
    output = output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
  }
  return output;
}

function findUnique(index, predicate, label) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (predicate(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(`Semantic project move chunk resolution failed (${label}): expected 1 match, got ${hits.length}`);
  }
  return hits[0];
}

export function applyOfficialUiHostProjectMove(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const targets = [
    { role: "remove", ...findUnique(index, isRemoveChunk, "remove-from-project") },
    { role: "move", ...findUnique(index, isMoveChunk, "move-to-project") },
  ];
  const rows = targets.map(({ role, file, source }) => ({
    role,
    file,
    input: source,
    output: deriveOfficialUiHostProjectMoveModule(file, source),
  }));
  // Validate every chunk before writing any output.
  for (const row of rows) {
    writeChunkIfBacked(index, row.file, row.output);
  }
  return {
    revision: hostProjectMoveRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256: sha(row.input),
      inputSha256: sha(row.input),
      outputSha256: sha(row.output),
      rules: hostProjectMoveRules.filter((r) => r.role === row.role).map((r) => r.name),
    })),
  };
}

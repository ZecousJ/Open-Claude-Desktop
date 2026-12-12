import fs from "node:fs";
import path from "node:path";

export const hostRoutineFireTarget = "c29d48294-BW46hLg4.js";
export const hostRoutineFireRevision = "claudex-routine-fire-v5";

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
      throw Error(`Routine fire output requires an unlinked regular file: ${file}`);
    }
    fs.writeFileSync(target, content);
  }
}

function replaceUnique(source, before, after, label) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + 1) >= 0) {
    throw Error(`Pinned routine fire anchor mismatch: ${label}`);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function isRoutineRunChunk(source) {
  return (
    source.includes("archiveSession:n,teardownSessionPanes:r,cancelRun:i") &&
    source.includes('Pl({kind:"code",id:e},"archive")')
  );
}

function isRoutineListChunk(source) {
  return (
    source.includes('entryPoint:"code_routines_page"') &&
    source.includes('codeRoutineSource:"code_routines_page"')
  );
}

function isRoutineTokenChunk(source) {
  return (
    source.includes("/v1/claude_code/routines/") &&
    source.includes("routine api token update failed")
  );
}

export function deriveOfficialUiHostRoutineFireModule(file, source) {
  if (typeof source !== "string") return source;
  if (isRoutineRunChunk(source)) {
    let out = replaceUnique(
      source,
      'await n({type:"remote",id:e}),r(e),Pl({kind:"code",id:e},"archive"),Pg({session_type:"remote"}),i({triggerId:t,sessionId:e}),a()',
      'await i({triggerId:t,sessionId:e}),await n({type:"remote",id:e}),r(e),Pl({kind:"code",id:e},"archive"),Pg({session_type:"remote"}),a()',
      `${file}:cancel-before-archive`,
    );
    out = replaceUnique(out, "{mutate:o}=oj()", "{mutateAsync:o}=oj()", `${file}:mutateAsync`);
    return out;
  }
  if (isRoutineListChunk(source)) {
    return replaceUnique(
      source,
      'entryPoint:"code_routines_page",...z?{codeRoutineSource:"code_routines_page",onCreated:ae',
      'entryPoint:"code_routines_page",...z&&!globalThis.__claudexOfficialAccountContext?{codeRoutineSource:"code_routines_page",onCreated:ae',
      `${file}:code-routine-editor`,
    );
  }
  if (isRoutineTokenChunk(source)) {
    let out = replaceUnique(
      source,
      '{0:l,1:p}=s(null),{0:h,1:_}=s(null),{0:v,1:y}=s(!1),b=Ot(),x=t.id??"",',
      '{0:l,1:p}=s(null),{0:__claudexRoutineFireUrl,1:__claudexSetRoutineFireUrl}=s(null),{0:h,1:_}=s(null),{0:v,1:y}=s(!1),b=Ot(),x=t.id??"",',
      `${file}:token-state`,
    );
    out = replaceUnique(
      out,
      "C=J2($,0,S,x)?K2($,0,S,x,za(S,x)):$[2],",
      'C=(()=>{const __u=__claudexRoutineFireUrl??t.api_fire_url;return !__u?"":globalThis.__claudexOfficialAccountContext?new URL(new URL(__u).pathname,location.origin).href:__u})(),',
      `${file}:fire-url`,
    );
    out = replaceUnique(
      out,
      "i.mutateAsync({triggerId:x}).then(e=>p(e.token??null),D)",
      "i.mutateAsync({triggerId:x}).then(e=>{__claudexSetRoutineFireUrl(e.api_fire_url??null),p(e.token??null)},D)",
      `${file}:token-result`,
    );
    out = replaceUnique(
      out,
      "a.mutateAsync({triggerId:x}).then(()=>p(null),D)",
      "a.mutateAsync({triggerId:x}).then(()=>{__claudexSetRoutineFireUrl(null),p(null)},D)",
      `${file}:token-revoke`,
    );
    return out;
  }
  return source;
}

function findUnique(index, predicate, label) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (predicate(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(`Semantic routine fire chunk resolution failed (${label}): expected 1 match, got ${hits.length}`);
  }
  return hits[0];
}

export function applyOfficialUiHostRoutineFire(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const targets = [
    findUnique(index, isRoutineTokenChunk, "routine-token"),
    findUnique(index, isRoutineListChunk, "routine-list"),
    findUnique(index, isRoutineRunChunk, "routine-run"),
  ];
  const outputs = targets.map(({ file, source }) => ({
    file,
    output: deriveOfficialUiHostRoutineFireModule(file, source),
  }));
  for (const { file, output } of outputs) {
    writeChunkIfBacked(index, file, output);
  }
  return {
    revision: hostRoutineFireRevision,
    files: outputs.map(({ file }) => file),
  };
}

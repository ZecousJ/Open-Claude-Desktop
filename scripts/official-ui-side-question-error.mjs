/** Exact, presentation-only error mapping for the recovered side-chat consumer. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const sideQuestionErrorRevision = "claudex-side-question-error-v2-official-18";
export const sideQuestionErrorTarget = "c9451a5b2-DNj8P3Io.js";
export const sideQuestionErrorInputSha256 =
  "eec91a34c1e43575adf32629a737f0d470d1348a17298baf46da838c8c4aecc1";

const sha = (value) => createHash("sha256").update(value).digest("hex");

const fetcherSpec = {
  label: "side-question-error/fetcher",
  includes: [
    "/side_question",
    'fallbackMessage:"Failed to start side question"',
    'headers.get("content-type")?.includes("text/event-stream")',
  ],
};

const consumerSpec = {
  label: "side-question-error/consumer",
  includes: [
    'source:"btw_side_question_stream"',
    'id:"JqiqNj0Ooi"',
    "vl.getState().setError(",
  ],
};

const openBefore =
  'throw t({status:e.status,response:n,fallbackMessage:"Failed to start side question",';
const openAfter =
  'const __claudexSideCode=__claudexSideQuestionErrorCode(e.status,n);if(__claudexSideCode)throw Object.assign(new Error("Side question context unavailable"),{claudexSideQuestionCode:__claudexSideCode});' +
  openBefore;

const renderBefore =
  '{source:"btw_side_question_stream"}),vl.getState().setError(n,o.formatMessage({defaultMessage:"Something went wrong",id:"JqiqNj0Ooi"}))';
const renderAfter =
  '{source:"btw_side_question_stream"}),vl.getState().setError(n,__claudexSideQuestionErrorText(t,o))';

const fetcherImport =
  'import { sideQuestionErrorCode as __claudexSideQuestionErrorCode } from "./claudex-host-side-question-error.js";\n';
const consumerImport =
  'import { sideQuestionErrorText as __claudexSideQuestionErrorText } from "./claudex-host-side-question-error.js";\n';

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, label) {
  const i = source.indexOf(before);
  if (i < 0 || source.indexOf(before, i + 1) >= 0) {
    throw Error(`Pinned side-question error anchor mismatch: ${label}`);
  }
  return source.slice(0, i) + after + source.slice(i + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Recovered sources are immutable");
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

function findUniqueChunk(index, spec) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(source, spec)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

export function deriveOfficialSideQuestionErrorModule(file, source) {
  if (typeof source !== "string") return source;
  if (matchesSpec(source, fetcherSpec)) {
    return fetcherImport + replaceOnce(source, openBefore, openAfter, "fetcher/onopen");
  }
  if (matchesSpec(source, consumerSpec)) {
    return consumerImport + replaceOnce(source, renderBefore, renderAfter, "consumer/setError");
  }
  return source;
}

export function applyOfficialSideQuestionError(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const fetcher = findUniqueChunk(index, fetcherSpec);
  const consumer = findUniqueChunk(index, consumerSpec);
  const prepared = [fetcher, consumer].map(({ file, source }) => {
    if (index.fromDisk) {
      const full = path.join(index.dir, file);
      if (!fs.lstatSync(full).isFile() || fs.lstatSync(full).isSymbolicLink()) {
        throw Error("Linked side-question module rejected");
      }
    }
    return {
      file,
      input: source,
      output: deriveOfficialSideQuestionErrorModule(file, source),
    };
  });
  for (const item of prepared) {
    index.set(item.file, item.output);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, item.file), item.output);
    }
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const helperRel = "shared/side-question-errors.mjs";
  const helperPath = path.join(repoRoot, helperRel);
  const bytes = fs.readFileSync(helperPath);
  const helperSource = bytes.toString("utf8");
  index.set("claudex-host-side-question-error.js", helperSource);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, "claudex-host-side-question-error.js"), bytes);
  }
  return {
    revision: sideQuestionErrorRevision,
    modules: prepared.map((item) => ({
      file: item.file,
      inputSha256: sha(item.input),
      outputSha256: sha(item.output),
    })),
    ownedFiles: [
      {
        file: "assets/v1/claudex-host-side-question-error.js",
        source: helperRel,
        sha256: sha(bytes),
      },
    ],
  };
}

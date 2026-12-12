import fs from "node:fs";
import path from "node:path";

export const hostImportedChatResumeTarget = "c65edf914-BDaTTqVv.js";
export const hostImportedChatResumeFiles = [hostImportedChatResumeTarget];
export const hostImportedChatResumeRevision =
  "native-imported-chat-resume-v3-official-18";

const targetSpec = {
  label: "host-imported-chat/chatPage",
  includes: [
    'renderAboveInput:ae,composerBannersHang:!0,inputDisabled:R',
    "{data:S,error:C}=lt(t,x),",
    "function Jr(e){",
  ],
};

const bannerSpec = {
  label: "host-imported-chat/resumeBanner",
  includes: ["imported_needs_resume_confirm", "export{pn as t}"],
};

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, label) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Pinned imported Chat resume anchor mismatch: " + label);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Recovered official sources are immutable.");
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

export function deriveOfficialUiHostImportedChatResumeModule(
  file,
  source,
  ctx = {},
) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  if (!matchesSpec(source, targetSpec) && base !== hostImportedChatResumeTarget) {
    return source;
  }
  const vendorChunk =
    ctx.vendorFrameChunk ??
    /from"\.\/(vendor-frame-[^"]+)"/.exec(source)?.[1] ??
    "vendor-frame-Dj8s_jIO.js";
  const bannerChunk = ctx.bannerChunk ?? "c3e34355f-CdXLUk9n.js";

  let output = source;
  output = replaceOnce(
    output,
    "function Jr(e){",
    `const __claudexImportedChatResume=__claudexResumeLazy(()=>import("./${bannerChunk}").then(({t})=>({default:t})));function Jr(e){`,
    "lazy-banner",
  );
  output = replaceOnce(
    output,
    "{data:S,error:C}=lt(t,x),",
    "{data:S,error:C,refetch:__claudexRefetchChat}=lt(t,x),",
    "capture-refetch",
  );
  output = replaceOnce(
    output,
    "renderAboveInput:ae,composerBannersHang:!0,inputDisabled:R,",
    'renderAboveInput:S?.claudex_imported_resume_session_id?n(__claudexResumeFragment,{children:[ae,c(__claudexResumeSuspense,{fallback:null,children:c(__claudexImportedChatResume,{sessionId:S.claudex_imported_resume_session_id,errorCategory:"imported_needs_resume_confirm",errorMessage:"",canSendMessage:!1,onRetry:__claudexRefetchChat})})]}):ae,composerBannersHang:!0,inputDisabled:R||!!S?.claudex_imported_resume_session_id,',
    "render-banner-and-disable-input",
  );
  return (
    `import { hs as __claudexResumeLazy, ss as __claudexResumeSuspense, rs as __claudexResumeFragment } from "./${vendorChunk}";\n` +
    output
  );
}

export function applyOfficialUiHostImportedChatResume(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const target = findUniqueChunk(index, targetSpec);
  const banner = findUniqueChunk(index, bannerSpec);
  const vendorFrameChunk =
    /from"\.\/(vendor-frame-[^"]+)"/.exec(target.source)?.[1] ??
    "vendor-frame-Dj8s_jIO.js";
  const output = deriveOfficialUiHostImportedChatResumeModule(
    target.file,
    target.source,
    { bannerChunk: banner.file, vendorFrameChunk },
  );
  index.set(target.file, output);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, target.file), output);
  }
  return {
    revision: hostImportedChatResumeRevision,
    modules: [{ file: target.file }],
  };
}

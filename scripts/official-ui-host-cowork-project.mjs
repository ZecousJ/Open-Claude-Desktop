import fs from "node:fs";
import path from "node:path";

export const hostCoworkProjectRevision = "local-cowork-project-feedback-v1";
export const hostCoworkProjectFile = "shared-43-DeJIWI_y.js";

const projectSpec = {
  label: "cowork-project-remove",
  includes: [
    'SessionDropdownMenu remove-from-space failed',
    'Be.updateSession(v,{spaceId:"",userSelectedProjectUuids:[]})',
  ],
};

const removeBefore =
  'En=N5($,130,it,W,T,v,ze,()=>{if(!v||!Be?.updateSession)return;W();let e=Be.updateSession(v,{spaceId:"",userSelectedProjectUuids:[]});return ze({event_key:"claudeai.cowork.space.session_removed",session_id:v,space_id:T??"",session_type:"local"}),e.then(()=>{it(mv)})})';
const removeAfter =
  'En=async()=>{if(!v||!Be?.updateSession)return;W();try{await Be.updateSession(v,{spaceId:"",userSelectedProjectUuids:[]})}catch(e){tt(Bo(e),{error:e,messageForLogging:"SessionDropdownMenu remove-from-project failed"});return}ze({event_key:"claudeai.cowork.space.session_removed",session_id:v,space_id:T??"",session_type:"local"}),it(mv)}';

export const hostCoworkFolderRevision = "local-cowork-folder-confirmation-v1";
export const hostCoworkFolderFile = "shared-27-CqODibFK.js";

const folderSpec = {
  label: "cowork-folder-confirmation",
  includes: [
    "function aw(e,t,n,r){r.current=!0;try{e&&t(e),n()}finally{r.current=!1}}",
    'e.kind!=="file"&&await ft?.addTrustedFolder?.(e.path)',
  ],
};

export const hostCoworkStartRevision = "local-cowork-start-effort-v1";
export const hostCoworkStartFile = "shared-45-kbnHPesJ.js";

const startSpec = {
  label: "cowork-start-effort",
  includes: [
    "model:oe&&cC(oe),permissionMode:e.permissionMode,",
    "systemPromptRendererAppends:G.appends,",
  ],
};

export const hostCoworkComputerUseRevision =
  "local-cowork-computer-use-approval-v1";
export const hostCoworkComputerUseFile = "c21f11e6d-BJLXUfNG.js";
const defaultApprovalCardsFile = "ca44d5dae-DMXGWBW1.js";

const computerUseSpec = {
  label: "cowork-computer-use-approval",
  includes: [
    'surface:"cowork"',
    "renderAboveInput:ll,",
    "toolPermissionRequests:e,ToolApprovalList:FU,onToolDecision:Re,",
  ],
};

const approvalCardsSpec = {
  label: "cowork-computer-use-approval-cards",
  includes: [
    'respond_surface:"cowork"',
    "if(e.connectAsk!==void 0)return d(Fm,",
    "export{gw as t,",
  ],
};

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (
      dir.split(path.sep).includes(".restore") ||
      dir.includes(path.join("work", "official-18.35363.2"))
    ) {
      throw Error("Official source directory is immutable");
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const map = new Map();
    for (const f of files) map.set(f, fs.readFileSync(path.join(dir, f), "utf8"));
    return {
      dir,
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
  if (dirOrIndex && typeof dirOrIndex.entries === "function" && typeof dirOrIndex.set === "function") {
    return dirOrIndex;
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
      `Cowork semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function writeChunk(index, file, output) {
  index.set(file, output);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    const dir = fs.realpathSync(index.dir);
    if (
      dir.split(path.sep).includes(".restore") ||
      dir.includes(path.join("work", "official-18.35363.2"))
    ) {
      throw Error("Official source directory is immutable");
    }
    const location = path.join(dir, file);
    if (fs.existsSync(location) && fs.lstatSync(location).isSymbolicLink()) {
      throw Error("Symlink output rejected: " + file);
    }
    fs.writeFileSync(location, output);
  }
}

export function deriveOfficialUiHostCoworkProjectModule(file, source) {
  if (!matchesSpec(source, projectSpec)) return source;
  if (source.split(removeBefore).length !== 2) {
    throw Error("Native Cowork project anchor mismatch: " + file);
  }
  return source.replace(removeBefore, () => removeAfter);
}

export function applyOfficialUiHostCoworkProject(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const { file, source } = findUniqueChunk(index, projectSpec);
  writeChunk(index, file, deriveOfficialUiHostCoworkProjectModule(file, source));
  return { revision: hostCoworkProjectRevision };
}

export function deriveOfficialUiCoworkFolderModule(file, source) {
  if (!matchesSpec(source, folderSpec)) return source;
  const before =
    "function aw(e,t,n,r){r.current=!0;try{e&&t(e),n()}finally{r.current=!1}}";
  if (source.split(before).length !== 2) {
    throw Error("Native Cowork folder confirmation anchor mismatch: " + file);
  }
  return source.replace(
    before,
    () =>
      'async function aw(e,t,n,r){r.current=!0;try{if(e&&e.kind!=="file")await ft?.addTrustedFolder?.({folder:e.path,scope:"session"});e&&t(e),n()}finally{r.current=!1}}',
  );
}

export function applyOfficialUiCoworkFolder(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const { file, source } = findUniqueChunk(index, folderSpec);
  writeChunk(index, file, deriveOfficialUiCoworkFolderModule(file, source));
  return hostCoworkFolderRevision;
}

export function deriveOfficialUiCoworkStartModule(file, source) {
  if (!matchesSpec(source, startSpec)) return source;
  const before = "model:oe&&cC(oe),permissionMode:e.permissionMode,";
  if (source.split(before).length !== 2) {
    throw Error("Native Cowork start effort anchor mismatch: " + file);
  }
  return source.replace(
    before,
    () =>
      "model:oe&&cC(oe),effortLevel:e.effortLevel,permissionMode:e.permissionMode,",
  );
}

export function applyOfficialUiCoworkStart(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const { file, source } = findUniqueChunk(index, startSpec);
  writeChunk(index, file, deriveOfficialUiCoworkStartModule(file, source));
  return hostCoworkStartRevision;
}

function deriveComputerUseWithCards(file, source, approvalCardsFile) {
  if (!matchesSpec(source, computerUseSpec)) return source;
  const prefix = 'request.requestId?.startsWith("cowork-computer-use:")';
  const anchor = "renderAboveInput:ll,";
  if (source.split(anchor).length !== 2) {
    throw Error("Native Cowork computer-use approval anchor mismatch: " + file);
  }
  const importLine = `import{t as claudexComputerApprovalCards}from"./${approvalCardsFile}";\n`;
  return (
    importLine +
    source.replace(
      anchor,
      () =>
        `renderAboveInput:e?.some(request=>${prefix})?_(v,O(ll,C(claudexComputerApprovalCards,{toolPermissionRequests:e.filter(request=>${prefix}),onToolDecision:Re}))):ll,`,
    )
  );
}

export function deriveOfficialUiCoworkComputerUseModule(file, source) {
  return deriveComputerUseWithCards(file, source, defaultApprovalCardsFile);
}

export function applyOfficialUiCoworkComputerUse(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const { file, source } = findUniqueChunk(index, computerUseSpec);
  const { file: approvalCardsFile } = findUniqueChunk(index, approvalCardsSpec);
  writeChunk(
    index,
    file,
    deriveComputerUseWithCards(file, source, approvalCardsFile),
  );
  return hostCoworkComputerUseRevision;
}

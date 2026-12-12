import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const shared = "cc35c0cf1-yzV67Qac.js";
const editor = "cffc9ea71-5VsljDhf.js";
const account = "c953053b7-Cfa3zN5d.js";

export const hostMemoryControlsRevision =
  "original-memory-controls-reset-fence-v1";

export const hostMemoryControlsOriginalHashes = {
  [shared]:
    "68630464d95429e57524d29704fd16118bb5b15a89d54ef60e865a35c0d4fc17",
  [editor]:
    "5467a595336551084baa712fd05c65d26e49516c935d04b03a56cc6a511eba0f",
  [account]:
    "f25de2c88b2973dc8204001559dcf022fb43b5798e119b59fedbfd2f661e1ee9",
};

export const hostMemoryControlsInputHashes = {
  [shared]:
    "68630464d95429e57524d29704fd16118bb5b15a89d54ef60e865a35c0d4fc17",
  [editor]:
    "5467a595336551084baa712fd05c65d26e49516c935d04b03a56cc6a511eba0f",
  [account]:
    "f25de2c88b2973dc8204001559dcf022fb43b5798e119b59fedbfd2f661e1ee9",
};

const rule = (file, role, name, before, after) => ({
  file,
  role,
  name,
  before,
  after,
});

export const hostMemoryControlsRules = [
  rule(
    shared,
    "shared",
    "keep-editor-reset-lineage",
    "let o=r(),l=o?o.controls??[]:void 0,u;try{",
    'let o=r(),l=o?o.controls??[]:void 0,u;const lineage=version=>version?.split(":").slice(0,3).join(":");if(Object.hasOwn(t,"editedFromVersion")&&lineage(t.editedFromVersion)!==lineage(o?.controls_version))throw Object.assign(new Error("Memory was reset."),{code:"memory_reset_since_read"});try{',
  ),
  rule(
    shared,
    "shared",
    "merge-within-reset-lineage",
    "if(!f.controls_version)throw u;let p=f.controls??[],",
    "if(!f.controls_version||lineage(f.controls_version)!==lineage(o?.controls_version))throw u;let p=f.controls??[],",
  ),
  rule(
    editor,
    "editor",
    "preview-editor-version",
    "function P(e){let $=J9(18),{projectUuid:t,modalView:n,",
    "function P(e){let $=J9(19),{projectUuid:t,modalView:n,",
  ),
  rule(
    editor,
    "editor",
    "preview-version-cache-slot",
    'N5($,9,i,C,g,_,n,r,y,b,0)||($[17]=n==="synthesis"?',
    'N5($,9,i,C,g,_,n,r,y,b,h?.controls_version,0)||($[18]=n==="synthesis"?',
  ),
  rule(
    editor,
    "editor",
    "preview-add-version",
    "s(I,{memoryControls:_??void 0,updateMemoryControls:y,updateMemoryControlsIsPending:b})",
    "s(I,{memoryControls:_??void 0,memoryControlsVersion:h?.controls_version,updateMemoryControls:y,updateMemoryControlsIsPending:b})",
  ),
  rule(
    editor,
    "editor",
    "preview-manage-version",
    "s(B,{edits:_??void 0,handleBack:()=>r(\"synthesis\"),updateMemoryUserInstructions:y,isUpdating:C})",
    "s(B,{edits:_??void 0,memoryControlsVersion:h?.controls_version,handleBack:()=>r(\"synthesis\"),updateMemoryUserInstructions:y,isUpdating:C})",
  ),
  rule(
    editor,
    "editor",
    "add-draft-state",
    "function I(e){let $=J9(57),{memoryControls:r,updateMemoryControls:u,updateMemoryControlsIsPending:f,inline:m}=e,",
    "function I(e){let $=J9(68),{memoryControls:r,memoryControlsVersion,updateMemoryControls:u,updateMemoryControlsIsPending:f,inline:m}=e,",
  ),
  rule(
    editor,
    "editor",
    "add-draft-text",
    '{0:S,1:T}=o(""),',
    '{0:draft,1:T}=o(null),S=draft?.text??"",',
  ),
  rule(
    editor,
    "editor",
    "add-draft-submit",
    'I=N4($,2,S,h,A,u,()=>{!S||A()||(u({controls:[...h,S.replace(`\n`," ").trim()],editedFrom:h}),T(""))})',
    'I=N4($,2,draft,h,A,u,()=>{!S||A()||(u({controls:[...h,S.replace(`\n`," ").trim()],editedFrom:h,editedFromVersion:draft.version}),T(null))})',
  ),
  rule(
    editor,
    "editor",
    "capture-add-version-on-input",
    "u,m;$[12]===J8?(m=e=>T(e.target.value),u=()=>F(!0),$[12]=u,$[13]=m):(u=$[12],m=$[13]);",
    "u=J0($,12)?K0($,12,()=>F(!0)):$[12],m=J1($,57,memoryControlsVersion)?K1($,57,memoryControlsVersion,e=>{const text=e.target.value;T(draft=>text?{text,version:draft?draft.version:memoryControlsVersion}:null)}):$[58];",
  ),
  rule(
    editor,
    "editor",
    "input-receives-current-baseline-handler",
    'O=N5($,22,D,S,f,M,h,C,w,0)||($[29]=s("input",{ref:E,dir:D,value:S,onChange:m,onFocus:u,onBlur:h,className:C,maxLength:M,disabled:f,"aria-label":w}))',
    'O=N5($,59,D,S,f,M,h,C,w,m,0)||($[67]=s("input",{ref:E,dir:D,value:S,onChange:m,onFocus:u,onBlur:h,className:C,maxLength:M,disabled:f,"aria-label":w}))',
  ),
  rule(
    editor,
    "editor",
    "manage-edits-baseline",
    "{0:x}=o(d),{0:S,1:C}=o(d),",
    "{0:x}=o({controls:d,version:e.memoryControlsVersion}),{0:S,1:C}=o(d),",
  ),
  rule(
    editor,
    "editor",
    "manage-edits-submit",
    "a({controls:S,editedFrom:x})",
    "a({controls:S,editedFrom:x.controls,editedFromVersion:x.version})",
  ),
  rule(
    account,
    "account",
    "account-clear-baseline",
    "A=N2($,8,k,_,()=>{C(!0),k({controls:[],editedFrom:_??[]})})",
    "A=N2($,8,k,m,()=>{C(!0),k({controls:[],editedFrom:_??[],editedFromVersion:m?.controls_version})})",
  ),
  rule(
    account,
    "account",
    "account-remove-baseline",
    "ee=N2($,11,_,T,e=>{let t=_??[];T({controls:t.filter((t,n)=>n!==e),editedFrom:t})})",
    "ee=N2($,11,m,T,e=>{let t=_??[];T({controls:t.filter((t,n)=>n!==e),editedFrom:t,editedFromVersion:m?.controls_version})})",
  ),
  rule(
    account,
    "account",
    "account-add-baseline",
    "R=G1($,33,s(Yt,{inline:!0,memoryControls:_??void 0,updateMemoryControls:k,updateMemoryControlsIsPending:O}))",
    "R=G1($,33,s(Yt,{inline:!0,memoryControls:_??void 0,memoryControlsVersion:m?.controls_version,updateMemoryControls:k,updateMemoryControlsIsPending:O}))",
  ),
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

function isChunkIndex(target) {
  return (
    target !== null &&
    typeof target === "object" &&
    typeof target.get === "function" &&
    typeof target.set === "function" &&
    typeof target.entries === "function"
  );
}

function loadChunkEntries(dirOrIndex) {
  if (isChunkIndex(dirOrIndex)) {
    return [...dirOrIndex.entries()];
  }
  const directory = fs.realpathSync(dirOrIndex);
  if (directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const files = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".js"))
    .sort();
  return files.map((file) => {
    const target = path.join(directory, file);
    if (fs.lstatSync(target).isSymbolicLink()) {
      throw Error("Symlink output rejected");
    }
    return [file, fs.readFileSync(target, "utf8")];
  });
}

function resolveUniqueChunk(entries, label, predicate) {
  const matches = entries.filter(([file, source]) => predicate(source, file));
  if (matches.length !== 1) {
    throw Error(
      `Pinned memory controls chunk resolution mismatch for ${label}: expected 1, got ${matches.length} (${matches.map(([f]) => f).join(", ")})`,
    );
  }
  return matches[0];
}

function detectRole(file, source) {
  if (
    file === shared ||
    (source.includes("The page moved during the re-read before the save") &&
      source.includes("if(!f.controls_version)throw u;"))
  ) {
    return "shared";
  }
  if (
    file === editor ||
    (source.includes("EditMemory:()=>I") &&
      source.includes("MemoryPreviewContent:()=>P"))
  ) {
    return "editor";
  }
  if (
    file === account ||
    source.includes(
      "A=N2($,8,k,_,()=>{C(!0),k({controls:[],editedFrom:_??[]})})",
    )
  ) {
    return "account";
  }
  return null;
}

function transformRole(role, source) {
  let output = source;
  for (const { name, before, after } of hostMemoryControlsRules.filter(
    (entry) => entry.role === role,
  )) {
    const at = output.indexOf(before);
    if (at < 0 || output.indexOf(before, at + before.length) !== -1) {
      throw Error("Pinned memory controls anchor mismatch: " + name);
    }
    output = output.slice(0, at) + after + output.slice(at + before.length);
  }
  return output;
}

export function deriveOfficialUiHostMemoryControlsModule(file, source) {
  const role = detectRole(file, source);
  if (!role) return source;
  return transformRole(role, source);
}

export function applyOfficialUiHostMemoryControls(dirOrIndex) {
  const indexMode = isChunkIndex(dirOrIndex);
  const directory = indexMode ? null : fs.realpathSync(dirOrIndex);
  if (!indexMode && directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const entries = loadChunkEntries(dirOrIndex);

  const [resolvedShared, sharedSource] = resolveUniqueChunk(
    entries,
    "memory-controls-mutation",
    (source) =>
      source.includes("The page moved during the re-read before the save") &&
      source.includes("if(!f.controls_version)throw u;"),
  );
  const [resolvedEditor, editorSource] = resolveUniqueChunk(
    entries,
    "memory-controls-editor",
    (source) =>
      source.includes("EditMemory:()=>I") &&
      source.includes("MemoryPreviewContent:()=>P"),
  );
  const [resolvedAccount, accountSource] = resolveUniqueChunk(
    entries,
    "memory-controls-account",
    (source) =>
      source.includes(
        "A=N2($,8,k,_,()=>{C(!0),k({controls:[],editedFrom:_??[]})})",
      ),
  );

  const modules = [
    { role: "shared", file: resolvedShared, input: sharedSource },
    { role: "editor", file: resolvedEditor, input: editorSource },
    { role: "account", file: resolvedAccount, input: accountSource },
  ].map(({ role, file, input }) => {
    const output = transformRole(role, input);
    return {
      file,
      output,
      record: {
        file,
        originalSha256: hostMemoryControlsOriginalHashes[file] ?? sha(input),
        inputSha256: sha(input),
        outputSha256: sha(output),
        rules: hostMemoryControlsRules
          .filter((entry) => entry.role === role)
          .map((entry) => entry.name),
      },
    };
  });

  for (const { file, output } of modules) {
    if (indexMode) {
      dirOrIndex.set(file, output);
    } else {
      const target = path.join(directory, file);
      if (fs.lstatSync(target).isSymbolicLink()) {
        throw Error("Symlink output rejected");
      }
      fs.writeFileSync(target, output);
    }
  }

  return {
    revision: hostMemoryControlsRevision,
    modules: modules.map(({ record }) => record),
  };
}

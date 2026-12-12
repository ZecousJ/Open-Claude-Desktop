/** Exact project creation and knowledge adaptations; official source archives are immutable. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostProjectKnowledgeRevision = "claudex-project-creation-knowledge-v8";

const eduPresetsTarget = "ccfa5006a-D1daa257.js";
const createRouteTarget = "c9641d4ba-B6Iau7HY.js";
const createFormTarget = "c4a0274e5-CGjxsNm_.js";
const projectRailTarget = "c71dee58b-YJuZfrlt.js";
const fileViewerTarget = "ca12e49f2-CTHhEeDS.js";

export const hostProjectKnowledgeInputHashes = {
  [projectRailTarget]: "",
  [createFormTarget]: "",
  [fileViewerTarget]: "",
  [eduPresetsTarget]: "",
  [createRouteTarget]: "",
};

export const hostProjectKnowledgeOriginalHashes = {
  [projectRailTarget]: "",
  [createFormTarget]: "",
  [fileViewerTarget]: "",
  [eduPresetsTarget]: "",
  [createRouteTarget]: "",
};

const chunkSpecs = [
  {
    role: "edu-presets",
    defaultFile: eduPresetsTarget,
    match: (s) =>
      s.includes('g("claude_ai_experience","project_templates",R,L)') &&
      s.includes('id:"aU/3NrmiTd"'),
    rules: [
      {
        file: eduPresetsTarget,
        name: "remove-education-project-presets",
        before: 't=g("claude_ai_experience","project_templates",R,L),',
        after: "t=R,",
      },
      {
        file: eduPresetsTarget,
        name: "remove-education-project-schema",
        before: "var A=i(()=>e({type:r(S),subtype:r(E),icon_type:t(),custom_instructions:t()}));",
        after: "",
      },
      {
        file: eduPresetsTarget,
        name: "remove-education-project-config-parser",
        before: "var L=i(()=>n(A)),R=[];",
        after: "var R=[];",
      },
      {
        file: eduPresetsTarget,
        name: "remove-education-project-config-import",
        before: "Ag as m,Am as h,Cg as g,jm as _",
        after: "Ag as m,Am as h,jm as _",
      },
      {
        file: eduPresetsTarget,
        name: "remove-education-project-schema-import",
        before: /import\{D as e,M as t,d as n,w as r,x as i\}from"\.\/vendor-zod-[^"]+\.js";/,
        after: "",
      },
    ],
  },
  {
    role: "create-route",
    defaultFile: createRouteTarget,
    match: (s) =>
      s.includes('return e.has("projectStarter")||e.has("prefillName")||e.has("prefillDescription")||W.read()!==null'),
    rules: [
      {
        file: createRouteTarget,
        name: "use-normal-project-routing-for-old-links",
        before: 'return e.has("projectStarter")||e.has("prefillName")||e.has("prefillDescription")||W.read()!==null',
        after: 'return e.has("prefillName")||e.has("prefillDescription")||W.read()!==null',
      },
    ],
  },
  {
    role: "create-form",
    defaultFile: createFormTarget,
    match: (s) =>
      s.includes('new URLSearchParams(window.location.search).has("projectStarter")||!!O') &&
      s.includes('pt=k.has("projectStarter")||!!O,') &&
      s.includes("type:j,subtype:M,is_private:!0"),
    rules: [
      {
        file: createFormTarget,
        name: "keep-prefills-on-old-project-links",
        before: 'let e=new URLSearchParams(window.location.search).has("projectStarter")||!!O;',
        after: "let e=!!O;",
      },
      {
        file: createFormTarget,
        name: "keep-prefill-updates-on-old-project-links",
        before: 'pt=k.has("projectStarter")||!!O,',
        after: "pt=!!O,",
      },
      {
        file: createFormTarget,
        name: "project-create-form-operation-id",
        before: "type:j,subtype:M,is_private:!0",
        after: "type:j,subtype:M,client_creation_id:crypto.randomUUID(),is_private:!0",
      },
    ],
  },
  {
    role: "project-rail",
    defaultFile: projectRailTarget,
    match: (s) =>
      s.includes("ke=V||q!==0,") &&
      s.includes("Ne=J5($,47,E,V,re,h,ke,C,J,a,w,D,k,xe,Se,I,t,be,ye,T)?K5(") &&
      s.includes("knowledgeReadFailed"),
    prepend:
      'import {withProjectKnowledgeError as __claudexKnowledgeError} from "./claudex-host-project-knowledge-error.js";\n',
    rules: [
      {
        file: projectRailTarget,
        name: "knowledge-error-keeps-rail-visible",
        before: "ke=V||q!==0,",
        after: "ke=V||q!==0||ee.knowledgeReadFailed||!!ee.knowledgeRetry||ee.knowledgeOffline,",
      },
      {
        file: projectRailTarget,
        name: "knowledge-error-wrapper-start",
        before: "Ne=J5($,47,E,V,re,h,ke,C,J,a,w,D,k,xe,Se,I,t,be,ye,T)?K5(",
        after:
          "Ne=__claudexKnowledgeError(ee.knowledgeReadFailed&&!ee.knowledgeRetry&&!ee.knowledgeOffline,q,{projectUuid:t.uuid,organizationUuid:se,accountUuid:ce},J5($,47,E,V,re,h,ke,C,J,a,w,D,k,xe,Se,I,t,be,ye,T)?K5(",
      },
      {
        file: projectRailTarget,
        name: "knowledge-error-wrapper-end",
        before: "memoryHasBones:(xe?be:ye)?.present??Se!==void 0})}):null):$[65],{shown:Pe,settled:Fe,mayShow:Ie}=Up(t);",
        after:
          "memoryHasBones:(xe?be:ye)?.present??Se!==void 0})}):null):$[65]),{shown:Pe,settled:Fe,mayShow:Ie}=Up(t);",
      },
    ],
  },
  {
    role: "file-viewer",
    defaultFile: fileViewerTarget,
    match: (s) =>
      s.includes("function En(t){") &&
      s.includes('"project-file-contents"') &&
      s.includes("ProjectFilesDialog"),
    rules: [
      {
        file: fileViewerTarget,
        name: "project-file-account-hook-import",
        before: /import\{Ag as D,Bc as ee,hb as te\}from"(\.\/shared-0-[^"]+\.js)"/,
        after: 'import{Ag as D,Bc as ee,Eh as __claudexProjectAccount,hb as te}from"$1"',
      },
      {
        file: fileViewerTarget,
        name: "project-file-preview-url",
        before: "a=P(),o=ee(),s=J1($,0,n.file_name)?I1($,0,ae(n.file_name),n.file_name):$[1],",
        after:
          'a=P(),{activeOrganization:__claudexOrg,claudexProjectWorkspace:workspace}=__claudexProjectAccount(),o=__claudexOrg?.uuid,contentsUrl=le(o,n.file_uuid),previewUrl=workspace&&n.preview_url?n.preview_url:/\\.xls$/i.test(n.file_name)?contentsUrl.replace(/\\/contents$/,"/preview"):contentsUrl,s=J1($,0,n.file_name)?I1($,0,ae(n.file_name),n.file_name):$[1],',
      },
      {
        file: fileViewerTarget,
        name: "project-file-preview-query-key",
        before: 'h=N4($,5,m,n.file_uuid,p,o,0)||($[9]=d("project-file-contents",o,n.file_uuid,m,p)),',
        after: 'h=N4($,5,m,previewUrl,p,o,0)||($[9]=d("project-file-contents",o,previewUrl,m,p)),',
      },
      {
        file: fileViewerTarget,
        name: "project-file-preview-query",
        before:
          "_=N5($,10,m,n.file_uuid,p,o,l,async t=>{let{signal:r}=t,i=await l(le(o,n.file_uuid),{signal:r});",
        after:
          "_=N5($,10,m,previewUrl,p,o,l,async t=>{let{signal:r}=t,i=await l(previewUrl,{signal:r});",
      },
      {
        file: fileViewerTarget,
        name: "refresh-shared-project-file-preview",
        before: "v=N3($,16,h,g,_,0)||($[19]={queryKey:h,enabled:g,staleTime:1/0,gcTime:3e5,queryFn:_}),",
        after:
          "v={queryKey:h,enabled:g,staleTime:workspace&&n.preview_url?0:1/0,gcTime:3e5,queryFn:_},",
      },
      {
        file: fileViewerTarget,
        name: "project-file-preview-for-search",
        before: "export{Gt as ProjectFileParts,Kt as ProjectFilesDialog,",
        after: "export{En as ClaudexProjectFileContent,Gt as ProjectFileParts,Kt as ProjectFilesDialog,",
      },
    ],
  },
];

export const hostProjectKnowledgeRules = chunkSpecs.flatMap((spec) =>
  spec.rules.map(({ file, name, before, after }) => ({
    file,
    name,
    before: typeof before === "string" ? before : before.source,
    after,
  })),
);

const sha = (x) => createHash("sha256").update(x).digest("hex");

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
      throw Error(`Symlink or hardlinked output rejected: ${file}`);
    }
    fs.writeFileSync(target, content);
  }
}

function replaceRule(source, before, after, label) {
  if (typeof before === "string") {
    const at = source.indexOf(before);
    if (at < 0 || source.indexOf(before, at + before.length) !== -1) {
      throw Error(`Pinned project knowledge anchor mismatch: ${label}`);
    }
    return source.slice(0, at) + after + source.slice(at + before.length);
  }
  const flags = before.flags.includes("g") ? before.flags : `${before.flags}g`;
  const matches = [...source.matchAll(new RegExp(before.source, flags))];
  if (matches.length !== 1) {
    throw Error(`Pinned project knowledge anchor mismatch: ${label} (matches=${matches.length})`);
  }
  return source.replace(before, after);
}

export function deriveOfficialUiHostProjectKnowledgeModule(name, source) {
  if (typeof source !== "string") return source;
  const matched = chunkSpecs.filter((spec) => spec.match(source));
  if (matched.length === 0) return source;
  let output = source;
  for (const spec of matched) {
    for (const rule of spec.rules) {
      output = replaceRule(output, rule.before, rule.after, `${rule.name} (${name})`);
    }
    if (spec.prepend) {
      output = spec.prepend + output;
    }
  }
  return output;
}

export function applyOfficialUiHostProjectKnowledge(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const resolved = chunkSpecs.map((spec) => {
    const hits = [];
    for (const [file, source] of index.entries()) {
      if (spec.match(source)) hits.push({ file, source });
    }
    if (hits.length !== 1) {
      throw Error(
        `Semantic project knowledge chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
      );
    }
    return { spec, ...hits[0] };
  });
  const rows = resolved.map(({ spec, file, source }) => ({
    spec,
    file,
    input: source,
    output: deriveOfficialUiHostProjectKnowledgeModule(file, source),
  }));
  for (const row of rows) {
    writeChunkIfBacked(index, row.file, row.output);
  }
  return {
    revision: hostProjectKnowledgeRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256: sha(row.input),
      inputSha256: sha(row.input),
      outputSha256: sha(row.output),
      rules: row.spec.rules.map((rule) => rule.name),
    })),
  };
}

import fs from "node:fs";
import path from "node:path";
import {
  nativeSkillChunkSpecs,
  nativeSkillRules,
} from "./official-ui-native-skill-rules.mjs";

export const hostSkillInvocationRevision = "claudex-skill-invocation-v2";

const serializerDefault = "shared-18-Bt3NXvw5.js";
const composerDefault = "shared-31-CKsaN19w.js";
const newChatOptsDefault = "shared-27-CqODibFK.js";
const postNavDefault = "ca2ef848d-DB7vm2Fo.js";
const restCompletionDefault = "c1ed6bbed-DRoypHu1.js";

const helper = String.raw`
export function claudexRebaseSkillReferences(references, source, prompt) {
  if (!references?.length) return references;
  const text = value => Array.isArray(value)
    ? value.filter(item => item?.type === "text" && typeof item.text === "string").map(item => item.text).join("\n")
    : value;
  source = text(source);
  prompt = text(prompt);
  if (typeof source !== "string" || typeof prompt !== "string")
    throw Error("The selected skills have no outgoing message.");
  if (source === prompt) return references;
  const offset = prompt.indexOf(source);
  if (offset < 0 || prompt.indexOf(source, offset + 1) >= 0)
    throw Error("The selected skills no longer match the outgoing message.");
  return references.map(ref => ({...ref, start: ref.start + offset, end: ref.end + offset}));
}
export function claudexSkillReferences(document, prompt) {
  const references = [];
  const source = nh(document, references);
  return references.length ? claudexRebaseSkillReferences(references, source, prompt) : undefined;
}
export function claudexSkillContext(references) {
  if (!references?.length) return undefined;
  const prefix = "claudex-skill-references-v1:";
  const lines = [];
  let line = prefix + "[";
  for (const ref of references) {
    const item = JSON.stringify(ref);
    if (line.length + item.length + 2 > 4096) {
      lines.push(line + "]");
      line = prefix + "[";
    }
    line += (line.endsWith("[") ? "" : ",") + item;
  }
  lines.push(line + "]");
  if (lines.length > 8) throw Error("Remove some selected skills before sending.");
  return lines;
}
`;

const coreChunkSpecs = [
  {
    key: "serializer",
    defaultFile: serializerDefault,
    imports: [],
    match: (source) =>
      source.includes('var nh=e=>{let t="",n=0,r="",i="",a=(e,o=0,s=!1)=>{') &&
      source.includes('else if(e.type==="skillChip"){let n=Nm(e.attrs?.skillId)||e.attrs?.skillDisplayName||"";t+=`/${n}`}'),
  },
  {
    key: "composer",
    defaultFile: composerDefault,
    imports: ["claudexSkillReferences", "claudexSkillContext"],
    match: (source) =>
      source.includes("_=W4([f.inText,...h.inText],He.shown,Le,K),y=Wf(P,_);") &&
      source.includes("p.onSessionCreate({...G0(e,t,N,ae,H),accountGeneration:ce,") &&
      source.includes("function q0({composer:e,telemetry:t},n,r,{prompt:i,files:a,attachments:o},"),
  },
  {
    key: "newChatOpts",
    defaultFile: newChatOptsDefault,
    imports: [],
    match: (source) =>
      source.includes("function eD(e){let{prompt:t,attachments:n,files:r,syncSources:i,input_mode:a,hiddenOpeningContext:o,requiredHiddenLines:s,") &&
      source.includes("...o?{hiddenOpeningContext:o}:{},...s?{requiredHiddenLines:s}:{},"),
  },
  {
    key: "postNav",
    defaultFile: postNavDefault,
    imports: [],
    match: (source) =>
      source.includes("let i={...t,createConversationParams:t.inlineCreateConversationParams,") &&
      source.includes("let{prompt:t,rawPrompt:n,humanTypedText:i,artifactViewContext:a,"),
  },
  {
    key: "restCompletion",
    defaultFile: restCompletionDefault,
    imports: [],
    match: (source) =>
      source.includes("hiddenContext:e.pluginChipLine!==void 0&&t.appends&&t.serverReadsHiddenContext()?[e.pluginChipLine]:void 0,") &&
      source.includes("function K_(e,t){"),
  },
];

const coreRules = [
  {
    key: "serializer",
    file: serializerDefault,
    name: "capture-original-serializer-spans",
    before: 'var nh=e=>{let t="",n=0,r="",i="",a=(e,o=0,s=!1)=>{',
    after: 'var nh=(e,claudexReferences)=>{let t="",n=0,r="",i="",a=(e,o=0,s=!1)=>{',
  },
  {
    key: "serializer",
    file: serializerDefault,
    name: "record-only-skill-chip-nodes",
    before:
      'else if(e.type==="skillChip"){let n=Nm(e.attrs?.skillId)||e.attrs?.skillDisplayName||"";t+=`/${n}`}',
    after: String.raw`else if(e.type==="skillChip"){let n=Nm(e.attrs?.skillId)||e.attrs?.skillDisplayName||"";if(claudexReferences&&n&&e.attrs?.slashRouting!=="host"){const start=t.replaceAll("\u200B","").length,end=start+n.length+1,remote=/^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}):(.+)$/i.exec(n);claudexReferences.push(remote?{kind:"remote",connectorId:remote[1],name:remote[2],start,end}:{kind:"local",name:n,start,end})}t+=` + "`/${n}`}",
  },
  {
    key: "serializer",
    file: serializerDefault,
    name: "account-for-original-trim",
    before:
      'return a(e),t.replaceAll("\\u200B","").replaceAll("\\u00A0"," ").trim()};function rh(e,t){',
    after: String.raw`a(e);t=t.replaceAll("\u200B","").replaceAll("\u00A0"," ");if(claudexReferences?.length){const trim=t.length-t.trimStart().length;for(const ref of claudexReferences){ref.start-=trim;ref.end-=trim}}return t.trim()};function rh(e,t){`,
    append: helper,
  },
  {
    key: "composer",
    file: composerDefault,
    name: "bind-submitted-skill-references",
    before: "_=W4([f.inText,...h.inText],He.shown,Le,K),y=Wf(P,_);",
    after:
      "_=W4([f.inText,...h.inText],He.shown,Le,K),__claudexReferences=claudexSkillReferences(P,_),__claudexSkillLines=claudexSkillContext(__claudexReferences),y=Wf(P,_);",
  },
  {
    key: "composer",
    file: composerDefault,
    name: "existing-chat-and-task",
    before:
      "i=p.onSend({...U0(e,t,N,ae,H),...W0({rider:Oe,paneView:f,blankNotes:h,editorLines:He,pluginChipLine:Ae,stagedFileLine:Ue,__proto__:null})})",
    after:
      "i=p.onSend({...U0(e,t,N,ae,H),...W0({rider:Oe,paneView:f,blankNotes:h,editorLines:He,pluginChipLine:Ae,stagedFileLine:Ue,__proto__:null}),...(__claudexReferences?{skillReferences:__claudexReferences}:{}),...(__claudexSkillLines===void 0?{}:{hiddenContext:[...__claudexSkillLines,...(Oe?.hidden??[])]})})",
  },
  {
    key: "composer",
    file: composerDefault,
    name: "new-local-task",
    before: "p.onSessionCreate({...G0(e,t,N,ae,H),accountGeneration:ce,",
    after:
      "p.onSessionCreate({...G0(e,t,N,ae,H),...(__claudexReferences?{skillReferences:__claudexReferences}:{}),accountGeneration:ce,",
  },
  {
    key: "composer",
    file: composerDefault,
    name: "pass-skill-context-into-new-chat-q0",
    before: "q0(e,N,ae,H,{pluginChipLine:Ae,stagedFileLine:Ue,byPress:l,__proto__:null})",
    after:
      "q0(e,N,ae,H,{pluginChipLine:Ae,stagedFileLine:Ue,byPress:l,claudexSkillLines:__claudexSkillLines,__proto__:null})",
  },
  {
    key: "composer",
    file: composerDefault,
    name: "new-chat",
    before:
      "function q0({composer:e,telemetry:t},n,r,{prompt:i,files:a,attachments:o},{pluginChipLine:s,stagedFileLine:c,byPress:l}){return{prompt:i,attachments:o,files:a,syncSources:e.syncSources,continuedChats:n.continuedChats,...n.isAllDictated?{input_mode:\"speech_input\"}:{},...r.notTyped?{promptNotTyped:!0}:{},...r.prefilled?{prefilled:!0}:{},typedWords:n.enteredByPerson,...t.reportsHubCreate&&(c!==void 0||s!==null)?{hiddenOpeningContext:[...c===void 0?[]:[c],...s===null?[]:[s]]}:{},...s===null?{}:{pluginChipLine:s},ownWords:r.ownWords,pressedNotDirect:l}}",
    after:
      "function q0({composer:e,telemetry:t},n,r,{prompt:i,files:a,attachments:o},{pluginChipLine:s,stagedFileLine:c,byPress:l,claudexSkillLines:__claudexSkillLines}){return{prompt:i,attachments:o,files:a,syncSources:e.syncSources,continuedChats:n.continuedChats,...n.isAllDictated?{input_mode:\"speech_input\"}:{},...r.notTyped?{promptNotTyped:!0}:{},...r.prefilled?{prefilled:!0}:{},typedWords:n.enteredByPerson,...(__claudexSkillLines?{claudexSkillLines:__claudexSkillLines}:{}),...(__claudexSkillLines||t.reportsHubCreate&&(c!==void 0||s!==null))?{hiddenOpeningContext:[...(__claudexSkillLines??[]),...(t.reportsHubCreate&&c!==void 0?[c]:[]),...(t.reportsHubCreate&&s!==null?[s]:[])]}:{},...s===null?{}:{pluginChipLine:s},ownWords:r.ownWords,pressedNotDirect:l}}",
  },
  {
    key: "newChatOpts",
    file: newChatOptsDefault,
    name: "retain-skill-context-in-new-chat-options",
    before: "hiddenOpeningContext:o,requiredHiddenLines:s,",
    after: "hiddenOpeningContext:o,claudexSkillLines:__claudexSkillLines,requiredHiddenLines:s,",
  },
  {
    key: "newChatOpts",
    file: newChatOptsDefault,
    name: "retain-skill-context-in-new-chat-creation",
    before: "...o?{hiddenOpeningContext:o}:{},",
    after:
      "...o?{hiddenOpeningContext:o}:{},...(__claudexSkillLines?{claudexSkillLines:__claudexSkillLines}:{}),",
  },
  {
    key: "postNav",
    file: postNavDefault,
    name: "retain-skill-context-in-post-navigation-send",
    before: "let i={...t,createConversationParams:t.inlineCreateConversationParams,",
    after:
      "let i={...t,hiddenContext:t.claudexSkillLines??t.hiddenContext,createConversationParams:t.inlineCreateConversationParams,",
  },
  {
    key: "restCompletion",
    file: restCompletionDefault,
    name: "keep-original-rest-context",
    before:
      "hiddenContext:e.pluginChipLine!==void 0&&t.appends&&t.serverReadsHiddenContext()?[e.pluginChipLine]:void 0,",
    after:
      'hiddenContext:((__claudexCtx)=>__claudexCtx.length?__claudexCtx:void 0)([...(e.hiddenContext?.filter(line=>line.startsWith("claudex-skill-references-v1:"))??[]),...(e.pluginChipLine!==void 0&&t.appends&&t.serverReadsHiddenContext()?[e.pluginChipLine]:[])]),',
  },
];

// Merge specs by key (postNav and sharedConv target the same chunk ca2ef848d; apply both rule sets cleanly)
const allSpecs = [...coreChunkSpecs, ...nativeSkillChunkSpecs];
const allRules = [...coreRules, ...nativeSkillRules];

function assertMutableDir(dir) {
  const real = fs.realpathSync(dir);
  const parts = real.split(path.sep);
  if (
    parts.some(
      (part) =>
        part === ".restore" ||
        part === "claude-frontend-4.4212.0" ||
        part === "official-18.35363.2",
    )
  ) {
    throw Error("Recovered sources are immutable");
  }
  return real;
}

function isChunkIndex(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    (typeof value.entries === "function" || value.map instanceof Map)
  );
}

function loadEntries(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = assertMutableDir(dirOrIndex);
    const map = new Map();
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const full = path.join(dir, file);
      if (fs.lstatSync(full).isFile()) map.set(file, fs.readFileSync(full, "utf8"));
    }
    return { dir, index: null, map };
  }
  if (dirOrIndex instanceof Map) {
    return { dir: null, index: dirOrIndex, map: dirOrIndex };
  }
  if (isChunkIndex(dirOrIndex)) {
    const dir =
      typeof dirOrIndex.dir === "string" && dirOrIndex.dir.length > 0
        ? assertMutableDir(dirOrIndex.dir)
        : null;
    const map =
      dirOrIndex.map instanceof Map
        ? dirOrIndex.map
        : new Map(dirOrIndex.entries());
    return { dir, index: dirOrIndex, map };
  }
  throw Error("Expected directory path or ChunkIndex");
}

function matchingSpecs(file, source) {
  const matched = [];
  for (const spec of allSpecs) {
    if (spec.match(source)) matched.push(spec);
  }
  if (matched.length > 0) return matched;
  for (const spec of allSpecs) {
    if (spec.defaultFile === file) matched.push(spec);
  }
  return matched;
}

export function deriveOfficialUiHostSkillInvocationModule(
  file,
  source,
  resolvedFiles = null,
) {
  const specs = matchingSpecs(file, source);
  if (specs.length === 0) return source;
  const keys = new Set(specs.map((spec) => spec.key));
  const importsNeeded = new Set();
  for (const spec of specs) {
    for (const sym of spec.imports ?? []) importsNeeded.add(sym);
  }

  let output = source;
  for (const rule of allRules) {
    if (!keys.has(rule.key)) continue;
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error("Original skill invocation anchor mismatch: " + rule.name);
    }
    output =
      output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
    if (rule.append) output += rule.append;
  }

  if (importsNeeded.size > 0) {
    const serializerFile = resolvedFiles?.serializer ?? serializerDefault;
    output =
      `import { ${[...importsNeeded].join(", ")} } from "./${serializerFile}";\n` +
      output;
  }
  return output;
}

export function applyOfficialUiHostSkillInvocation(dirOrIndex) {
  const { dir, index, map } = loadEntries(dirOrIndex);
  const resolved = {};
  const fileToKeys = new Map();

  for (const spec of allSpecs) {
    const matches = [];
    for (const [file, source] of map.entries()) {
      if (spec.match(source)) matches.push(file);
    }
    if (matches.length !== 1) {
      throw Error(
        `Skill invocation chunk "${spec.key}" expected 1 match, found ${matches.length}: ${matches.join(", ")}`,
      );
    }
    const file = matches[0];
    resolved[spec.key] = file;
    if (!fileToKeys.has(file)) fileToKeys.set(file, []);
    fileToKeys.get(file).push(spec.key);
  }

  for (const file of fileToKeys.keys()) {
    const next = deriveOfficialUiHostSkillInvocationModule(
      file,
      map.get(file),
      resolved,
    );
    if (index && typeof index.set === "function") index.set(file, next);
    if (dir) fs.writeFileSync(path.join(dir, file), next);
  }

  return hostSkillInvocationRevision;
}

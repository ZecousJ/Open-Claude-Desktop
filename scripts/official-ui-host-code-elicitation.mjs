import fs from "node:fs";
import path from "node:path";

export const hostCodeElicitationRevision = "local-code-mcp-elicitation-v6";

const defaultFiles = {
  recents: "cbd6c85c8-C48Y_H6u.js",
  codePermProjection: "shared-38--NyDmH_f.js",
  codeNativeReply: "c5da7eb42-DzKBD6rO.js",
  codeIpcDecision: "c6b8adeaf-BJMzU8Oz.js",
  coworkPermProjection: "shared-22-C1otpUHd.js",
  elicitationForms: "cc32965c2-B56T5nEv.js",
  planMenu: "c73f45bc3-CZmezWKW.js",
  coworkCards: "ca44d5dae-DMXGWBW1.js",
};

const chunkSpecs = {
  recents: {
    label: "code-elicitation-recents",
    includes: [
      "served recents search: a later page came back short",
      "n=ht.filter(t),r=new Map(ht.map(Eh));",
    ],
  },
  codePermProjection: {
    label: "code-elicitation-perm-projection",
    includes: [
      "function dS(e,t){let n=Ta(t.input);return{sessionId:e,requestId:t.requestId,toolUseId:t.requestId,cliToolUseId:t.cliToolUseId,connectorCall:t.connectorCall,",
      'toolName:t.toolName,input:n,transport:"ipc",',
    ],
  },
  codeNativeReply: {
    label: "code-elicitation-native-reply",
    includes: [
      'o.setRequestStatus(t,n,"resolving");let u=e.respondToToolPermission(n,l,i);return o.resolveRequest(t,n,l,i),',
    ],
  },
  codeIpcDecision: {
    label: "code-elicitation-ipc-decision",
    includes: [
      "D.isElicitation===!0?{_formResult:ma(e,i?.formResult)}:",
    ],
  },
  coworkPermProjection: {
    label: "code-elicitation-cowork-perm-projection",
    includes: [
      'function oO(e){return{sessionId:e.sessionId,requestId:e.requestId,toolUseId:e.requestId,toolName:e.toolName,input:e.input,status:"pending",transport:"ipc",suggestions:e.suppressAlwaysAllowRule===!0?void 0:e.suggestions,',
    ],
  },
  elicitationForms: {
    label: "code-elicitation-forms",
    includes: [
      'data-testid":"epitaxy-elicitation-form"',
      'data-testid":"epitaxy-elicitation-link"',
      "return G2($,82,d(fm,{queueDepth:o,onKeyDown:zb,className:L,children:w(he,V,Ee)}))",
    ],
  },
  planMenu: {
    label: "code-elicitation-plan-menu",
    includes: [
      'c=xv(I||R||m.has("plan"),{pane:"plan",icon:Xa.plan,label:s.formatMessage({defaultMessage:"Plan",id:"/7CA0viezG"}),checked:m.has("plan"),checkedRole:"checkbox",onSelect:o})',
    ],
  },
  coworkCards: {
    label: "code-elicitation-cowork-cards",
    includes: [
      "function zC(e){let $=J9(476),{toolPermissionRequests:t,onToolDecision:n,",
      "if(e.connectAsk!==void 0)return d(Fm,",
    ],
  },
};

export const hostCodeElicitationFiles = Object.values(defaultFiles);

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
      `Native Code elicitation semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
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

function replaceOnce(source, before, after, label) {
  if (source.split(before).length !== 2) {
    throw Error("Native Code elicitation anchor mismatch: " + label);
  }
  return source.replace(before, () => after);
}

function transformRole(role, file, source, resolvedFormsFile) {
  if (role === "recents") {
    source = replaceOnce(
      source,
      "F=Ue(),L=vt(),",
      'F=Ue()||!!(window.__claudexOfficialAccountContext??window["claude.web"]),L=vt(),',
      file + "/recents-host-enable",
    );
    source = replaceOnce(
      source,
      "n=ht.filter(t),r=new Map(ht.map(Eh));",
      'servedCowork=new Set(q.rows.filter(row=>row.ref.kind==="cowork").map(row=>row.ref.id)),n=ht.filter(row=>t(row)&&!servedCowork.has(row.ref.id)),r=new Map(ht.map(Eh));',
      file + "/recents-dedupe-cowork",
    );
    return source;
  }
  if (role === "codePermProjection") {
    const anchor =
      'toolName:t.toolName,input:n,transport:"ipc",';
    return replaceOnce(
      source,
      anchor,
      `${anchor}...(t.isElicitation===!0?{isElicitation:!0,elicitationServerName:t.toolName,elicitationForm:t.elicitationForm,elicitationLink:t.elicitationLink}:{}),`,
      file + "/code-perm-projection",
    );
  }
  if (role === "codeNativeReply") {
    const anchor =
      'o.setRequestStatus(t,n,"resolving");let u=e.respondToToolPermission(n,l,i);return o.resolveRequest(t,n,l,i),';
    return replaceOnce(
      source,
      anchor,
      's?.isElicitation!==!0&&o.setRequestStatus(t,n,"resolving");let u=e.respondToToolPermission(n,l,i);return s?.isElicitation!==!0&&o.resolveRequest(t,n,l,i),',
      file + "/code-native-reply",
    );
  }
  if (role === "codeIpcDecision") {
    const anchor = "D.isElicitation===!0?{_formResult:ma(e,i?.formResult)}:";
    return replaceOnce(
      source,
      anchor,
      "D.isElicitation===!0?(D.elicitationForm!==void 0||D.elicitationLink!==void 0?ma(e,i?.formResult):{_formResult:ma(e,i?.formResult)}):",
      file + "/code-ipc-decision",
    );
  }
  if (role === "coworkPermProjection") {
    const anchor =
      'transport:"ipc",suggestions:e.suppressAlwaysAllowRule===!0?void 0:e.suggestions,';
    return replaceOnce(
      source,
      anchor,
      'transport:"ipc",...(e.isElicitation===!0?{isElicitation:!0,elicitationServerName:e.toolName,elicitationForm:e.elicitationForm,elicitationLink:e.elicitationLink}:{}),suggestions:e.suppressAlwaysAllowRule===!0?void 0:e.suggestions,',
      file + "/cowork-perm-projection",
    );
  }
  if (role === "elicitationForms") {
    const exportAnchor = "export{HL as t,";
    source = replaceOnce(
      source,
      exportAnchor,
      "export{HL as t,Bb as claudexElicitationForm,Ub as claudexElicitationLink,",
      file + "/elicitation-forms-export",
    );
    const returnAnchor =
      "return G2($,82,d(fm,{queueDepth:o,onKeyDown:zb,className:L,children:w(he,V,Ee)}))";
    const approvalShortcut = `const approval=j.properties?.decision;const choices=approval?.enum;const onceOnly=choices?.length===1&&choices[0]==="once";const website=choices?.length===2&&choices[0]==="once"&&choices[1]==="always"&&approval.enumNames?.[1]==="Always allow for this website";if(r.fieldNames.length===1&&r.fieldNames[0]==="decision"&&approval?.type==="string"&&(onceOnly||website)){const name=approval.enumNames?.[0]??"Allow once";const label=name==="Run workflow"&&s.locale.startsWith("zh")?"运行工作流":name==="Allow once"?s.formatMessage({defaultMessage:"Allow once",id:"O2tb5K"}):name==="Allow"?s.formatMessage({defaultMessage:"Allow",id:"y/bmsG8rnv"}):name;const button=(decision,text,variant)=>b(me,{type:"button",variant,busy:xe,disabled:Se,onClick:()=>ne({action:"accept",content:{decision}}),children:text});const allow=button("once",label,"primary");const always=website&&button("always",s.formatMessage({defaultMessage:"Always allow for this website",id:"IqIbyB"}),"secondary");return d(fm,{queueDepth:o,onKeyDown:zb,className:L,children:w(C(dm,R,w(de,z)),d("div",{className:ge,children:w(be,always,b(Vo,{armKey:t,children:allow}))}))});}${returnAnchor}`;
    source = replaceOnce(
      source,
      returnAnchor,
      approvalShortcut,
      file + "/elicitation-approval-shortcut",
    );
    return source;
  }
  if (role === "planMenu") {
    const anchor =
      'c=xv(I||R||m.has("plan"),{pane:"plan",icon:Xa.plan,label:s.formatMessage({defaultMessage:"Plan",id:"/7CA0viezG"}),checked:m.has("plan"),checkedRole:"checkbox",onSelect:o})';
    return replaceOnce(source, anchor, "c=[]", file + "/remove-plan-menu-item");
  }
  if (role === "coworkCards") {
    const vendorFrame =
      source.match(/from"\.\/(vendor-frame-[^"]+\.js)"/)?.[1] ??
      "vendor-frame-Dj8s_jIO.js";
    const lazyHeader = `import{hs as __claudexLazy,ss as __claudexSuspense}from"./${vendorFrame}";const claudexElicitationForm=__claudexLazy(()=>import("./${resolvedFormsFile}").then(m=>({default:m.claudexElicitationForm})));const claudexElicitationLink=__claudexLazy(()=>import("./${resolvedFormsFile}").then(m=>({default:m.claudexElicitationLink})));\n`;
    source = lazyHeader + source;
    source = replaceOnce(
      source,
      "Yr=N0($,238,0)||($[238]=new Set),Xr=c(Yr),Zr=N2($,239,Jr,K,",
      "claudexRespond=n,Yr=N0($,238,0)||($[238]=new Set),Xr=c(Yr),Zr=N2($,239,Jr,K,",
      file + "/capture-cowork-respond",
    );
    const connectAskAnchor = "if(e.connectAsk!==void 0)return d(Fm,";
    const elicitationRender = `if(e.transport==="ipc"&&e.isElicitation===!0&&(e.elicitationForm!==void 0||e.elicitationLink!==void 0)){const ask=e.elicitationForm??e.elicitationLink;const component=e.elicitationForm!==void 0?claudexElicitationForm:claudexElicitationLink;const decide=(decision,_input,details)=>{if(!claudexRespond||!details?.formResult)return;return Promise.resolve().then(()=>claudexRespond(e.toolUseId,e.toolUseId,details.formResult,decision)).then(()=>details.onAnswered?.(!0),()=>details.onAnswered?.(!1))};return d(__claudexSuspense,{fallback:null,children:d(component,{armKey:e.toolUseId,serverName:e.toolName,ask,decide})},e.toolUseId);}${connectAskAnchor}`;
    source = replaceOnce(
      source,
      connectAskAnchor,
      elicitationRender,
      file + "/render-cowork-elicitation",
    );
    return source;
  }
  return source;
}

export function deriveOfficialUiHostCodeElicitationModule(file, source) {
  for (const [role, spec] of Object.entries(chunkSpecs)) {
    if (matchesSpec(source, spec)) {
      return transformRole(role, file, source, defaultFiles.elicitationForms);
    }
  }
  return source;
}

export function applyOfficialUiHostCodeElicitation(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = {};
  for (const [role, spec] of Object.entries(chunkSpecs)) {
    resolved[role] = findUniqueChunk(index, spec);
  }
  const formsFile = resolved.elicitationForms.file;
  for (const [role, entry] of Object.entries(resolved)) {
    const current = index.get(entry.file);
    const output = transformRole(role, entry.file, current, formsFile);
    writeChunk(index, entry.file, output);
  }
  return { revision: hostCodeElicitationRevision };
}

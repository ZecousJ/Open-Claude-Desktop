import fs from "node:fs";
import path from "node:path";

const storeDefault = "shared-32-E3MluA75.js";
const composerDefault = "shared-45-kbnHPesJ.js";
const codeMenuDefault = "c57bb7d88-JVf04Br4.js";
const codeStartDefault = "cd96f2f13-5LkiueD2.js";
const coworkMenuDefault = "cb44b8460-Dh5QeHnB.js";
const coworkSessionDefault = "cb1e253a0-TeMXr2JL.js";
const sessionToolsDefault = "c922f3f02-ByAVX4mw.js";
const coworkApiDefault = "shared-25-BAC41CMj.js";

export const sessionKnowledgeRevision = "session-knowledge-v5";

export const sessionKnowledgeFiles = [
  storeDefault,
  composerDefault,
  codeMenuDefault,
  codeStartDefault,
  coworkMenuDefault,
  coworkSessionDefault,
  coworkApiDefault,
  sessionToolsDefault,
];

const chunkSpecs = [
  {
    key: "store",
    defaultFile: storeDefault,
    match: (source) =>
      source.includes("function hG(e,t){return e.length>0&&e.every(e=>zs(t,e))}") &&
      source.includes("function gG(e,t){let n=Object.entries(t??{}).filter(({1:e})=>!e);"),
  },
  {
    key: "composer",
    defaultFile: composerDefault,
    match: (source) =>
      source.includes("x_(n.sessionId,We,G,d,n.sentBridgeToolsKey),") &&
      source.includes("enabledMcpTools:V?void 0:e.enabledMcpTools??N,") &&
      source.includes("let J=ce||le?null:zT(c),"),
  },
  {
    key: "codeMenu",
    defaultFile: codeMenuDefault,
    match: (source) =>
      source.includes("?.withheldConnectorHosts:void 0") &&
      source.includes("Object.keys(o).length>0&&ce({enabled_mcp_tools:o})") &&
      source.includes("function ia(e,t,n,r,i,a,o,c,u){"),
  },
  {
    key: "codeStart",
    defaultFile: codeStartDefault,
    match: (source) =>
      source.includes("async function dqe(e,{prewarmTaken:n,") &&
      source.includes("async function aqe(e,{warmCloud:n,") &&
      source.includes('if(U)return n.discard("mismatch","attachments"),null;'),
  },
  {
    key: "coworkMenu",
    defaultFile: coworkMenuDefault,
    match: (source) =>
      source.includes("function Ai(e){let $=J9(61),") &&
      source.includes('t.localId==="ant.dir.ant.anthropic.filesystem"') &&
      source.includes("storeEnabledMcpTools:y}=Hn()"),
  },
  {
    key: "coworkSession",
    defaultFile: coworkSessionDefault,
    match: (source) =>
      source.includes("{events:z,streaming:ee,session:B,error:V,headSeq:H,olderCursor:ne}=R,") &&
      source.includes("D(()=>{G.current=H,!(!_||H<=0)&&("),
  },
  {
    key: "sessionTools",
    defaultFile: sessionToolsDefault,
    match: source => source.includes("f.getState().updateSessionEnabledMcpTools(r,T,g)") && source.includes("function x(){let $=J9(5),"),
  },
  {
    key: "coworkApi",
    defaultFile: coworkApiDefault,
    match: (source) =>
      source.includes("model:r.config?.model??void 0,permissionMode:") &&
      source.includes("rawConnectionStatus:r.connection_status??void 0,"),
  },
];

function makeKnowledgeImport(storeFile) {
  return `import { __claudexKnowledgeChoice, __claudexKnowledgeStore, __claudexKnowledgeUuid, __claudexKnowledgeDraftTools } from "./${storeFile}";\n`;
}

const ruleSets = {
  store: [
    [
      "function hG(e,t){return e.length>0&&e.every(e=>zs(t,e))}function gG(e,t){let n=Object.entries(t??{}).filter(({1:e})=>!e);return n.length===0?e:{...e,...Object.fromEntries(n)}}",
      `export const __claudexKnowledgeUuid="249127a3-bfaf-41c8-8d23-2992099f8949";
export const __claudexKnowledgeStore=xd(set=>({choices:{},write(account,mode,session,choice){if(!account)return;const key=JSON.stringify([account,mode,session??null]);set(state=>({choices:{...state.choices,[key]:choice}}));}}));
export function __claudexKnowledgeChoice(state,account,mode,session){return state.choices[JSON.stringify([account,mode,session??null])];}
export function __claudexKnowledgeDraftTools(choice,tools){if(choice!==!0)return tools;const prefix=__claudexKnowledgeUuid+":";return{...tools,[prefix+"rag_search"]:!0,[prefix+"rag_read"]:!0};}
function __claudexKnowledgeToolKey(key){return key===__claudexKnowledgeUuid+":rag_search"||key===__claudexKnowledgeUuid+":rag_read";}
function hG(e,t){return e.length>0&&e.every(e=>!__claudexKnowledgeToolKey(e)&&zs(t,e))}
function gG(e,t){let n=Object.entries(t??{}).filter(([key,enabled])=>!enabled&&(!__claudexKnowledgeToolKey(key)||e?.[key]===void 0));return n.length===0?e:{...e,...Object.fromEntries(n)}}`,
    ],
  ],
  composer: [
    [
      "R=e.tClick??performance.now();P&&Tk();",
      `R=e.tClick??performance.now();const __claudexHostedKnowledgeAccount=window.__claudexOfficialAccountContext?.accountUuid;const __claudexRequestedKnowledge=e.message===void 0?void 0:__claudexKnowledgeChoice(__claudexKnowledgeStore.getState(),__claudexHostedKnowledgeAccount,"cowork",null);P&&Tk();`,
    ],
    [
      "G=ie?void 0:Lk(g),",
      "G=__claudexRequestedKnowledge===!0?{...(ie?void 0:Lk(g)),knowledge_huaner_tech:!0}:ie?void 0:Lk(g),",
    ],
    [
      "let J=ce||le?null:zT(c),",
      "let J=ce||le||__claudexRequestedKnowledge===!0?null:zT(c),",
    ],
    [
      "x_(n.sessionId,We,G,d,n.sentBridgeToolsKey),",
      '(__claudexRequestedKnowledge===!0&&__claudexKnowledgeStore.getState().write(__claudexHostedKnowledgeAccount,"cowork",null,void 0),x_(n.sessionId,We,G,d,n.sentBridgeToolsKey)),',
    ],
    [
      "enabledMcpTools:V?void 0:e.enabledMcpTools??N,",
      'enabledMcpTools:V?void 0:__claudexKnowledgeDraftTools(e.scheduledTaskId?void 0:__claudexKnowledgeChoice(__claudexKnowledgeStore.getState(),i.account?.uuid,"cowork",null),e.enabledMcpTools??N),',
    ],
    [
      "if(Xv(),fe?.sessionId){if(!E&&!V&&!e.branchSession&&Cm(fe.sessionId),",
      'if(Xv(),fe?.sessionId){if(!e.scheduledTaskId)__claudexKnowledgeStore.getState().write(i.account?.uuid,"cowork",null,void 0);if(!E&&!V&&!e.branchSession&&Cm(fe.sessionId),',
    ],
  ],
  codeMenu: [
    [
      "function ia(e,t,n,r,i,a,o,c,u){let $=J9(304),",
      "function ia(e,t,n,r,i,a,o,c,u){let $=J9(307),",
    ],
    [
      "{account:oe}=me(),k=oe?.settings?.enabled_mcp_tools,",
      '{account:oe}=me(),k=oe?.settings?.enabled_mcp_tools,__claudexKnowledgeDraft=__claudexKnowledgeStore(state=>__claudexKnowledgeChoice(state,oe?.uuid,"code",null)),',
    ],
    [
      'Ge=!!(J1($,20,n)?K1($,20,n,n&&n.type!=="local"&&le(n.id)):$[21]),',
      '__claudexCodeSessionId=n?.id,__claudexKnowledgeOnSession=zt(state=>n?.type==="local"?state.sessions.find(session=>session.sessionId===n.id)?.claudexKnowledgeEnabled:void 0),Ge=!!(J1($,20,n)?K1($,20,n,n&&n.type!=="local"&&le(n.id)):$[21]),',
    ],
    [
      "Ft=N5($,36,oe?.uuid,k,Ge,ce,M,N,n,qe,(e,t,r)=>{let i={};",
      'Ft=N5($,36,oe?.uuid,k,Ge,ce,M,N,n,qe,(e,t,r)=>{if(e.uuid===__claudexKnowledgeUuid&&!n){__claudexKnowledgeStore.getState().write(oe?.uuid,"code",null,r);return;}let i={};',
    ],
    [
      "Object.keys(o).length>0&&ce({enabled_mcp_tools:o}),",
      "e.uuid!==__claudexKnowledgeUuid&&Object.keys(o).length>0&&ce({enabled_mcp_tools:o}),",
    ],
    [
      "if(J2($,47,Mt,ct)||J1($,49,P.isEnabled)||$[303]!==__claudexDisabledMcp||J5($,50,P.toggle,",
      "if(J2($,47,Mt,ct)||J1($,49,P.isEnabled)||$[303]!==__claudexDisabledMcp||$[304]!==__claudexKnowledgeDraft||$[305]!==__claudexKnowledgeOnSession||J5($,50,P.toggle,",
    ],
    [
      "let f=Ke(e)??(!__claudexDisabledMcp?.connectors.includes(e.uuid)&&Fe(e,__claudexDisabledMcp?d.filter(key=>!__claudexDisabledMcp.tools.includes(key)):d,k,!1)),",
      "let f=e.uuid===__claudexKnowledgeUuid?(__claudexCodeSessionId?(Ke(e)??__claudexKnowledgeOnSession)===!0:__claudexKnowledgeDraft===!0):Ke(e)??(!__claudexDisabledMcp?.connectors.includes(e.uuid)&&Fe(e,__claudexDisabledMcp?d.filter(key=>!__claudexDisabledMcp.tools.includes(key)):d,k,!1)),",
    ],
    [
      "K1($,47,Mt,ct),$[49]=P.isEnabled,$[303]=__claudexDisabledMcp,",
      "K1($,47,Mt,ct),$[49]=P.isEnabled,$[303]=__claudexDisabledMcp,$[304]=__claudexKnowledgeDraft,$[305]=__claudexKnowledgeOnSession,",
    ],
  ],
  codeStart: [
    [
      "let oe=performance.now(),se={enabledMcpTools:z,enabledExtensionIds:B,ensureToolsReady:V},",
      'const __claudexOpeningAccount=M?.uuid,__claudexKnowledgeDraft=__claudexKnowledgeChoice(__claudexKnowledgeStore.getState(),__claudexOpeningAccount,"code",null);let oe=performance.now(),se={enabledMcpTools:__claudexKnowledgeDraftTools(__claudexKnowledgeDraft,z),enabledExtensionIds:B,ensureToolsReady:V},',
    ],
    [
      "enabledMcpTools:he.enabledMcpTools,attachments:D,",
      "enabledMcpTools:__claudexKnowledgeDraftTools(__claudexKnowledgeDraft,he.enabledMcpTools),attachments:D,",
    ],
    [
      "A!==void 0&&jB(Ee,A),cve(Ee,e.cwd),",
      '(__claudexKnowledgeStore.getState().write(__claudexOpeningAccount,"code",null,void 0),A!==void 0&&jB(Ee,A),cve(Ee,e.cwd)),',
    ],
    [
      "{updateSession:m,queryClient:h,setPermissionMode:g,transportFor:_,diffReach:v,classifierSummaryEnv:y,",
      "{account:__claudexAccount,enabledMcpTools:__claudexMcpTools,enabledExtensionIds:__claudexExtIds,ensureToolsReady:__claudexEnsureTools,updateSession:m,queryClient:h,setPermissionMode:g,transportFor:_,diffReach:v,classifierSummaryEnv:y,",
    ],
    [
      "te=!1,ne={...zQ(e,u,v,d?.id,f),firstMessageKeepalive:!0,",
      'te=!1,__claudexCloudOpeningAccount=__claudexAccount?.uuid,__claudexCloudKnowledgeDraft=__claudexKnowledgeChoice(__claudexKnowledgeStore.getState(),__claudexCloudOpeningAccount,"code",null),__claudexCloudKnowledge=__claudexCloudKnowledgeDraft===!0?(await Ex({enabledMcpTools:__claudexKnowledgeDraftTools(!0,__claudexMcpTools),enabledExtensionIds:__claudexExtIds,ensureToolsReady:__claudexEnsureTools})).remoteMcpServers.find(server=>server.uuid===__claudexKnowledgeUuid):void 0,ne={...zQ(e,u,v,d?.id,f),...(__claudexCloudKnowledge?.url&&{mcpConfig:{mcpServers:{[__claudexCloudKnowledge.uuid]:{type:"http",url:__claudexCloudKnowledge.url,headers:{"X-MCP-Server-ID":__claudexCloudKnowledge.uuid}}}}}),firstMessageKeepalive:!0,',
    ],
    [
      'se=async()=>{if(!n)return null;if(U)return n.discard("mismatch","attachments"),null;',
      'se=async()=>{if(!n)return null;if(__claudexCloudKnowledge)return n.discard("mismatch","connectors"),null;if(U)return n.discard("mismatch","attachments"),null;',
    ],
    [
      'if(W||H.discarded()||te)throw t(Error(`[spawn-cancelled] ${ue.id} discarded before its first message`),[""," "," discarded before its first message"],"partial");',
      'if(W||H.discarded()||te)throw t(Error(`[spawn-cancelled] ${ue.id} discarded before its first message`),[""," "," discarded before its first message"],"partial");__claudexKnowledgeStore.getState().write(__claudexCloudOpeningAccount,"code",null,void 0);',
    ],
  ],
  sessionTools: [
    [
      "function x(){let $=J9(5),",
      `export async function __claudexSaveCoworkConnector(id,server,toolKeys,enabled){
  const result = await window["claude.web"].LocalAgentModeSessions.setMcpServers(id, [
    { uuid: server.uuid, type: "remote", url: server.url, toolKeys, enabled }
  ]);
  if (result?.enabledMcpTools) f.getState().setSessionEnabledMcpTools(id, result.enabledMcpTools);
}
function x(){let $=J9(5),`,
    ],
  ],
  coworkMenu: [
    [
      "function Ai(e){let $=J9(61),",
      "const __claudexUseConnectorSaveError=he;function Ai(e){let $=J9(67),",
    ],
    [
      "{isLocalAgentRoute:s,isAgentMode:c}=Ke(),",
      "{isLocalAgentRoute:s,isAgentMode:c,isAgentNewRoute:__claudexKnowledgeNew,isRemoteCoworkSession:__claudexKnowledgeRemote,localSessionId:__claudexKnowledgeLocalId}=Ke(),",
    ],
    [
      '{account:O}=E(),k=Ze("enabled_mcp_tools"),',
      '{account:O,activeOrganization:__claudexKnowledgeOrg}=E(),__claudexReportSaveError=__claudexUseConnectorSaveError(),__claudexKnowledgeAccountUuid=O?.uuid,__claudexHostedCowork=!!__claudexKnowledgeAccountUuid&&window.__claudexOfficialAccountContext?.accountUuid===__claudexKnowledgeAccountUuid&&__claudexKnowledgeRemote,__claudexKnowledgeSessionId=__claudexHostedCowork?o?.sessionId??__claudexKnowledgeLocalId??v:void 0,__claudexKnowledgeChoiceVal=__claudexKnowledgeStore(state=>__claudexKnowledgeChoice(state,__claudexKnowledgeAccountUuid,"cowork",__claudexKnowledgeSessionId)),k=Ze("enabled_mcp_tools"),',
    ],
    [
      "if(J4($,14,A,N,B,M)||",
      "if(J5($,61,__claudexKnowledgeChoiceVal,__claudexKnowledgeSessionId,__claudexKnowledgeAccountUuid,__claudexKnowledgeNew,__claudexHostedCowork,__claudexReportSaveError)||J4($,14,A,N,B,M)||",
    ],
    [
      "K3($,14,A,N,B,M),",
      "K5($,61,__claudexKnowledgeChoiceVal,__claudexKnowledgeSessionId,__claudexKnowledgeAccountUuid,__claudexKnowledgeNew,__claudexHostedCowork,__claudexReportSaveError),K3($,14,A,N,B,M),",
    ],
    [
      "let V=ee(t,F,z,!1),",
      "const __claudexManaged=t.uuid===__claudexKnowledgeUuid,__claudexManagedCowork=__claudexManaged&&(c||__claudexKnowledgeNew||__claudexKnowledgeRemote);let V=__claudexManagedCowork&&(__claudexKnowledgeNew||__claudexHostedCowork)?__claudexKnowledgeChoiceVal===!0:ee(t,F,z,!1),",
    ],
    [
      "onAction:()=>{if(w||G||X)return;let e=!V,n=!1,r=Wn(t.uuid),i=K(er(y,e,O),e,t.url,{onConversationSaved:()=>n=!0});",
      `onAction:()=>{
  if(w||G||X)return;
  let e=!V;
  const saveFailed=error=>e
    ? __claudexReportSaveError(error,{source:"connector_menu",messageForLogging:"Could not enable connector."})
    : ie({name:l,savedInChat:!1,inProject:P,error});
  if(s&&v&&!x&&t.type==="remote"){
    const save=()=>__claudexSaveCoworkConnector(v,t,F,e);
    return (__claudexManaged?save():K(er(y,e,O),e,t.url).then(save)).catch(saveFailed);
  }
  if(__claudexManagedCowork&&__claudexKnowledgeNew){
    __claudexKnowledgeStore.getState().write(__claudexKnowledgeAccountUuid,"cowork",null,e);
    return;
  }
  if(__claudexManagedCowork&&__claudexHostedCowork&&__claudexKnowledgeSessionId&&__claudexKnowledgeOrg?.uuid){
    return fetch("/api/organizations/"+__claudexKnowledgeOrg.uuid+"/cowork/sessions/"+encodeURIComponent(__claudexKnowledgeSessionId)+"/mcp-servers",{
      method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({builtin_servers:{knowledge_huaner_tech:e}})
    }).then(response=>{
      if(!response.ok)throw Error("Could not save the knowledge base setting (HTTP "+response.status+").");
      __claudexKnowledgeStore.getState().write(__claudexKnowledgeAccountUuid,"cowork",__claudexKnowledgeSessionId,e);
    }).catch(saveFailed);
  }
  let n=!1,r=Wn(t.uuid),i=K(er(y,e,O),e,t.url,{onConversationSaved:()=>n=!0});`,
    ],
  ],
  coworkSession: [
    [
      "{events:z,streaming:ee,session:B,error:V,headSeq:H,olderCursor:ne}=R,",
      "{events:z,streaming:ee,session:B,error:V,headSeq:H,olderCursor:ne}=R,__claudexKnowledgeAccount=window.__claudexOfficialAccountContext?.accountUuid,",
    ],
    [
      "D(()=>{G.current=H,",
      'D(()=>{if(typeof B?.claudexKnowledgeEnabled==="boolean")__claudexKnowledgeStore.getState().write(__claudexKnowledgeAccount,"cowork",n,B.claudexKnowledgeEnabled)},[__claudexKnowledgeAccount,n,B?.claudexKnowledgeEnabled]);D(()=>{G.current=H,',
    ],
  ],
  coworkApi: [
    [
      "model:r.config?.model??void 0,permissionMode:",
      "model:r.config?.model??void 0,claudexKnowledgeEnabled:r.claudex_knowledge_enabled,permissionMode:",
    ],
  ],
};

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

function resolveKey(file, source) {
  for (const spec of chunkSpecs) {
    if (spec.match(source)) return spec.key;
  }
  for (const spec of chunkSpecs) {
    if (spec.defaultFile === file) return spec.key;
  }
  return null;
}

const needsStoreImport = new Set([
  "composer",
  "codeMenu",
  "codeStart",
  "coworkMenu",
  "coworkSession",
]);

export function deriveSessionKnowledge(file, source, resolvedFiles = null) {
  const key = resolveKey(file, source);
  if (!key) return source;
  let output = source;
  for (const [before, after] of ruleSets[key] ?? []) {
    if (output.split(before).length !== 2) {
      throw Error("Session knowledge anchor mismatch: " + file + " (" + key + "): " + before);
    }
    output = output.replace(before, () => after);
  }
  if (key === "coworkMenu") {
    const sessionToolsFile = resolvedFiles?.sessionTools ?? sessionToolsDefault;
    output = `import { __claudexSaveCoworkConnector } from "./${sessionToolsFile}";\n` + output;
  }
  if (needsStoreImport.has(key)) {
    const storeFile = resolvedFiles?.store ?? storeDefault;
    output = makeKnowledgeImport(storeFile) + output;
  }
  return output;
}

export function applySessionKnowledge(dirOrIndex) {
  const { dir, index, map } = loadEntries(dirOrIndex);
  const resolved = {};
  for (const spec of chunkSpecs) {
    const matches = [];
    for (const [file, source] of map.entries()) {
      if (spec.match(source)) matches.push(file);
    }
    if (matches.length !== 1) {
      throw Error(
        `Session knowledge chunk "${spec.key}" expected 1 match, found ${matches.length}: ${matches.join(", ")}`,
      );
    }
    resolved[spec.key] = matches[0];
  }

  for (const spec of chunkSpecs) {
    const file = resolved[spec.key];
    const next = deriveSessionKnowledge(file, map.get(file), resolved);
    if (index && typeof index.set === "function") index.set(file, next);
    if (dir) fs.writeFileSync(path.join(dir, file), next);
  }
  return sessionKnowledgeRevision;
}

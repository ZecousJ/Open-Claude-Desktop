import fs from "node:fs";
import path from "node:path";

const settingsDefault = "c4710d990-BvPbrrOS.js";
const composerDefault = "cd96f2f13-5LkiueD2.js";
const imageSelectionDefault = "c2ef78c45-CUeOt1z_.js";
const layoutDefault = "c03935b01-CS-blGFX.js";
const submissionDefault = "c6b8adeaf-BJMzU8Oz.js";
const localTransportDefault = "c5da7eb42-DzKBD6rO.js";
const transcriptDefault = "c06cf64bb-DitpWflo.js";
const resumeDefault = "c98b40cff-Bsni5IbW.js";
const terminalDefault = "c6bf19e8f-xQr3KEoT.js";
const eventsDefault = "shared-3-BSvr9NdN.js";

function replace(source, before, after, count = 1) {
  if (source.split(before).length !== count + 1) {
    throw Error("The original Code mode submission contract changed: " + before);
  }
  return source.replaceAll(before, after);
}

const chunkSpecs = [
  {
    key: "layout",
    defaultFile: layoutDefault,
    match: (source) =>
      source.includes('setSidePane:(e,t)=>{if(e==="preview"') &&
      source.includes("previewExplains") &&
      source.includes("previewRestored"),
  },
  {
    key: "settings",
    defaultFile: settingsDefault,
    match: (source) =>
      source.includes("a?.disableWorkflows?.value!==!0&&o&&!rr(n)&&(ve||H)&&ye") &&
      source.includes("let An=J2($,133,Tn,ze)?K2($,133,Tn,ze,Tn(ze)?ze:null):$[135],") &&
      source.includes("jc.get(q)??!1"),
  },
  {
    key: "imageSelection",
    defaultFile: imageSelectionDefault,
    match: (source) =>
      source.includes("function Vc({files:e,folders:t},n){if(n.refuseFiles)") &&
      source.includes("isRunning:e.isRunning,turnRunning:e.turnRunning})"),
  },
  {
    key: "submission",
    defaultFile: submissionDefault,
    match: (source) =>
      source.includes('if(t&&(/^\\s*\\/[\\w:-]+(?:\\s|$)/.test(e.text)||!Qp()))return null;'),
  },
  {
    key: "localTransport",
    defaultFile: localTransportDefault,
    match: (source) =>
      source.includes("codeModeOfferHost:e.codeModeOfferHost,isRunning:e.isRunning,turnRunning:e.turnRunning,") &&
      source.includes("c=a||i?!0:!s&&void 0;"),
  },
  {
    key: "transcript",
    defaultFile: transcriptDefault,
    match: (source) =>
      source.includes("armResumedTurn(e){B(e);") &&
      source.includes("G.seedFromTail(e,n.slice(r.firstRow))"),
  },
  {
    key: "resume",
    defaultFile: resumeDefault,
    match: (source) =>
      source.includes('Z.getState().armResumedTurn(s):f===!1&&Z.getState().clearMetaArmedTurn(s)') &&
      source.includes("h(m,l(s,c,f,p,u));"),
  },
  {
    key: "terminal",
    defaultFile: terminalDefault,
    match: (source) =>
      source.includes("function is(e,t,n,r){let i=X.getState();") &&
      source.includes("is(B,V,e.buffered,r.isRemote)"),
  },
  {
    key: "events",
    defaultFile: eventsDefault,
    match: (source) =>
      source.includes('request:{subtype:"apply_flag_settings",settings:{effortLevel:e.effortLevel}}') &&
      source.includes("function L1(e){return e.permissionMode===void 0}"),
  },
  {
    key: "composer",
    defaultFile: composerDefault,
    match: (source) =>
      source.includes('wde(e)&&!Vj(e,t,"plan")&&(OA(e,"plan","auto",qA),e.setSidePane("plan",qA)),e.markPlanAutoOpened(t)') &&
      source.includes("ro=i||Ut||_||s||c,") &&
      source.includes("Ot||await pd();"),
  },
];

export function deriveOfficialCodeImageSelection(source) {
  if (source.includes("function Vc({files:e,folders:t},n){if(n.refuseFiles)")) {
    return replace(
      source,
      "function Vc({files:e,folders:t},n){if(n.refuseFiles)",
      `function Vc({files:e,folders:t},n){e=e.map((file)=>{const aliases={"image/x-png":"image/png","image/jpg":"image/jpeg"};const extensions={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp"};const mime=file.type.startsWith("image/")?aliases[file.type]??file.type:file.name.lastIndexOf(".")>0?extensions[file.name.split(".").pop()?.toLowerCase()]:void 0;return mime&&mime!==file.type&&Dr.includes(mime)?new File([file],file.name,{type:mime,lastModified:file.lastModified}):file;});if(n.refuseFiles)`,
    );
  }
  return replace(
    source,
    "function uQ({ files: e, folders: t }, n) {\n  if (n.refuseFiles)",
    `function uQ({ files: e, folders: t }, n) {
  e = e.map((file) => {
    const aliases = { "image/x-png": "image/png", "image/jpg": "image/jpeg" };
    const extensions = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
    const mime = file.type.startsWith("image/")
      ? aliases[file.type] ?? file.type
      : file.name.lastIndexOf(".") > 0 ? extensions[file.name.split(".").pop()?.toLowerCase()] : void 0;
    return mime && mime !== file.type && hO.includes(mime)
      ? new File([file], file.name, { type: mime, lastModified: file.lastModified })
      : file;
  });
  if (n.refuseFiles)`,
  );
}

function resolveKey(name, source) {
  for (const spec of chunkSpecs) {
    if (spec.match(source)) return spec.key;
  }
  for (const spec of chunkSpecs) {
    if (spec.defaultFile === name) return spec.key;
  }
  return null;
}

export function deriveOfficialCodeModes(name, source, resolvedFiles = null) {
  const key = resolveKey(name, source);
  if (!key) return source;

  if (key === "layout") {
    return replace(
      source,
      'setSidePane:(e,t)=>{if(e==="preview"',
      'setSidePane:(e,t)=>{if(e==="plan")return;if(e==="preview"',
    );
  }

  if (key === "settings") {
    source = replace(
      source,
      "be=J1($,42,ve)||J5($,43,a?.disableWorkflows?.value,H,n,pe,ye,o)?I5($,43,Z1($,42,pe&&a?.disableWorkflows?.value!==!0&&o&&!rr(n)&&(ve||H)&&ye,ve),a?.disableWorkflows?.value,H,n,pe,ye,o):$[49],",
      'be=(J1($,42,ve)||J5($,43,a?.disableWorkflows?.value,H,n,pe,ye,o)?I5($,43,Z1($,42,pe&&a?.disableWorkflows?.value!==!0&&o&&!rr(n)&&(ve||H)&&ye,ve),a?.disableWorkflows?.value,H,n,pe,ye,o):$[49])&&i!=="ssh"&&i!=="wsl",',
    );
    source = replace(
      source,
      "let An=J2($,133,Tn,ze)?K2($,133,Tn,ze,Tn(ze)?ze:null):$[135],",
      'const __claudexStoredDraftModel=!n&&a==="ssh"&&ht!=null&&Be==="default"?null:ze;let An=J2($,133,Tn,__claudexStoredDraftModel)?K2($,133,Tn,__claudexStoredDraftModel,Tn(__claudexStoredDraftModel)?__claudexStoredDraftModel:null):$[135],',
    );
    return source + "\nexport const claudexDraftUltracode = () => jc.get(null) === true;\n";
  }

  if (key === "imageSelection") {
    source = deriveOfficialCodeImageSelection(source);
    return replace(
      source,
      "isRunning:e.isRunning,turnRunning:e.turnRunning})",
      "isRunning:e.isRunning,turnRunning:e.turnRunning,claudexTurnStartedAt:e.claudexTurnStartedAt})",
    );
  }

  if (key === "submission") {
    return replace(
      source,
      'if(t&&(/^\\s*\\/[\\w:-]+(?:\\s|$)/.test(e.text)||!Qp()))return null;',
      'if(t&&(/^\\s*\\/[\\w:-]+(?:\\s|$)/.test(e.text)||(e.attachments?.length&&!Qp())))return null;',
    );
  }

  if (key === "localTransport") {
    source = replace(
      source,
      "codeModeOfferHost:e.codeModeOfferHost,isRunning:e.isRunning,turnRunning:e.turnRunning,",
      "codeModeOfferHost:e.codeModeOfferHost,isRunning:e.isRunning,turnRunning:e.turnRunning,claudexTurnStartedAt:e.claudexTurnStartedAt,",
    );
    return replace(
      source,
      "c=a||i?!0:!s&&void 0;",
      'c=typeof e.external_metadata?.is_ultracode_active==="boolean"?e.external_metadata.is_ultracode_active:a||i?!0:!s&&void 0;',
    );
  }

  if (key === "transcript") {
    source = replace(source, "armResumedTurn(e){B(e);", "armResumedTurn(e,startedAt){B(e);");
    source = replace(
      source,
      "let n=t.messages.getSnapshot(),r=sh(n)??ch(n);if(r===null)return;G.seedFromTail(e,n.slice(r.firstRow));",
      "let n=t.messages.getSnapshot(),r=sh(n)??ch(n);const __claudexStartTime=startedAt??r?.startTime;if(__claudexStartTime===void 0)return;G.seedFromTail(e,r&&r.startTime>=__claudexStartTime?n.slice(r.firstRow):[]);",
    );
    return replace(
      source,
      "pendingTurn:{startTime:r.startTime,armedAt:Date.now(),",
      "pendingTurn:{startTime:Math.min(__claudexStartTime,Date.now()),armedAt:Date.now(),",
    );
  }

  if (key === "resume") {
    return replace(
      source,
      'let m=N5($,2,s,u.length,p,f,c,()=>{!s||c!=="local"||(f===!0&&!p&&u.length>0?Z.getState().armResumedTurn(s):f===!1&&Z.getState().clearMetaArmedTurn(s))});h(m,l(s,c,f,p,u));',
      'const __claudexStartedAt=r?.claudexTurnStartedAt;h(()=>{if(!s||c!=="local")return;if(f===!0&&!p&&(u.length>0||__claudexStartedAt!==void 0))Z.getState().armResumedTurn(s,__claudexStartedAt);else if(f===!1)Z.getState().clearMetaArmedTurn(s)},[s,c,f,p,u,__claudexStartedAt]);',
    );
  }

  if (key === "terminal") {
    source = replace(source, "function is(e,t,n,r){", "function is(e,t,n,r,fresh){");
    source = replace(
      source,
      "Xn(t,e===kt&&n!==void 0),e===kt?n===void 0?",
      "Xn(t,e===kt&&n!==void 0&&!fresh),e===kt?fresh||n===void 0?",
    );
    return replace(source, "is(B,V,e.buffered,r.isRemote)", "is(B,V,e.buffered,r.isRemote,e.fresh)", 2);
  }

  if (key === "events") {
    source = replace(
      source,
      '...e.effortLevel?[{payload:{type:"control_request",request_id:`set-effort-${Date.now()}-${Math.random().toString(36).substring(7)}`,request:{subtype:"apply_flag_settings",settings:{effortLevel:e.effortLevel}}}}]:[],',
      '...e.effortLevel||e.ultracode===!0?[{payload:{type:"control_request",request_id:`set-effort-${Date.now()}-${Math.random().toString(36).substring(7)}`,request:{subtype:"apply_flag_settings",settings:{...e.effortLevel&&{effortLevel:e.effortLevel},...e.ultracode===!0&&{ultracode:!0}}}}}]:[],',
    );
    return replace(
      source,
      "function L1(e){return e.permissionMode===void 0}",
      "function L1(e){return e.permissionMode===void 0&&e.ultracode!==!0}",
    );
  }

  if (key === "composer") {
    const settingsFile = resolvedFiles?.settings ?? settingsDefault;
    source = `import { claudexDraftUltracode } from "./${settingsFile}";\n` + source;
    source = replace(
      source,
      '!(!l||!s)&&(wde(e)&&!Vj(e,t,"plan")&&(OA(e,"plan","auto",qA),e.setSidePane("plan",qA)),e.markPlanAutoOpened(t))',
      "l&&s&&e.markPlanAutoOpened(t)",
    );
    source = replace(
      source,
      "Ot||await pd();",
      '(Ot||q.type==="local")||await pd();',
    );
    source = replace(
      source,
      "ro=i||Ut||_||s||c,",
      '__claudexSshPermissionPending=Ln==="draft"&&q.envType==="ssh"&&q.startIntent.kind==="local"&&q.startIntent.permissionDefaultPending===!0,ro=i||Ut||_||s||c||__claudexSshPermissionPending,',
    );
    source = replace(
      source,
      "Xd=N5($,596,q.permissionModeExpected,Ju,Ru,Hu,Yu,Gu,Jd,Yd,0)||($[604]={mode:Ru,options:Jd,settled:Hu,expected:q.permissionModeExpected,select:Gu,dangerFor:Yd,manualWarning:Ju,reportManualWarningShown:Yu}),",
      '__claudexPermissionRail=N5($,596,q.permissionModeExpected,Ju,Ru,Hu,Yu,Gu,Jd,Yd,0)||($[604]={mode:Ru,options:Jd,settled:Hu,expected:q.permissionModeExpected,select:Gu,dangerFor:Yd,manualWarning:Ju,reportManualWarningShown:Yu}),Xd=__claudexSshPermissionPending?{...__claudexPermissionRail,loadingLabel:Pr.formatMessage({defaultMessage:"Loading permission options",id:"XgNUAvYlKQ"})}:__claudexPermissionRail,',
    );
    source = replace(
      source,
      "permission:c,chipLevel:l,permissionsName:u,modeName:f,modeValue:p,manualWarning:m,manualTooltip:h}=e,",
      "permission:c,chipLevel:l,permissionsName:u,modeName:f,modeValue:__claudexModeValue,manualWarning:m,manualTooltip:h}=e,p=c.loadingLabel??__claudexModeValue,",
    );
    source = replace(
      source,
      'checkedRole:"radio",checked:i.id===e.mode,',
      'checkedRole:"radio",checked:!e.loadingLabel&&i.id===e.mode,',
    );
    source = replace(
      source,
      "filesAheadUuid:l,fastMode:u,viewMode:d,firstMessageKeepalive:f,",
      "filesAheadUuid:l,fastMode:u,ultracode:__claudexUltracode,viewMode:d,firstMessageKeepalive:f,",
    );
    source = replace(
      source,
      "effortLevel:C,fastMode:u,viewMode:d,keepalive:f,",
      "effortLevel:C,fastMode:u,ultracode:__claudexUltracode,viewMode:d,keepalive:f,",
    );
    source = replace(
      source,
      "fileAttachments:s,fastMode:e.fastMode,viewMode:ee,",
      "fileAttachments:s,fastMode:e.fastMode,...(claudexDraftUltracode()&&{ultracode:!0}),viewMode:ee,",
    );
    return replace(
      source,
      "effort:e.effort,fastMode:e.fastMode,environmentVariables:f",
      "effort:e.effort,fastMode:e.fastMode,...(claudexDraftUltracode()&&{ultracode:!0}),environmentVariables:f",
    );
  }

  return source;
}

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

export function applyOfficialCodeModes(dirOrIndex) {
  const { dir, index, map } = loadEntries(dirOrIndex);
  const resolved = {};
  for (const spec of chunkSpecs) {
    const matches = [];
    for (const [file, source] of map.entries()) {
      if (spec.match(source)) matches.push(file);
    }
    if (matches.length !== 1) {
      throw Error(
        `Code modes chunk "${spec.key}" expected 1 match, found ${matches.length}: ${matches.join(", ")}`,
      );
    }
    resolved[spec.key] = matches[0];
  }

  for (const spec of chunkSpecs) {
    const file = resolved[spec.key];
    const next = deriveOfficialCodeModes(file, map.get(file), resolved);
    if (index && typeof index.set === "function") index.set(file, next);
    if (dir) fs.writeFileSync(path.join(dir, file), next);
  }
  return true;
}

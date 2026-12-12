/** Avoid appending an already-restored native Code draft to itself. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostCodeTakebackRevision = "claudex-code-takeback-draft-v9";
export const hostCodeTakebackTarget = "cd96f2f13-5LkiueD2.js";
const environmentBarTarget = "c73f45bc3-CZmezWKW.js";
const waitingTarget = "c06cf64bb-DitpWflo.js";
const waitingRowsTarget = "c98b40cff-Bsni5IbW.js";
const contextResetTarget = "cfa41ca5a-BkGG7tV7.js";
const transportTarget = "c5da7eb42-DzKBD6rO.js";
const remoteAccountTarget = "c272023bf-DRsv6-G1.js";
const contextCardTarget = "ce96f5751-UKe5bZx4.js";

export const hostCodeTakebackInputHashes = {
  [hostCodeTakebackTarget]: "18.35363.2-semantic",
  [environmentBarTarget]: "18.35363.2-semantic",
  [waitingTarget]: "18.35363.2-semantic",
  [waitingRowsTarget]: "18.35363.2-semantic",
  [contextResetTarget]: "18.35363.2-semantic",
  [transportTarget]: "18.35363.2-semantic",
  [remoteAccountTarget]: "18.35363.2-semantic",
  [contextCardTarget]: "18.35363.2-semantic",
};
export const hostCodeTakebackOriginalHashes = {
  ...hostCodeTakebackInputHashes,
};

export const hostCodeTakebackHelper = `function __claudexCodeTakebackText(text, draft, sessionId, beforeClear) {
  return typeof sessionId === "string" && sessionId.startsWith("local_") &&
    typeof text === "string" && text === draft ? text : tNe(text, draft, !!beforeClear);
}
`;

const chunkSpecs = [
  {
    key: "composer",
    defaultFile: hostCodeTakebackTarget,
    match: (source) =>
      source.includes('id:"AkYrZotkTi"') &&
      source.includes('id:"f/RPdup9RQ"') &&
      source.includes("tNe(b,m,!!c.beforeClear)") &&
      source.includes("activeCount:O0(o,e),"),
  },
  {
    key: "environmentBar",
    defaultFile: environmentBarTarget,
    match: (source) =>
      source.includes('"data-testid":"environment-bar-line"') &&
      source.includes('"data-testid":"epitaxy-environment-bar"'),
  },
  {
    key: "waiting",
    defaultFile: waitingTarget,
    match: (source) =>
      source.includes("armResumedTurn(e)") &&
      source.includes('case"cleared":return r=!0,Hv(e),sy(e),') &&
      source.includes("pending:{},landed:{},announcements:{}"),
  },
  {
    key: "waitingRows",
    defaultFile: waitingRowsTarget,
    match: (source) =>
      source.includes('...nv(t,r,"steer"),...nv(n,r,"queued")') &&
      source.includes('...nv(r,o,"steer"),...nv(a,o,"queued")'),
  },
  {
    key: "contextReset",
    defaultFile: contextResetTarget,
    match: (source) =>
      source.includes("usageResets:p.usageResets??p.resets") &&
      source.includes("p.stale&&p.resets===a"),
  },
  {
    key: "transport",
    defaultFile: transportTarget,
    match: (source) =>
      source.includes("function iZ(e){return!On().transport.websocket||") &&
      source.includes('function AY(e){Q.add(e),cY.delete(e),PY(e,"bridge")}'),
  },
  {
    key: "remoteAccount",
    defaultFile: remoteAccountTarget,
    match: (source) =>
      source.includes("function Wt(){let $=J9(43),{account:e,activeOrganization:i,featureFlagsOrgUuid:a}=ve()") &&
      source.includes('queryKey:z.transcript({id:e,type:"remote"})'),
  },
  {
    key: "contextCard",
    defaultFile: contextCardTarget,
    match: (source) =>
      source.includes('function fe(e,t="Other",n="Since last update",r=null,i=!1)') &&
      source.includes("a=e.categories,o=a.filter(e=>!F(e)&&!I(e)&&!P(e))"),
  },
];

// Native in 18.35363.2 (no patch needed):
// - route-code-usage-to-account-usage: ce21b32e2 already routes /usage to settings usage modal/page.
// - select-this-computer-from-wsl: cd96f2f13 already checks De==="local" (excluding "wsl").
export const hostCodeTakebackRules = [
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "flow-ssh-status-after-the-code-error-card",
    before:
      'Lm=N1($,1197,Ql,0)||($[1198]=Ql?w("div",{ref:cf,className:"relative h-0 [.epitaxy-card-outline-layer~&]:mt-5 -mb-2"}):null),',
    after:
      '__claudexEnvLineClass=Ql?(Oo?"relative":"relative h-0 [.epitaxy-card-outline-layer~&]:mt-5 -mb-2"):null,Lm=N1($,1197,__claudexEnvLineClass,0)||($[1198]=__claudexEnvLineClass===null?null:w("div",{ref:cf,className:__claudexEnvLineClass,style:__claudexEnvLineClass==="relative"?{"--claudex-code-environment-line-position":"static"}:void 0})),',
  },
  {
    key: "environmentBar",
    file: environmentBarTarget,
    name: "honor-code-environment-line-position",
    before: '"data-testid":"environment-bar-line",',
    after:
      '"data-testid":"environment-bar-line",style:{position:"var(--claudex-code-environment-line-position, absolute)"},',
  },
  {
    key: "contextCard",
    file: contextCardTarget,
    name: "reconcile-aggregate-context-with-live-tokens",
    before:
      'function fe(e,t="Other",n="Since last update",r=null,i=!1){let a=e.categories,o=a.filter(e=>!F(e)&&!I(e)&&!P(e));',
    after:
      'function fe(e,t="Other",n="Since last update",r=null,i=!1){if(e.detail==="summary"&&r!==null&&e.categories.length===2&&e.categories[0].kind==="used"&&e.categories[1].kind==="free"){e={...e,totalTokens:r,categories:[{...e.categories[0],tokens:r},{...e.categories[1],tokens:Math.max(0,e.rawMaxTokens-r)}]}}let a=e.categories,o=a.filter(e=>!F(e)&&!I(e)&&!P(e));',
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "allow-explicit-native-history-commands",
    before:
      "if(ft&&(lt||!oU(ft[1],{sessionHandOffCommand:ce,subtaskCommand:Ee,focusCommand:dM()!==void 0}))&&He&&!Be&&!Ve(ft[1])){",
    after:
      'if(ft&&(lt||!oU(ft[1],{sessionHandOffCommand:ce,subtaskCommand:Ee,focusCommand:dM()!==void 0}))&&He&&!Be&&!Ve(ft[1])&&!(["compact","clear"].includes(ft[1].toLowerCase())&&fe?.type==="local"&&fe.id.startsWith("local_"))){',
  },
  {
    key: "waiting",
    file: waitingTarget,
    name: "show-transport-retry-without-adding-history",
    before: 'case"message":{if(a.pendingTurn?.answerOverAt!==void 0&&Th(t.message)&&(a=wh(a)),qr(t.message)){',
    after:
      'case"message":{if(t.message.type==="system"&&!t.message.parent_tool_use_id){if(t.message.subtype==="api_retry_cleared")return a.apiRetry===null?a:{...a,apiRetry:null};if(t.message.subtype==="api_retry"&&t.message.claudex_transient===!0){const retry=Zh(t.message);if(a.apiRetry?.attempt===retry.attempt&&a.apiRetry?.maxRetries===retry.maxRetries&&a.apiRetry?.error===retry.error)return a;return{...a,apiRetry:retry}}}if(a.pendingTurn?.answerOverAt!==void 0&&Th(t.message)&&(a=wh(a)),qr(t.message)){',
  },
  {
    key: "waiting",
    file: waitingTarget,
    name: "advance-context-after-native-clear",
    before:
      'case"cleared":return r=!0,Hv(e),sy(e),t.unwoundRefusalFallback&&O_(e),{...Uv(a),refusalFallback:t.unwoundRefusalFallback?null:Rh(a.refusalFallback),',
    after:
      'case"cleared":return r=!0,Hv(e),sy(e),t.unwoundRefusalFallback&&O_(e),{...Uv(a),...(e.startsWith("local_")&&{contextResets:a.contextResets+1}),refusalFallback:t.unwoundRefusalFallback?null:Rh(a.refusalFallback),',
  },
  {
    key: "waiting",
    file: waitingTarget,
    name: "expose-existing-queue-acceptance",
    before: "var Kd=vt()(()=>({pending:{},landed:{},announcements:{}})),",
    after:
      "var Kd=vt()(()=>({pending:{},landed:{},announcements:{}}));export function __claudexUseQueuedSendAcceptance(){return Kd(state=>state.pending);}var ",
  },
  {
    key: "contextReset",
    file: contextResetTarget,
    name: "expire-context-on-native-reset",
    before:
      "let p=d??f;if(p)return p.stale&&p.resets===a?p:{...p,stale:!0,resets:a,usageResets:p.usageResets??p.resets};",
    after:
      'let p=d??f;if(!n&&y.startsWith("local_")&&p?.resets!==a)return null;if(p)return p.stale&&p.resets===a?p:{...p,stale:!0,resets:a,usageResets:p.usageResets??p.resets};',
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "add-folders-in-selected-wsl-distribution",
    before: "let e=Zt?.browseFolder;if(!jp||so||!(To||!J)||!e){Cb=void 0;break bb7}",
    after:
      'let e=Zt?.browseFolder;if(Np&&!so&&(To||!J)&&e){let distro=X?.remote?.distro??mh;if(distro){Cb=async()=>{let title=B.formatMessage({defaultMessage:"Add folder to session",id:"f/RPdup9RQ"});let selected=await e(title,void 0,void 0,distro);let folder=selected&&MV(selected,distro);!folder||!ai()||(pb([folder]),Uo.current?.scheduleFocus())};break bb7}}if(!jp||so||!(To||!J)||!e){Cb=void 0;break bb7}',
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "queued-identical-restored-draft",
    before:
      "l.setText(m===null?b:tNe(b,m,!!c.beforeClear),{restored:{typedText:void 0,bashMode:S,pastes:t}})",
    after:
      "l.setText(m===null?b:__claudexCodeTakebackText(b,m,J?.id,!!c.beforeClear),{restored:{typedText:void 0,bashMode:S,pastes:t}})",
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "parked-identical-restored-draft",
    before: "s.setText(f===null?g:Ss(g,f),{restored:{typedText:void 0,pastes:_}})",
    after:
      "s.setText(f===null?g:__claudexCodeTakebackText(g,f,J?.id),{restored:{typedText:void 0,pastes:_}})",
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "lock-dispatched-local-steers",
    before: "let qg=Kg,Yg=N1($,1039,i,",
    after:
      'const __claudexQueueDelivery=__claudexUseQueuedSendAcceptance();let qg=J?.type==="local"?new Set([...(Kg??[]),...(Ui??[]).map(entry=>entry.id),...Object.keys(__claudexQueueDelivery).filter(id=>__claudexQueueDelivery[id]==="accepted")]):Kg,Yg=N1($,1039,i,',
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "remote-control-picker-running-capacity",
    before: "activeCount:O0(o,e),",
    after: "activeCount:e.bridge_info?.active_sessions??O0(o,e),",
  },
  {
    key: "composer",
    file: hostCodeTakebackTarget,
    name: "remote-control-selected-running-capacity",
    before: "t?{sessionId:l,activeCount:s,...k0(t)}:void 0",
    after: "t?{sessionId:l,activeCount:t.bridge_info?.active_sessions??s,...k0(t)}:void 0",
  },
  {
    key: "transport",
    file: transportTarget,
    name: "stream-signed-remote-control-sessions",
    before: "function iZ(e){return!On().transport.websocket||(RX(e)||pX(e)||kX(e))&&(!rX(e)||uX.get(e)===!0)}",
    after:
      "let __claudexRemoteCodeAccount=false;export function __claudexSetRemoteCodeAccount(v){__claudexRemoteCodeAccount=Boolean(v);}function iZ(e){if(__claudexRemoteCodeAccount&&Q.has(e))return!0;return!On().transport.websocket||(RX(e)||pX(e)||kX(e))&&(!rX(e)||uX.get(e)===!0)}",
  },
  {
    key: "remoteAccount",
    file: remoteAccountTarget,
    name: "scope-remote-control-transport-to-host-account",
    before: "function Wt(){let $=J9(43),{account:e,activeOrganization:i,featureFlagsOrgUuid:a}=ve(),",
    after: `function Wt(){const {account:e,activeOrganization:i,featureFlagsOrgUuid:a}=ve();__claudexSetRemoteCodeAccount((${hostAuthenticatedExpression})&&e.claudex_remote_code===true);let $=J9(43),`,
  },
  {
    key: "waitingRows",
    file: waitingRowsTarget,
    name: "lock-dispatched-local-waiting-rows",
    before:
      "function nv(e,t,n){let r=n?Pu:ii;return e.length===0?[]:r(e).map(e=>({...e,awaitingPickup:!0,...t.includes(e.id)?{waitingLocked:!0}:{},...n?{waitingLane:n}:{}}))}",
    after:
      'function nv(e,t,n,sessionId){const localSteer=n==="steer"&&sessionId?.startsWith("local_");let r=n?Pu:ii;return e.length===0?[]:r(e).map(e=>({...e,awaitingPickup:!0,...(localSteer||t.includes(e.id))?{waitingLocked:!0}:{},...n?{waitingLane:n}:{}}))}',
  },
  {
    key: "waitingRows",
    file: waitingRowsTarget,
    name: "scope-waiting-rows-ev",
    before: '[...nv(t,r,"steer"),...nv(n,r,"queued")]',
    after: '[...nv(t,r,"steer",e),...nv(n,r,"queued")]',
  },
  {
    key: "waitingRows",
    file: waitingRowsTarget,
    name: "scope-waiting-rows-tv",
    before: '[...nv(r,o,"steer"),...nv(a,o,"queued")]',
    after: '[...nv(r,o,"steer",e),...nv(a,o,"queued")]',
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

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

function resolveChunkKey(file, source) {
  for (const spec of chunkSpecs) {
    if (spec.match(source)) return spec.key;
  }
  for (const spec of chunkSpecs) {
    if (spec.defaultFile === file) return spec.key;
  }
  return null;
}

export function deriveOfficialUiHostCodeTakebackModule(file, source, resolvedFiles = null) {
  const key = resolveChunkKey(file, source);
  if (!key) return source;
  let output = source;
  const rules = hostCodeTakebackRules.filter((rule) => rule.key === key);
  for (const rule of rules) {
    if (output.split(rule.before).length !== 2) {
      throw Error("Pinned Code takeback anchor mismatch: " + rule.name);
    }
    output = output.replace(rule.before, rule.after);
  }
  if (key === "composer") {
    const waitingFile = resolvedFiles?.waiting ?? waitingTarget;
    output =
      `import { __claudexUseQueuedSendAcceptance } from "./${waitingFile}";\n` +
      hostCodeTakebackHelper +
      output;
  } else if (key === "remoteAccount") {
    const transportFile = resolvedFiles?.transport ?? transportTarget;
    output =
      `import { __claudexSetRemoteCodeAccount } from "./${transportFile}";\n` +
      output;
  }
  return output;
}

export function applyOfficialUiHostCodeTakeback(dirOrIndex) {
  const { dir, index, map } = loadEntries(dirOrIndex);
  const resolved = {};
  for (const spec of chunkSpecs) {
    const matches = [];
    for (const [file, source] of map.entries()) {
      if (spec.match(source)) matches.push(file);
    }
    if (matches.length !== 1) {
      throw Error(
        `Code takeback chunk "${spec.key}" expected 1 match, found ${matches.length}: ${matches.join(", ")}`,
      );
    }
    resolved[spec.key] = matches[0];
  }

  const modules = chunkSpecs.map((spec) => {
    const file = resolved[spec.key];
    const source = map.get(file);
    const inputSha256 = sha(source);
    const output = deriveOfficialUiHostCodeTakebackModule(file, source, resolved);
    return {
      key: spec.key,
      file,
      inputSha256,
      output,
      rules: hostCodeTakebackRules
        .filter((rule) => rule.key === spec.key)
        .map((rule) => rule.name),
    };
  });

  for (const { file, output } of modules) {
    if (index && typeof index.set === "function") index.set(file, output);
    if (dir) fs.writeFileSync(path.join(dir, file), output);
  }

  return {
    revision: hostCodeTakebackRevision,
    modules: modules.map(({ file, inputSha256, output, rules }) => ({
      file,
      originalSha256: inputSha256,
      inputSha256,
      outputSha256: sha(output),
      rules,
    })),
  };
}

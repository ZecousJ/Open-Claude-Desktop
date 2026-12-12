/** Preserve the composer while the original preview reports a launch failure. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostLaunchDraftRevision = "claudex-launch-report-draft-v1";
const previewFile = "cf580efe9-Cfx-R5S5.js";
const layoutFile = "c03935b01-CS-blGFX.js";
const codePageFile = "cd96f2f13-5LkiueD2.js";

const chunkSpecs = {
  preview: {
    label: "launch-draft-preview",
    includes: [
      'function Yc(e){let t=e.getState(),n=t.previewStartError;',
      's.getState().submitToChat("Start this project\'s dev server from .claude/launch.json.")',
    ],
  },
  layout: {
    label: "launch-draft-layout",
    includes: [
      'submitToChat:e=>{r("submitToChat",d(e),o,p_(e))||a(t=>({pendingChatSubmit:e,...Y(t)}))},',
      'clearPendingChatSubmit:()=>a({pendingChatSubmit:void 0}),',
    ],
  },
  codePage: {
    label: "launch-draft-code-page",
    includes: [
      'n!=="landing"&&e.current.submitMessage(c)',
      'submitMessage:e=>{$o.current?.waitForImagesReady(),Yb(e,void 0,!1)},',
      'Yb=hn(async(e,t,r)=>{let o=pv(),s=ANe(fv);if(Kb())return;',
    ],
  },
};

export const hostLaunchDraftInputHashes = {
  [previewFile]: "semantic-18.35363.2",
  [layoutFile]: "semantic-18.35363.2",
  [codePageFile]: "semantic-18.35363.2",
};
export const hostLaunchDraftOriginalHashes = {
  [previewFile]: "semantic-18.35363.2",
  [layoutFile]: "semantic-18.35363.2",
  [codePageFile]: "semantic-18.35363.2",
};

export const hostLaunchDraftRules = [
  {
    file: previewFile,
    role: "preview",
    name: "mark-explicit-launch-failure",
    before:
      'else f?.error&&!Zi(t,e,h)&&d()&&!l?.(f.error,f.busyPort)?s.getState().submitToChat("Start this project\'s dev server from .claude/launch.json.")',
    after:
      'else f?.error&&!Zi(t,e,h)&&d()&&!l?.(f.error,f.busyPort)?s.getState().submitToChat("Start this project\'s dev server from .claude/launch.json.",{claudexLaunchReport:true})',
  },
  {
    file: previewFile,
    role: "preview",
    name: "mark-start-failed-retry-launch-report",
    before:
      'if(n?.kind==="start-failed"){if(!n.unsent)return;t.setPreviewStartError({...n,unsent:!1})}t.submitToChat("Start this project\'s dev server from .claude/launch.json.")',
    after:
      'if(n?.kind==="start-failed"){if(!n.unsent)return;t.setPreviewStartError({...n,unsent:!1})}t.submitToChat("Start this project\'s dev server from .claude/launch.json.",{claudexLaunchReport:true})',
  },
  {
    file: layoutFile,
    role: "layout",
    name: "carry-report-intent-with-pending-text",
    before:
      'submitToChat:e=>{r("submitToChat",d(e),o,p_(e))||a(t=>({pendingChatSubmit:e,...Y(t)}))},',
    after:
      'submitToChat:(e,n)=>{r("submitToChat",n===void 0?[e]:[e,n],o,p_(e))||a(t=>({pendingChatSubmit:n?.claudexLaunchReport===true?{text:e,claudexLaunchReport:true}:e,...Y(t)}))},',
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "consume-report-intent",
    before: 'n!=="landing"&&e.current.submitMessage(c)',
    after:
      'n!=="landing"&&e.current.submitMessage(typeof c==="string"?c:c.text,typeof c==="string"?void 0:{claudexLaunchReport:c.claudexLaunchReport===true})',
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "pass-report-options-to-composer",
    before: "submitMessage:e=>{$o.current?.waitForImagesReady(),Yb(e,void 0,!1)},",
    after:
      "submitMessage:(e,n)=>{$o.current?.waitForImagesReady(),Yb(e,n?.claudexLaunchReport===true?{claudexLaunchReport:true}:void 0,!1)},",
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "forward-report-options",
    before: "submitMessage:e=>be.current?.submitMessage(e),",
    after: "submitMessage:(e,n)=>be.current?.submitMessage(e,n),",
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "send-report-after-original-preflight-without-consuming-draft",
    before: "Yb=hn(async(e,t,r)=>{let o=pv(),s=ANe(fv);if(Kb())return;",
    after: `Yb=hn(async(e,t,r)=>{let o=pv(),s=ANe(fv);if(Kb())return;if(t?.claudexLaunchReport===true){const __sweep=zl(),__moves=GP().moves;if(!(await Ba("composer")))return;const reportSession=St();if(!ai()||zl()!==__sweep)return;if(reportSession?.type!=="local"){U("The launch error could not be sent to this Code session.",{messageForLogging:"Launch report has no current local session"});return}const pickedModel=hQ(Q.hasPickedModel,Q.modelId,X?.model,wE.getState().buckets[reportSession.id]?.refusalFallback!=null);const dispatchFirst=cN({refType:reportSession.type,wasMidTurn:sE(reportSession.id),sshAttachmentCount:0,earlierSendInFlight:lN(reportSession.id)});try{await ad({ref:reportSession,text:e,uuid:crypto.randomUUID(),movesAtSend:__moves,model:pickedModel?Q.modelId:void 0,priority:Qa(reportSession,e,t.priority),steeringGates:Tu,remoteRejectionCard:true,...(dispatchFirst?{dispatchFirst:true}:{})})}catch(error){if(ai()&&zl()===__sweep)U("The launch error could not be sent. Try again from this session.",{messageForLogging:"Launch report send failed",error})}return}`,
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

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
      `Launch draft semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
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
      throw Error("Launch draft output must be a regular assembled file");
    }
    fs.writeFileSync(location, output);
  }
}

function applyRole(role, source) {
  let output = source;
  for (const rule of hostLaunchDraftRules.filter((row) => row.role === role)) {
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error("Pinned launch draft anchor mismatch: " + rule.name);
    }
    output = output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
  }
  return output;
}

export function deriveOfficialUiLaunchDraftModule(file, source) {
  for (const [role, spec] of Object.entries(chunkSpecs)) {
    if (matchesSpec(source, spec)) return applyRole(role, source);
  }
  return source;
}

/** Apply only to the assembled output copy; recovered source modules stay immutable. */
export function applyOfficialUiHostLaunchDraft(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const rows = Object.entries(chunkSpecs).map(([role, spec]) => {
    const { file, source } = findUniqueChunk(index, spec);
    return { role, file, source, output: applyRole(role, source) };
  });
  for (const row of rows) writeChunk(index, row.file, row.output);
  return {
    revision: hostLaunchDraftRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256: sha(row.source),
      inputSha256: sha(row.source),
      outputSha256: sha(row.output),
      rules: hostLaunchDraftRules
        .filter((rule) => rule.role === row.role)
        .map((rule) => rule.name),
    })),
  };
}

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";
import {
  hostFeedbackNotice,
  hostWebFeedbackBridge,
} from "./official-ui-host-feedback-outcome.mjs";

export const hostCodeFeedbackRevision = "claudex-code-text-feedback-v4";
const modal = "ce737b2ad-56fjTtXY.js";
const transport = "c5da7eb42-DzKBD6rO.js";

const chunkSpecs = {
  modal: {
    label: "code-feedback-modal",
    includes: [
      "EpitaxyFeedbackModal",
      'data-testid":"epitaxy-feedback-modal"',
      "function B(e){let $=J9(180),",
    ],
  },
  transport: {
    label: "code-feedback-transport",
    includes: [
      "async submitFeedback(e,t,n){let r=A?.submitFeedback;",
      "async submitSurveyFeedback(e,t,n){",
    ],
  },
};

export const hostCodeFeedbackInputHashes = {
  [modal]: "semantic-18.35363.2",
  [transport]: "semantic-18.35363.2",
};
export const hostCodeFeedbackOriginalHashes = {
  [modal]: "semantic-18.35363.2",
  [transport]: "semantic-18.35363.2",
};

export const hostCodeFeedbackHelper =
  hostFeedbackNotice +
  hostWebFeedbackBridge +
  `function __claudexCodeTextFeedback(e, session, survey, channel) {
 if (!(${hostAuthenticatedExpression}) || !session?.id || survey !== undefined || channel !== undefined)
   return null;
 if (session.type === "local") return "native";
 if (session.type === "remote") return typeof __claudexWebFeedbackBridge()?.submitCode === "function" ? "web" : "unavailable";
 return null;
}
` +
  `function __claudexCodeFeedbackUnknown(intl) {
 return /^zh(?:-|$)/i.test(intl.locale ?? "") ? "无法确认反馈是否已发送，请勿重复提交。" : "Couldn’t confirm whether your feedback was sent. Please don’t submit it again.";
}
`;

export const hostCodeFeedbackRules = [
  {
    file: modal,
    role: "modal",
    name: "host-bound-ordinary-form",
    before: "function B(e){let $=J9(180),",
    after: "function B(e){let $=J9(182),",
  },
  {
    file: modal,
    role: "modal",
    name: "host-form-identity",
    before: 'w=fe===void 0?"":fe,',
    after:
      '__hostTextFeedback=__claudexCodeTextFeedback(de()?.account,v,b??x,y),w=fe===void 0?"":fe,',
  },
  {
    file: modal,
    role: "modal",
    name: "no-open-wake",
    before: "Oe=!T&&M!=null&&M.isArchived!==!0&&M.isShared!==!0,",
    after:
      "Oe=!__hostTextFeedback&&!T&&M!=null&&M.isArchived!==!0&&M.isShared!==!0,",
  },
  {
    file: modal,
    role: "modal",
    name: "no-support-checkbox",
    before: "L=J5($,14,I,N,Xe,T,M)||J4($,19,v?.type,Qe,$e,P)?I4($,19,",
    after: "L=!__hostTextFeedback&&(J5($,14,I,N,Xe,T,M)||J4($,19,v?.type,Qe,$e,P)?I4($,19,",
  },
  {
    file: modal,
    role: "modal",
    name: "close-checkbox-expression",
    before: ',v?.type,Qe,$e,P):$[23],{0:R,1:z}=o("input")',
    after: ',v?.type,Qe,$e,P):$[23]),{0:R,1:z}=o("input")',
  },
  {
    file: modal,
    role: "modal",
    name: "submit-memo-host-identity",
    before:
      "dn=N5($,53,I,L,y,X,Le,Z,O,F,q,at,ot,it,k,T,x,un,B,M?.isArchived,M?.isShared,v,Pt,Vt,b,A,j,",
    after:
      "dn=($[180]!==__hostTextFeedback?(($[180]=__hostTextFeedback),($[53]={})) : void 0,N5($,53,I,L,y,X,Le,Z,O,F,q,at,ot,it,k,T,x,un,B,M?.isArchived,M?.isShared,v,Pt,Vt,b,A,j,",
  },
  {
    file: modal,
    role: "modal",
    name: "select-web-transport-in-original-submit",
    before: ":n?.submitFeedback;",
    after:
      ':__hostTextFeedback==="web"?(sessionId,description,signal)=>{const bridge=__claudexWebFeedbackBridge();return bridge?bridge.submitCode(sessionId,description,signal):{failureReason:"unavailable",statusCode:503}}:__hostTextFeedback==="unavailable"?void 0:n?.submitFeedback;',
  },
  {
    file: modal,
    role: "modal",
    name: "submit-host-option-and-preflight",
    before:
      'await yt(v.id,r,n?.feedbackRefusal,t,Vt&&L,Le,!T&&M?.isArchived!==!0&&M?.isShared!==!0,j,k,O,Y,Qt,I===void 0?z:e=>e==="done"?Z():z(e),K,Pt,Ft,It,F,y)});',
    after:
      'await yt(v.id,r,__hostTextFeedback==="web"?void 0:n?.feedbackRefusal,t,Vt&&L,Le,!__hostTextFeedback&&!T&&M?.isArchived!==!0&&M?.isShared!==!0,j,k,O,Y,Qt,I===void 0?z:e=>e==="done"?Z():z(e),K,Pt,Ft,It,F,y,__hostTextFeedback)}));',
  },
  {
    file: modal,
    role: "modal",
    name: "notice-memo-host-identity",
    before:
      "Tn=J5($,104,I,L,y,Q,G,O,He,q,qe,x,un,B,Vt,R,gn,et)?K5($,104,I,L,y,Q,G,O,He,q,qe,x,un,B,Vt,R,gn,et,",
    after:
      "Tn=($[181]!==__hostTextFeedback||J5($,104,I,L,y,Q,G,O,He,q,qe,x,un,B,Vt,R,gn,et))?(($[181]=__hostTextFeedback),K5($,104,I,L,y,Q,G,O,He,q,qe,x,un,B,Vt,R,gn,et,",
  },
  {
    file: modal,
    role: "modal",
    name: "same-paragraph-text-only-notice",
    before: "children:I?r(i,l(s(E,{defaultMessage:",
    after:
      "children:__hostTextFeedback?__claudexFeedbackNotice(O):I?r(i,l(s(E,{defaultMessage:",
  },
  {
    file: modal,
    role: "modal",
    name: "remember-notice-host-identity",
    before: ")):$[120],En=",
    after: "))):$[120],En=",
  },
  {
    file: modal,
    role: "modal",
    name: "submit-option-argument",
    before:
      "async function yt(t,n,r,i,a,o,s,c,u,d,f,p,m,h,ee,te,ne,re,ie){",
    after:
      "async function yt(t,n,r,i,a,o,s,c,u,d,f,p,m,h,ee,te,ne,re,ie,hostTextFeedback=false){",
  },
  {
    file: modal,
    role: "modal",
    name: "no-support-share-call",
    before: "if(a){try{",
    after: "if(a&&!hostTextFeedback){try{",
  },
  {
    file: modal,
    role: "modal",
    name: "no-submit-wake-defense",
    before: "s&&c(t,{userInitiated:!0});",
    after: "!hostTextFeedback&&s&&c(t,{userInitiated:!0});",
  },
  {
    file: modal,
    role: "modal",
    name: "text-only-transport-marker",
    before:
      "n(t,i,_.signal,{noFallback:re,...ie!==void 0&&{channelMessageId:ie}})",
    after:
      'n(t,i,_.signal,{noFallback:re,...(hostTextFeedback==="native"&&{claudexTextOnlyFeedback:true}),...ie!==void 0&&{channelMessageId:ie}})',
  },
  {
    file: modal,
    role: "modal",
    name: "existing-error-position-unknown",
    before: "r?.unavailableReason?h(r.unavailableReason):",
    after:
      'hostTextFeedback&&r?.claudexProductFeedback===true&&r?.deliveryState==="unknown"&&!r?.feedbackId?h(__claudexCodeFeedbackUnknown(d)):r?.unavailableReason?h(r.unavailableReason):',
  },
  {
    file: modal,
    role: "modal",
    name: "host-dispatched-exception-unknown",
    before: "}catch(t){if(g!==f.current)return;",
    after:
      '}catch(t){if(g!==f.current)return;if(hostTextFeedback){h(__claudexCodeFeedbackUnknown(d)),m("input");return}',
  },
  {
    file: transport,
    role: "transport",
    name: "explicit-text-transport-no-warm",
    before: "async submitFeedback(e,t,n){let r=A?.submitFeedback;",
    after:
      'async submitFeedback(e,t,n,options){let r=A?.submitFeedback;if(options?.claudexTextOnlyFeedback===true){if(n?.aborted)return{unavailableReason:"Cancelled."};return r?r(e,{claudexTextOnlyFeedback:true,description:t}):{failureReason:"unavailable",statusCode:501}}',
  },
];

const sha = (s) => createHash("sha256").update(s).digest("hex");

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
      `Code feedback semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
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
      throw Error("Code feedback symlink rejected");
    }
    fs.writeFileSync(location, output);
  }
}

function applyRole(role, source) {
  let out = source;
  for (const rule of hostCodeFeedbackRules.filter((r) => r.role === role)) {
    const at = out.indexOf(rule.before);
    if (at < 0 || out.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error("Pinned Code feedback anchor mismatch: " + rule.name);
    }
    out = out.slice(0, at) + rule.after + out.slice(at + rule.before.length);
  }
  return (role === "modal" ? hostCodeFeedbackHelper : "") + out;
}

export function deriveOfficialUiHostCodeFeedbackModule(file, source) {
  if (matchesSpec(source, chunkSpecs.modal)) return applyRole("modal", source);
  if (matchesSpec(source, chunkSpecs.transport)) return applyRole("transport", source);
  return source;
}

export function applyOfficialUiHostCodeFeedback(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const rows = [
    { role: "modal", ...findUniqueChunk(index, chunkSpecs.modal) },
    { role: "transport", ...findUniqueChunk(index, chunkSpecs.transport) },
  ].map(({ role, file, source }) => ({
    role,
    file,
    source,
    output: applyRole(role, source),
  }));
  for (const row of rows) writeChunk(index, row.file, row.output);
  return {
    revision: hostCodeFeedbackRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256: sha(row.source),
      inputSha256: sha(row.source),
      outputSha256: sha(row.output),
      rules: hostCodeFeedbackRules
        .filter((r) => r.role === row.role)
        .map((r) => r.name),
    })),
  };
}

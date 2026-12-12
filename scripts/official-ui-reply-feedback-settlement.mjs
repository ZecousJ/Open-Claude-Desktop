/** Derive the original reply-feedback modal only in an assembled UI copy. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const replyFeedbackSettlementRevision =
  "original-reply-feedback-settlement-v3-official-18";
export const replyFeedbackSettlementTarget = "shared-32-E3MluA75.js";
export const replyFeedbackSettlementOriginalSha256 =
  "fba845a13c111a83d072dfcf695ab6668b9aa8d5db3a5bb91e005b5a6bc4bea3";
export const replyFeedbackSettlementInputSha256 =
  replyFeedbackSettlementOriginalSha256;
export const replyFeedbackSettlementOutputSha256 = "";

export const replyFeedbackSettlementBefore =
  'St=N5($,80,xe,He,a,n,L,U,re,ge,c,u,Xe,F,r,fe,()=>{if(!r||!a||Xe||bf()||F.dropIfTypedWhileRefused())return;let e=He?"":k.current;if(I.current=e,c?.(r),re&&u){let t=n.uuid;z({kind:"sending",messageUuid:t}),re(n,r,e||void 0,e=>U(e,t));return}if(re){let t={type:r};eA.set(tA(n,r),t),re(n,r,e||void 0,e=>(e.kind==="notRecorded"&&fe(t),ge(void 0,void 0,t),e.kind==="recorded"))}else{let t={type:r,reason:Qk(n,e)};eA.set(tA(n,r),t),L(),xe(t);return}L()})';
export const replyFeedbackSettlementAfter =
  `St=N5($,80,xe,He,a,n,L,U,re,O,c,u,Xe,F,r,bt,()=>{
  if(!r||!a||Xe||bt||bf()||F.dropIfTypedWhileRefused())return;
  const text=He?"":k.current,id=n.uuid,request=++__claudexFeedbackEpoch.current;
  I.current=text;
  z({kind:"sending",messageUuid:id});
  const settle=result=>{
    if(!V.current||request!==__claudexFeedbackEpoch.current)return result.kind==="recorded";
    ++__claudexFeedbackEpoch.current;
    if(result.kind==="recorded")c?.(r);
    else I.current=void 0;
    return U(result,id);
  };
  if(re)return re(n,r,text||void 0,settle);
  xe({type:r,reason:Qk(n,text)},{
    onSuccess:()=>settle({kind:"recorded"}),
    onError:()=>settle({kind:"notRecorded",message:O.formatMessage({defaultMessage:"Couldn’t send feedback. Try again.",id:"NJ+ss//0UN"})})
  });
})`;

export const replyFeedbackSettlementPrivacyStart =
  "Et=J5($,103,pt,mt,Xe,Ye,Ae)?K5($,103,pt,mt,Xe,Ye,Ae,";
export const replyFeedbackSettlementPrivacyEnd =
  ":Xe?null:S(tO,{learnMoreHref:pt})):$[108],";
export const replyFeedbackSettlementPrivacyAfter =
  'Et=S(Q,{id:"claudex.reply-feedback.privacy",defaultMessage:/^zh(?:-|$)/i.test(O.locale??"")?"评分保存在你的账户中。仅在你已启用反馈共享且服务支持时发送反馈，不包含对话内容。":"Ratings are saved to your account. Feedback is shared only when you have enabled sharing and the service supports it. Conversation content is not included."}),';

export const replyFeedbackSettlementLifecycleRules = [
  {
    name: "request-generation",
    before: "B=R.kind!==\"idle\"&&R.messageUuid===n.uuid?R:$k,V=y(!1);",
    after:
      "B=R.kind!==\"idle\"&&R.messageUuid===n.uuid?R:$k,V=y(!1),__claudexFeedbackEpoch=y(0);",
  },
  {
    name: "cancel-invalidates-pending",
    before: "ee=N1($,11,L,()=>{z(lA),L()}),",
    after:
      "ee=N1($,11,L,()=>{++__claudexFeedbackEpoch.current,I.current=void 0,z($k),L()}),",
  },
  {
    name: "settle-rest-success-only-once",
    before: 'onSuccess:u,chatBackend:Ec,refetchConversation:h,',
    after: 'chatBackend:Ec,refetchConversation:h,',
  },
  {
    name: "ignore-retired-settlement",
    before: replyFeedbackSettlementBefore,
    after: replyFeedbackSettlementAfter,
  },
];

const targetSpec = {
  label: "reply-feedback-settlement",
  includes: [
    'id:"84km2YxyC+"',
    'id:"ff2VGLJm3K"',
    'kind:"sending",messageUuid:t',
    "learnMoreHref:pt",
  ],
};

const sha = (value) => createHash("sha256").update(value).digest("hex");

function matchesSpec(source) {
  return targetSpec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, name) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Reply feedback anchor mismatch: " + name);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Reply feedback requires an explicit unlinked assembly output");
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const map = new Map();
    for (const file of files) {
      const full = path.join(dir, file);
      if (fs.lstatSync(full).isSymbolicLink()) continue;
      map.set(file, fs.readFileSync(full, "utf8"));
    }
    return {
      dir,
      fromDisk: true,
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
      fromDisk: false,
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
  if (
    dirOrIndex &&
    typeof dirOrIndex.entries === "function" &&
    typeof dirOrIndex.set === "function"
  ) {
    return { ...dirOrIndex, fromDisk: false };
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

export function deriveOfficialReplyFeedbackSettlementModule(file, source) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  if (!matchesSpec(source) && base !== replyFeedbackSettlementTarget) return source;
  const start = source.indexOf(replyFeedbackSettlementPrivacyStart);
  if (
    start < 0 ||
    source.indexOf(replyFeedbackSettlementPrivacyStart, start + 1) >= 0
  ) {
    throw Error("Reply feedback anchor mismatch: privacy start");
  }
  const end = source.indexOf(replyFeedbackSettlementPrivacyEnd, start);
  if (
    end < start ||
    source.indexOf(replyFeedbackSettlementPrivacyEnd, end + 1) >= 0
  ) {
    throw Error("Reply feedback privacy range mismatch");
  }
  let output =
    source.slice(0, start) +
    replyFeedbackSettlementPrivacyAfter +
    source.slice(end + replyFeedbackSettlementPrivacyEnd.length);
  for (const { name, before, after } of replyFeedbackSettlementLifecycleRules) {
    output = replaceOnce(output, before, after, name);
  }
  return output;
}

function manifestFor(file, inputSha256, outputSha256) {
  return {
    revision: replyFeedbackSettlementRevision,
    modules: [
      {
        file,
        originalSha256: replyFeedbackSettlementOriginalSha256,
        inputSha256,
        outputSha256,
      },
    ],
  };
}

export function applyOfficialReplyFeedbackSettlement(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "${targetSpec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  const { file, source } = hits[0];
  if (index.fromDisk) {
    const full = path.join(index.dir, file);
    if (fs.realpathSync(full) !== full || !fs.lstatSync(full).isFile()) {
      throw Error("Linked/non-file reply feedback input");
    }
  }
  const output = deriveOfficialReplyFeedbackSettlementModule(file, source);
  index.set(file, output);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), output);
  }
  return manifestFor(file, sha(source), sha(output));
}

export function verifyOfficialReplyFeedbackSettlementManifest(
  manifest,
  files,
  expectedOutputSha256,
) {
  if (
    !manifest ||
    manifest.revision !== replyFeedbackSettlementRevision ||
    !Array.isArray(manifest.modules) ||
    manifest.modules.length !== 1
  ) {
    throw Error("Reply feedback manifest mismatch");
  }
  const mod = manifest.modules[0];
  const expected = expectedOutputSha256 ?? mod.outputSha256;
  if (!/^[a-f0-9]{64}$/.test(expected ?? "") || mod.outputSha256 !== expected) {
    throw Error("Reply feedback manifest mismatch");
  }
  const rows = files.filter((row) => row.path === "assets/v1/" + mod.file);
  if (rows.length !== 1 || rows[0].sha256 !== expected) {
    throw Error("Reply feedback output file mismatch");
  }
}

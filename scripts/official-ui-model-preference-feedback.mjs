/** Reconcile failed model preferences with authoritative state and original error feedback. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const modelPreferenceFeedbackRevision =
  "original-model-preference-feedback-v2-official-18";
export const modelPreferenceFeedbackTarget = "shared-18-Bt3NXvw5.js";
export const modelPreferenceFeedbackInput =
  "ca84aebb54b1122415c315495fc0ccf05429ac3b3bba30f47b6e79f7e0769790";
export const modelPreferenceFeedbackOutput = "";

export const modelPreferenceFeedbackRules = [
  {
    name: "bind-model-preference-notice-ref",
    before: "function YB(e){let $=J9(94),",
    after:
      "function YB(e){const claudexModelPreferenceNotices=$o(),claudexModelPreferenceNoticeRef=E({notify:claudexModelPreferenceNotices.addApiError,active:!1,waiting:new Set});claudexModelPreferenceNoticeRef.current.notify=claudexModelPreferenceNotices.addApiError;let $=J9(94),",
  },
  {
    name: "track-model-preference-lifecycle",
    before: "S=!!s,C;J5($,13,r,y,v,n,o,t,S,h)?",
    after:
      "S=!!s,C;z(()=>{claudexModelPreferenceNoticeRef.current.active=!0;return()=>{claudexModelPreferenceNoticeRef.current.active=!1;for(const cancel of claudexModelPreferenceNoticeRef.current.waiting)cancel()}},N(h));J5($,13,r,y,v,n,o,t,S,h)?",
  },
  {
    name: "reconcile-failed-model-preference",
    before:
      'onError(e,i,a,o){let s=a?.previousValue?.model_selector_state?.find(e=>e.id===t);if(s&&LB(i)&&WB.get(i)?.scope===h&&!jt(o)&&n.setQueryData(r,e=>{let n=e?.model_selector_state?.find(e=>e.id===t);return n?.model===i.model&&n?.extra_option===s.extra_option?BB(e,{id:t,model:s.model,selection_source:s.selection_source,hub_default_model:s.hub_default_model,thinking:s.thinking}):e}),RB(e,i)&&_(i,o)){g.current?.send({extra_option:i.extra_option});return}"model"in i&&TB("failure",{error:e,surface:t,model:i.model,initiator:i.initiator})},',
    after:
      'onError(e,i,a,claudexModelPreferenceContext){let s=a?.previousValue?.model_selector_state?.find(e=>e.id===t);if(s&&LB(i)&&WB.get(i)?.scope===h&&!jt(claudexModelPreferenceContext)&&n.setQueryData(r,e=>{let n=e?.model_selector_state?.find(e=>e.id===t);return n?.model===i.model&&n?.extra_option===s.extra_option?BB(e,{id:t,model:s.model,selection_source:s.selection_source,hub_default_model:s.hub_default_model,thinking:s.thinking}):e}),RB(e,i)&&_(i,claudexModelPreferenceContext)){g.current?.send({extra_option:i.extra_option});return}if(!LB(i)&&("model"in i||"thinking"in i)&&claudexModelPreferenceNoticeRef.current.active&&_(i,claudexModelPreferenceContext)&&iD(e)){claudexModelPreferenceNoticeRef.current.notify(e,{genericIfHidden:!0});const claudexModelPreferenceCache=n.getMutationCache(),claudexModelPreferenceWaiting=claudexModelPreferenceNoticeRef.current.waiting;let claudexModelPreferenceUnsubscribe;const claudexModelPreferenceCancel=()=>{claudexModelPreferenceUnsubscribe?.(),claudexModelPreferenceWaiting.delete(claudexModelPreferenceCancel)},claudexModelPreferenceSettle=()=>{if(!claudexModelPreferenceNoticeRef.current.active||!_(i,claudexModelPreferenceContext)){claudexModelPreferenceCancel();return}claudexModelPreferenceCache.findAll({status:"pending"}).length===0&&(claudexModelPreferenceCancel(),void o({ambient:!0,cancelRefetch:!0}).catch(()=>{}))};claudexModelPreferenceUnsubscribe=claudexModelPreferenceCache.subscribe(claudexModelPreferenceSettle),claudexModelPreferenceWaiting.add(claudexModelPreferenceCancel),claudexModelPreferenceSettle()}"model"in i&&TB("failure",{error:e,surface:t,model:i.model,initiator:i.initiator})},',
  },
];

const targetSpec = {
  label: "model-preference-feedback",
  includes: [
    "function YB(e){let $=J9(94),",
    "/model_selector_state/",
    'errorCode==="model_not_selectable"',
  ],
};

const sha = (value) => createHash("sha256").update(value).digest("hex");

function matchesSpec(source) {
  return targetSpec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, name) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Model preference feedback anchor mismatch: " + name);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error(
        "Model preference feedback requires an explicit unlinked assembly output",
      );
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

export function deriveOfficialModelPreferenceFeedbackModule(file, source) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  if (!matchesSpec(source) && base !== modelPreferenceFeedbackTarget) {
    return source;
  }
  let output = source;
  for (const rule of modelPreferenceFeedbackRules) {
    output = replaceOnce(output, rule.before, rule.after, rule.name);
  }
  return output;
}

const manifestFor = (file, inputSha256, outputSha256) => ({
  revision: modelPreferenceFeedbackRevision,
  modules: [{ file, inputSha256, outputSha256 }],
});

export function applyOfficialModelPreferenceFeedback(dirOrIndex) {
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
      throw Error("Model preference feedback requires an unlinked module file");
    }
  }
  const value = deriveOfficialModelPreferenceFeedbackModule(file, source);
  index.set(file, value);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), value);
  }
  return manifestFor(file, sha(source), sha(value));
}

export function verifyOfficialModelPreferenceFeedbackManifest(
  manifest,
  files,
  outputSha256,
) {
  if (
    !manifest ||
    manifest.revision !== modelPreferenceFeedbackRevision ||
    !Array.isArray(manifest.modules) ||
    manifest.modules.length !== 1
  ) {
    throw Error("Model preference feedback manifest mismatch");
  }
  const mod = manifest.modules[0];
  const expected = outputSha256 ?? mod.outputSha256;
  if (!/^[a-f0-9]{64}$/.test(expected ?? "") || mod.outputSha256 !== expected) {
    throw Error("Model preference feedback manifest mismatch");
  }
  const rows = files.filter((row) => row.path === "assets/v1/" + mod.file);
  if (rows.length !== 1 || rows[0].sha256 !== expected) {
    throw Error("Model preference feedback output mismatch");
  }
}

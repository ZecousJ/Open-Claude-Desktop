import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const key = "claudex_incognito_draft";
const sha = (source) => createHash("sha256").update(source).digest("hex");

const roleSpecs = {
  lifecycle: {
    label: "incognito-uploads/lifecycle",
    includes: [
      "__claudexDiscardTemporaryConversation",
      "incognito_temporary_conversation_uuid",
      "__claudexIncognitoRouteUuid",
    ],
  },
  uploader: {
    label: "incognito-uploads/uploader",
    includes: [
      'let o=new FormData;return o.append("file",Aj(t),cj(t)),n(o),Mj(e,o,r)',
      "clientUploadId,i?.announceUpload",
    ],
  },
  fallback: {
    label: "incognito-uploads/fallback",
    includes: [
      "let c=i?`/api/organizations/${r}/projects/${i}/upload`:`/api/${r}/upload`,l=await e(c,{method:\"POST\",body:s,signal:a,fetchImpl:o&&CN(s,a,o)});",
    ],
  },
};

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, label) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Incognito upload anchor mismatch: " + label);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Recovered official sources are immutable.");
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

function findUniqueChunk(index, spec) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(source, spec)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function detectRole(source) {
  for (const [role, spec] of Object.entries(roleSpecs)) {
    if (matchesSpec(source, spec)) return role;
  }
  return null;
}

export function deriveOfficialIncognitoUploads(_name, source) {
  if (typeof source !== "string") return source;
  const role = detectRole(source);
  if (!role) return source;
  if (role === "fallback") {
    return replaceOnce(
      source,
      'let c=i?`/api/organizations/${r}/projects/${i}/upload`:`/api/${r}/upload`,l=await e(c,{method:"POST",body:s,signal:a,fetchImpl:o&&CN(s,a,o)});',
      'let c=i?`/api/organizations/${r}/projects/${i}/upload`:`/api/${r}/upload`;window.__claudexMarkIncognitoUpload?.(c,s);let l=await e(c,{method:"POST",body:s,signal:a,fetchImpl:o&&CN(s,a,o)});',
      "fallback/upload",
    );
  }
  if (role === "uploader") {
    return replaceOnce(
      source,
      'let o=new FormData;return o.append("file",Aj(t),cj(t)),n(o),Mj(e,o,r)',
      'let o=new FormData;return o.append("file",Aj(t),cj(t)),n(o),window.__claudexMarkIncognitoUpload?.(e,o),Mj(e,o,r)',
      "uploader/Rj",
    );
  }
  // role === "lifecycle"
  source = replaceOnce(
    source,
    "const attempt = { accountUuid: context.accountUuid, orgUuid: target.orgUuid, uuid: target.uuid };",
    "const attempt = { accountUuid: context.accountUuid, orgUuid: target.orgUuid, uuid: target.uuid, draftId: target.draftId };",
    "lifecycle/attempt",
  );
  source = replaceOnce(
    source,
    '{ method: "POST" },',
    '{ method: "POST", ...(attempt.draftId ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draftId: attempt.draftId }) } : {}) },',
    "lifecycle/fetch-body",
  );
  source = replaceOnce(
    source,
    "if (finishCurrent) finish();",
    `if (finishCurrent) { if (attempt.draftId) Ie().removeItem("${key}"); finish(); }`,
    "lifecycle/clear-draft",
  );
  source = replaceOnce(
    source,
    "if(!(e&&(Xc()||Mc()||Pn()))&&!(!e&&B())){",
    "const explicitPrivateRoute=Ef(new URLSearchParams(location.search))&&!!__claudexIncognitoRouteUuid(location.pathname);if(!(e&&(Xc()||Mc()||Pn()))&&!(!e&&B()&&!explicitPrivateRoute)){",
    "lifecycle/private-route",
  );
  source = replaceOnce(
    source,
    "const saved=Sf();if(saved)return saved;const uuid=__claudexIncognitoRouteUuid(window.location.pathname);return uuid&&W(uuid)&&Ef(new URLSearchParams(window.location.search))?{uuid,orgUuid:r.current}:null;",
    "const saved=Sf();const draftId=__claudexPrivateDraft(r.current,false);if(saved)return{...saved,draftId};const uuid=__claudexIncognitoRouteUuid(window.location.pathname);if(uuid&&W(uuid)&&Ef(new URLSearchParams(window.location.search)))return{uuid,orgUuid:r.current,draftId};return draftId?{uuid:draftId,orgUuid:r.current,draftId}:null;",
    "lifecycle/read-temporary",
  );
  return (
    source +
    `
function __claudexPrivateDraft(org, create) {
  if (!org) return;
  const storage = Ie();
  let prior;
  try { prior = JSON.parse(storage.getItem("${key}") ?? "null"); } catch {}
  if (prior?.org === org && typeof prior.id === "string") return prior.id;
  if (!create) return;
  const id = crypto.randomUUID();
  storage.setItem("${key}", JSON.stringify({ org, id }));
  return id;
}
window.__claudexMarkIncognitoUpload = (address, form) => {
  const url = new URL(address, location.origin);
  const match = /^\\/api\\/([a-f0-9-]{36})\\/upload$/i.exec(url.pathname);
  if (url.origin !== location.origin || !match) return;
  const route = __claudexIncognitoRouteUuid(location.pathname), saved = Sf();
  const active = ((location.pathname === "/new" || !!route) && Ef(new URLSearchParams(location.search))) ||
    (!!route && saved?.orgUuid === match[1] && saved.uuid === route);
  if (active) form.set("${key}", __claudexPrivateDraft(match[1], true));
};
`
  );
}

export function applyOfficialIncognitoUploads(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = [
    findUniqueChunk(index, roleSpecs.lifecycle),
    findUniqueChunk(index, roleSpecs.uploader),
    findUniqueChunk(index, roleSpecs.fallback),
  ];
  const rows = resolved.map(({ file, source }) => ({
    file,
    source: deriveOfficialIncognitoUploads(file, source),
  }));
  for (const row of rows) {
    index.set(row.file, row.source);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, row.file), row.source);
    }
  }
  return Object.fromEntries(rows.map(({ file, source }) => [file, sha(source)]));
}

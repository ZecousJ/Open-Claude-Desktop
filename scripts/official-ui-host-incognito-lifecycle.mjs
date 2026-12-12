/** Await disposal of the exact official temporary conversation before its existing exit transition. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostIncognitoLifecycleRevision =
  "claudex-incognito-explicit-exit-v3-official-18";

const lifecycleChunk = "shared-48-CmOCSwng.js";

export const hostIncognitoLifecycleOriginalHashes = {
  [lifecycleChunk]:
    "f594d3dc4497e5a9a291278cb9afe5a90d4808ce4d46e847115630b3f594b0c5",
};
export const hostIncognitoLifecycleInputHashes = {
  ...hostIncognitoLifecycleOriginalHashes,
};

// Keep this literal stable across minified/bundled verifier builds.
export const hostIncognitoLifecycleSource = `async function __claudexDiscardTemporaryConversation(state, readTemporary, readOrganization, finish) {
  const target = readTemporary();
  if (!target) { finish(); return; }
  const context = state.context;
  if (!state.active || typeof target.orgUuid !== "string" || !target.orgUuid || target.orgUuid !== context.orgUuid || target.orgUuid !== readOrganization()) return;
  if (state.pending) return;
  const attempt = { accountUuid: context.accountUuid, orgUuid: target.orgUuid, uuid: target.uuid };
  state.pending = attempt;
  const isCurrent = () => {
    const current = readTemporary();
    return state.active && state.pending === attempt &&
      state.context.accountUuid === attempt.accountUuid && state.context.orgUuid === attempt.orgUuid &&
      readOrganization() === attempt.orgUuid && current?.orgUuid === attempt.orgUuid && current?.uuid === attempt.uuid;
  };
  let succeeded = false;
  try {
    const response = await fetch(
      \`/api/organizations/\${encodeURIComponent(attempt.orgUuid)}/chat_conversations/\${encodeURIComponent(attempt.uuid)}/discard_incognito\`,
      { method: "POST" },
    );
    if (!isCurrent()) return;
    if (response.status !== 204) throw new Error("Incognito cleanup failed");
    succeeded = true;
  } catch {
    if (isCurrent()) state.context.addError(state.context.intl.formatMessage({
      defaultMessage: "Something went wrong", id: "JqiqNj0Ooi",
    }));
  } finally {
    const finishCurrent = succeeded && isCurrent();
    if (state.pending === attempt) state.pending = null;
    if (finishCurrent) finish();
  }
}
`;

export const hostIncognitoLifecycleRules = [
  {
    file: lifecycleChunk,
    name: "original-temporary-route-parser",
    before: "mT as Ai,",
    after: "gT as __claudexIncognitoRouteUuid,mT as Ai,",
  },
  {
    file: lifecycleChunk,
    name: "incognito-exit-owner-context",
    before:
      "function Of(e){let $=J9(41),{children:t}=e,n=Xe(),r=m(n);M(()=>{r.current=n},x(n));",
    after:
      "function Of(e){let $=J9(41),{children:t}=e,{account:__claudexIncognitoAccount}=Y(),__claudexIncognitoErrors=fr(),__claudexIncognitoIntl=Z(),__claudexIncognitoExit=m({active:!0,pending:null,context:null}),n=Xe(),r=m(n);const __claudexPreviousIncognitoOwner=__claudexIncognitoExit.current.context;if(__claudexPreviousIncognitoOwner&&(__claudexPreviousIncognitoOwner.accountUuid!==__claudexIncognitoAccount?.uuid||__claudexPreviousIncognitoOwner.orgUuid!==n))__claudexIncognitoExit.current.pending=null;__claudexIncognitoExit.current.context={accountUuid:__claudexIncognitoAccount?.uuid,orgUuid:n,addError:__claudexIncognitoErrors.addError,intl:__claudexIncognitoIntl};M(()=>{__claudexIncognitoExit.current.active=!0;return()=>{__claudexIncognitoExit.current.active=!1;__claudexIncognitoExit.current.pending=null;}},[]);M(()=>{r.current=n},x(n));",
  },
  {
    file: lifecycleChunk,
    name: "await-explicit-incognito-exit",
    before:
      'let V=N3($,17,ne,B,i,e=>{if(e&&(Xc()||Mc()||Pn())||!e&&B())return;let t=[window.location.pathname,Pt()].some(Ai);if(!e&&(t||ne())){v(null),(t||Bi())&&hl(i,"/new","page_control");return}if(e&&Wc(),f(e),k(!0),e||Kc(!1),v(null),e)i.push("?incognito");else{let e=new URLSearchParams(window.location.search);e.delete("incognito");let t=e.toString();i.push(`${window.location.pathname}${t?`?${t}`:""}`,void 0)}}),',
    after:
      'let V=N3($,17,ne,B,i,async e=>{if(!(e&&(Xc()||Mc()||Pn()))&&!(!e&&B())){const __claudexFinishIncognitoExit=()=>{let t=[window.location.pathname,Pt()].some(Ai);if(!e&&(t||ne())){v(null),(t||Bi())&&hl(i,"/new","page_control");return}if(e&&Wc(),f(e),k(!0),e||Kc(!1),v(null),e)i.push("?incognito");else{let e=new URLSearchParams(window.location.search);e.delete("incognito");let t=e.toString();i.push(`${window.location.pathname}${t?`?${t}`:""}`,void 0)}};if(e!==!1)return __claudexFinishIncognitoExit();return await __claudexDiscardTemporaryConversation(__claudexIncognitoExit.current,()=>{const saved=Sf();if(saved)return saved;const uuid=__claudexIncognitoRouteUuid(window.location.pathname);return uuid&&W(uuid)&&Ef(new URLSearchParams(window.location.search))?{uuid,orgUuid:r.current}:null;},()=>r.current,__claudexFinishIncognitoExit);}}),',
  },
];

const targetSpec = {
  label: "host-incognito-lifecycle",
  includes: [
    'incognito_temporary_conversation_uuid',
    'i.push("?incognito")',
    'hl(i,"/new","page_control")',
  ],
};

const sha = (source) => createHash("sha256").update(source).digest("hex");

function matchesSpec(source) {
  return targetSpec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, name) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Pinned incognito lifecycle anchor mismatch: " + name);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Recovered sources are immutable");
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

export function deriveOfficialUiHostIncognitoLifecycleModule(file, source) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  if (!matchesSpec(source) && base !== lifecycleChunk) return source;
  let result = source;
  for (const rule of hostIncognitoLifecycleRules) {
    result = replaceOnce(result, rule.before, rule.after, rule.name);
  }
  return result + "\n" + hostIncognitoLifecycleSource;
}

export function applyOfficialUiHostIncognitoLifecycle(dirOrIndex) {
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
    const location = path.join(index.dir, file);
    if (fs.lstatSync(location).isSymbolicLink()) {
      throw Error("Incognito lifecycle output symlink rejected");
    }
  }
  const output = deriveOfficialUiHostIncognitoLifecycleModule(file, source);
  index.set(file, output);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), output);
  }
  return {
    revision: hostIncognitoLifecycleRevision,
    modules: [
      {
        file,
        originalSha256: hostIncognitoLifecycleOriginalHashes[file] ?? sha(source),
        inputSha256: sha(source),
        outputSha256: sha(output),
        rules: hostIncognitoLifecycleRules.map((rule) => rule.name),
      },
    ],
  };
}

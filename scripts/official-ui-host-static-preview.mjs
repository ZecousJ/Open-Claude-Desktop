/** Connect saved Chat revisions, Markdown review and publishing availability to the original drawer. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const drawerFile = "cbaae0d6d-BKsDhciH.js";
const publishModal = "c147e6f61-BGRatV-m.js";
const defaultAccountChunk = "shared-0-Bs78JH-j.js";
const defaultToastChunk = "shared-1-qLGsD3NA.js";

export const hostStaticPreviewRevision = "claudex-static-preview-v7";

export const hostStaticPreviewInputHashes = {
  [drawerFile]:
    "1512030e4eb40fa49b14c25f34a65b1b8e1e78e165592716850ba205cb93a171",
  [publishModal]:
    "469102f3379023cadd2b49822274622d16be14b61b03716d9d34cc6acb16cec0",
};

export const hostStaticPreviewOriginalHashes = {
  [drawerFile]:
    "1512030e4eb40fa49b14c25f34a65b1b8e1e78e165592716850ba205cb93a171",
  [publishModal]:
    "469102f3379023cadd2b49822274622d16be14b61b03716d9d34cc6acb16cec0",
};

/** Exact resolved drawer version, never the route hint or latest-version fallback. */
// Canonical emitted bytes: never serialize a function after a build tool rewrites it.
export const staticDrawerSelectionSource =
  "function __claudexDrawerSelection({organizationId,conversationId,versionId,rows,shared,temporary}) {\n const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;\n if(shared||temporary||![organizationId,conversationId,versionId].every(x=>typeof x==='string'&&uuid.test(x))||!Array.isArray(rows))return null;\n const matches=rows.filter(row=>row&&row.uuid===versionId);\n if(matches.length!==1)return null;\n const row=matches[0];\n if(row.conversation_uuid!==conversationId||typeof row.artifact_uuid!=='string'||!uuid.test(row.artifact_uuid)||typeof row.artifact_type!=='string'||!row.artifact_type)return null;\n return{organizationId,conversationId,artifactId:row.artifact_uuid,versionId:row.uuid,type:row.artifact_type};\n}";

const linkChatArtifactVersionsSource = `function __claudexLinkChatArtifactVersions(artifact, rows) {
  const byNumber = new Map();
  for (const row of rows ?? []) {
    if (row.artifact_identifier === artifact.id) byNumber.set(row.version_number, row);
  }
  if (!byNumber.size) return artifact;
  const versions = artifact.versions.map((version, index) => {
    const row = byNumber.get(index + 1);
    if (version.uuid || !row || row.message_uuid !== version.message ||
        row.result_state.trimStart() !== version.resultState) return version;
    return { ...version, uuid: row.uuid, version_number: row.version_number };
  });
  return { ...artifact, versions };
}`;

export const hostStaticPreviewRules = [
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-saved-version-identity",
    before:
      "function Jr(e,t){let $=J9(5),n=J1($,0,t)?K1($,0,t,Wr(t)):$[1];return J2($,2,e,n)?K2($,2,e,n,e?qr(e,n):Ur):$[4]}",
    after: `${linkChatArtifactVersionsSource}
function Jr(e,t){let $=J9(5),n=J1($,0,t)?K1($,0,t,Wr(t)):$[1];return J2($,2,e,n)?K2($,2,e,n,e?qr(__claudexLinkChatArtifactVersions(e,t),n):Ur):$[4]}`,
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-review-and-publish-context",
    before: "function ci(e){let $=J9(479),",
    after:
      "function ci(e){const __claudexArtifactContext=__claudexActiveOrganization();const {account:__claudexArtifactAccount}=__claudexArtifactContext;const __claudexPublication=__claudexPublishingCapability(__claudexArtifactContext);let $=J9(479),",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-review-own-saved-markdown",
    before: "vo=!!_o&&!po&&q?.type===G.Markdown,",
    after:
      'vo=(__claudexArtifactAccount?.claudex_host_authentication?.status!=="authenticated"||__claudexArtifactAccount?.claudex_chat_artifact_review===true)&&(!!_o||__claudexArtifactAccount?.claudex_chat_artifact_review===true&&!M&&!le&&!wn&&!!O&&!!Z&&Et&&X===q.versions.length-1)&&!po&&q?.type===G.Markdown,',
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-reload-versions-after-completion",
    before:
      "h(()=>{if(tr){Qr.current=!0;return}Qr.current&&(Qr.current=f&&!Et,yt())},d(tr,f,Et,yt));",
    after:
      "h(()=>{if(f){Qr.current=!0;return}Qr.current&&(Qr.current=!1,yt())},d(f,yt));",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-published-link-by-version",
    before:
      "Hr=J3($,96,Dr,Vr,J)?K3($,96,Dr,Vr,J,_t(Vr,{versionUuid:J,messageUuid:Dr})?.publishedArtifactUuid):$[99],",
    after:
      "__claudexPublished=__claudexPublication?.supported&&J?Qn?.find(row=>row.artifact_version_uuid===J&&!row.deleted):void 0,Hr=__claudexPublication?.supported?__claudexPublished?.published_artifact_uuid:J3($,96,Dr,Vr,J)?K3($,96,Dr,Vr,J,_t(Vr,{versionUuid:J,messageUuid:Dr})?.publishedArtifactUuid):$[99],",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-unpublished-version",
    before:
      "!!e?.published_artifact_uuid&&!!e.published_artifact_deleted_at||",
    after:
      "!!e?.claudex_previously_unpublished||Qn?.some(row=>row.artifact_version_uuid===e?.uuid&&row.deleted&&row.artifact_uuid===e?.artifact_uuid)||!!e?.published_artifact_uuid&&!!e.published_artifact_deleted_at||",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-publish-exact-saved-version",
    before: "ms=J2($,324,fs,ps)?K2($,324,fs,ps,hi(fs,ps)):$[326],",
    after:
      '__claudexCanPublish=!M&&!le&&!wn&&__claudexPublication?.can_publish===true&&Gr(J)?.claudex_can_publish===true,ms=__claudexPublication?.supported&&!__claudexPublished&&!__claudexCanPublish?"host_unavailable":J2($,324,fs,ps)?K2($,324,fs,ps,hi(fs,ps)):$[326],',
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-publish-modal-hosted-link",
    before:
      "publishedArtifactUuid:Hr,liveLinkCount:dt(Vr),liveSandboxRef:we,canPublish:Vn",
    after:
      "publishedArtifactUuid:Hr,publishedArtifactUrl:__claudexPublished?.url,liveLinkCount:__claudexPublication?.supported?Qn?.filter(row=>row.artifact_uuid===Z&&!row.deleted).length:dt(Vr),liveSandboxRef:we,canPublish:Vn&&(!__claudexPublication?.supported||__claudexCanPublish)",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-publish-host-capability",
    before: "function Ci(e){let $=J9(267),",
    after:
      "function Ci(e){const __claudexPublishBlocked=__claudexPublishingUnavailable(__claudexActiveOrganization());let $=J9(267),",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-publish-check-and-action",
    before:
      "publishCheck:de,publishedArtifactUuid:fe,projectParams:pe,onClose:L,openPublishModal:me,",
    after:
      "publishCheck:__claudexOriginalPublishCheck,publishedArtifactUuid:fe,projectParams:pe,onClose:L,openPublishModal:__claudexOriginalPublishOpen,",
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-publish-memo-inputs",
    before:
      'openResetStorageModal:xe}=e,z=et(),Ce=tn("toolResultMarkersTrusted"),',
    after:
      'openResetStorageModal:xe}=e,de=__claudexPublishBlocked?"host_unavailable":__claudexOriginalPublishCheck,me=__claudexPublishBlocked?__claudexBlockedPublish:__claudexOriginalPublishOpen,z=et(),Ce=tn("toolResultMarkersTrusted"),',
  },
  {
    file: drawerFile,
    role: "drawer",
    name: "chat-artifact-publish-visible-reason",
    before:
      "return G2($,266,t(Yt,{ref:$e,isHidden:wt,keepsLine:nt,keepsUnderOneTab:Tt,label:Et,onClose:Dt,closeLabel:Ct,actions:At,children:d($r,xt,jt,Mt)}))}",
    after:
      "return s(__claudexPublishingNotice,{blocked:__claudexPublishBlocked,children:G2($,266,t(Yt,{ref:$e,isHidden:wt,keepsLine:nt,keepsUnderOneTab:Tt,label:Et,onClose:Dt,closeLabel:Ct,actions:At,children:d($r,xt,jt,Mt)}))})}",
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-copy-created-hosted-url",
    before: "p(`${g}/public/artifacts/${n}`)",
    after: "p(e.url??`${g}/public/artifacts/${n}`)",
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-service-policy",
    pattern:
      /children:a\(z,\{defaultMessage:"(?:Anthropic|Claudex)[^"]+",id:"\+u2TKb8TWf",values:\{link:Se\}\}\)/g,
    replace: (match) =>
      `children:a(__claudexPublicationPolicy,{children:${match.slice("children:".length)}})`,
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-publish-modal-url-prop",
    before: "publishedArtifactUuid:h,liveLinkCount:g,",
    after:
      "publishedArtifactUuid:h,publishedArtifactUrl:__claudexPublishedUrl,liveLinkCount:g,",
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-show-hosted-url",
    before: "k=`${x}/public/artifacts/${h}`,",
    after: "k=__claudexPublishedUrl??`${x}/public/artifacts/${h}`,",
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-manage-hosted-link",
    before: 'publishedLink:k,surface:"publish_modal",',
    after:
      'publishedLink:k,hostedLink:!!__claudexPublishedUrl,surface:"publish_modal",',
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-native-open-context",
    before: "function Ce(r){let $=J9(36),",
    after:
      "function Ce(r){const {activeOrganization,account}=__claudexActiveOrganization();const {addError}=__claudexUseToast();let $=J9(36),",
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-native-open-link",
    before:
      'a(S,{dir:"ltr",className:"text-primary truncate text-body",href:o,routerOptions:F,children:o})',
    after:
      'a(S,{dir:"ltr",className:"text-primary truncate text-body",href:o,target:r.hostedLink&&account?.claudex_artifact_publishing?.web_open?"_blank":void 0,rel:r.hostedLink&&account?.claudex_artifact_publishing?.web_open?"noopener noreferrer":void 0,onClick:r.hostedLink&&!account?.claudex_artifact_publishing?.web_open?event=>{event.preventDefault();fetch(`/api/organizations/${activeOrganization?.uuid}/published_artifacts/${i}/open`,{method:"POST"}).then(response=>{if(!response.ok)throw Error("Hosted link unavailable")}).catch(()=>addError("Couldn\u2019t open this link. Copy it and try opening it in your browser."))}:void 0,routerOptions:F,children:o})',
  },
  {
    file: publishModal,
    role: "publishModal",
    name: "chat-artifact-hosted-link-embed-control",
    before: "ne=E&&y,",
    after: "ne=E&&y&&!__claudexPublishedUrl,",
  },
];

const sha = (x) => createHash("sha256").update(x).digest("hex");

function isChunkIndex(target) {
  return (
    target !== null &&
    typeof target === "object" &&
    typeof target.get === "function" &&
    typeof target.set === "function" &&
    typeof target.entries === "function"
  );
}

function loadChunkEntries(dirOrIndex) {
  if (isChunkIndex(dirOrIndex)) {
    return [...dirOrIndex.entries()];
  }
  const directory = fs.realpathSync(dirOrIndex);
  if (directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const files = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".js"))
    .sort();
  return files.map((file) => {
    const target = path.join(directory, file);
    if (fs.lstatSync(target).isSymbolicLink()) {
      throw Error("Symlink output rejected");
    }
    return [file, fs.readFileSync(target, "utf8")];
  });
}

function resolveUniqueChunk(entries, label, predicate) {
  const matches = entries.filter(([file, source]) => predicate(source, file));
  if (matches.length !== 1) {
    throw Error(
      `Pinned static preview chunk resolution mismatch for ${label}: expected 1, got ${matches.length} (${matches.map(([f]) => f).join(", ")})`,
    );
  }
  return matches[0];
}

function detectRole(name, source) {
  if (
    name === drawerFile ||
    (source.includes("function ci(e){let $=J9(479),") &&
      source.includes("publishedArtifactUuid:Hr,liveLinkCount:dt(Vr)"))
  ) {
    return "drawer";
  }
  if (
    name === publishModal ||
    (source.includes('id:"+u2TKb8TWf"') &&
      source.includes("publishedArtifactUuid:h,liveLinkCount:g,"))
  ) {
    return "publishModal";
  }
  return null;
}

function applyRule(source, rule) {
  if (rule.pattern) {
    const matches = [...source.matchAll(rule.pattern)];
    if (matches.length !== 1) {
      throw Error("Pinned static preview anchor mismatch: " + rule.name);
    }
    const match = matches[0];
    const replacement = rule.replace(match[0]);
    return (
      source.slice(0, match.index) +
      replacement +
      source.slice(match.index + match[0].length)
    );
  }
  const at = source.indexOf(rule.before);
  if (at < 0 || source.indexOf(rule.before, at + rule.before.length) !== -1) {
    throw Error("Pinned static preview anchor mismatch: " + rule.name);
  }
  return (
    source.slice(0, at) + rule.after + source.slice(at + rule.before.length)
  );
}

function transformRole(role, source, imports = {}) {
  let next = source;
  for (const rule of hostStaticPreviewRules.filter((r) => r.role === role)) {
    next = applyRule(next, rule);
  }
  const accountFile = imports.accountFile ?? defaultAccountChunk;
  const accountExport = imports.accountExport ?? "Eh";
  const toastFile = imports.toastFile ?? defaultToastChunk;
  const toastExport = imports.toastExport ?? "wT";
  if (role === "drawer") {
    return (
      'import {publishingCapability as __claudexPublishingCapability,publishingUnavailable as __claudexPublishingUnavailable,blockedPublish as __claudexBlockedPublish,PublishingUnavailableNotice as __claudexPublishingNotice} from "./claudex-host-artifact-publishing.js";\n' +
      `import {${accountExport} as __claudexActiveOrganization} from "./${accountFile}";\n` +
      next
    );
  }
  if (role === "publishModal") {
    return (
      'import {PublicationPolicy as __claudexPublicationPolicy} from "./claudex-host-artifact-publishing.js";\n' +
      `import {${accountExport} as __claudexActiveOrganization} from "./${accountFile}";\n` +
      `import {${toastExport} as __claudexUseToast} from "./${toastFile}";\n` +
      next
    );
  }
  return next;
}

export function deriveOfficialUiHostStaticPreviewModule(name, source) {
  const role = detectRole(name, source);
  if (!role) return source;
  return transformRole(role, source);
}

export function applyOfficialUiHostStaticPreview(dirOrIndex) {
  const indexMode = isChunkIndex(dirOrIndex);
  const directory = indexMode ? null : fs.realpathSync(dirOrIndex);
  if (!indexMode && directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const entries = loadChunkEntries(dirOrIndex);

  const [resolvedDrawer, drawerSource] = resolveUniqueChunk(
    entries,
    "artifact-drawer",
    (source) =>
      source.includes("function ci(e){let $=J9(479),") &&
      source.includes("publishedArtifactUuid:Hr,liveLinkCount:dt(Vr)"),
  );
  const [resolvedPublishModal, publishModalSource] = resolveUniqueChunk(
    entries,
    "artifact-publish-modal",
    (source) =>
      source.includes('id:"+u2TKb8TWf"') &&
      source.includes("publishedArtifactUuid:h,liveLinkCount:g,"),
  );
  const [accountFile, accountSource] = resolveUniqueChunk(
    entries,
    "active-organization-account",
    (source) =>
      source.includes("Must call inside CurrentAccountProvider") &&
      source.includes("activeOrganization:"),
  );
  const accountExport =
    accountSource
      .slice(accountSource.lastIndexOf("export{"))
      .match(/\b(\w+)\s+as\s+(Eh)\b/)?.[2] ??
    (() => {
      const m = accountSource.match(
        /\b(\w+)=\(\)=>\{[^}]*Must call inside CurrentAccountProvider/,
      );
      if (m) {
        return accountSource
          .slice(accountSource.lastIndexOf("export{"))
          .match(new RegExp(`\\b${m[1]}\\s+as\\s+(\\w+)\\b`))?.[1];
      }
      return "Eh";
    })();

  const [toastFile, toastSource] = resolveUniqueChunk(
    entries,
    "toast-hook",
    (source) => source.includes("Must be called within ErrorsProvider"),
  );
  const toastExport =
    toastSource
      .slice(toastSource.lastIndexOf("export{"))
      .match(/\b(\w+)\s+as\s+(wT)\b/)?.[2] ??
    (() => {
      const m = toastSource.match(
        /function\s+(\w+)\(\)\{[^}]*Must be called within ErrorsProvider/,
      );
      if (m) {
        return toastSource
          .slice(toastSource.lastIndexOf("export{"))
          .match(new RegExp(`\\b${m[1]}\\s+as\\s+(\\w+)\\b`))?.[1];
      }
      return "wT";
    })();

  const imports = {
    accountFile,
    accountExport,
    toastFile,
    toastExport,
  };

  const rows = [
    {
      role: "drawer",
      file: resolvedDrawer,
      input: drawerSource,
      output: transformRole("drawer", drawerSource, imports),
    },
    {
      role: "publishModal",
      file: resolvedPublishModal,
      input: publishModalSource,
      output: transformRole("publishModal", publishModalSource, imports),
    },
  ];

  for (const row of rows) {
    if (indexMode) {
      dirOrIndex.set(row.file, row.output);
    } else {
      const target = path.join(directory, row.file);
      if (fs.lstatSync(target).isSymbolicLink()) {
        throw Error("Symlink output rejected");
      }
      fs.writeFileSync(target, row.output);
    }
  }

  return {
    revision: hostStaticPreviewRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256:
        hostStaticPreviewOriginalHashes[row.file] ?? sha(row.input),
      inputSha256: sha(row.input),
      outputSha256: sha(row.output),
      rules: hostStaticPreviewRules
        .filter((entry) => entry.role === row.role)
        .map((entry) => entry.name),
    })),
  };
}

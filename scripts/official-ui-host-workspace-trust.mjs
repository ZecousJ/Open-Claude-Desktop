import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostWorkspaceTrustRevision = "claudex-workspace-trust-scope-v3";

const trustQueryFile = "ce2cf86ad-DcrPaRwa.js";
const trustStoreFile = "cff937db2-EsomZNxa.js";
const trustGateFile = "c516e93ca-DvEhaqHK.js";
const trustDialogFile = "c165c93f1-Bl4oB-L4.js";
const codePageFile = "cd96f2f13-5LkiueD2.js";
const sendTrustFile = "c6b8adeaf-BJMzU8Oz.js";
const customizeFile = "c76f00e40-D8-gWg81.js";

const chunkSpecs = {
  trustQuery: {
    label: "workspace-trust-query",
    includes: [
      'return e("epitaxy","workspace-trust",h(n),t)',
      "m.getState().requestTrustOutcome(n,a.sources,r,{gateId:i?.gateId??t,alsoSends:i?.alsoSends,requestedBy:i?.requestedBy})",
    ],
  },
  trustStore: {
    label: "workspace-trust-store",
    includes: [
      'Symbol("workspace-trust-prompt")',
      "sources:Array.from(new Set([...c.sources,...a])),",
    ],
  },
  trustGate: {
    label: "workspace-trust-gate",
    includes: [
      "g.getState().requestTrustOutcome(t,i.sources,n,{requestedBy:r})",
      "isOpen:!0,workspace:L.cwd,isRemote:Y,",
    ],
  },
  trustDialog: {
    label: "workspace-trust-dialog",
    includes: [
      'id:"H6oNwW+m7/"',
      'data-testid":"trust-dialog-folder"',
      "function Y(c){let $=J9(46),{isOpen:u,workspace:d,",
    ],
  },
  codePage: {
    label: "workspace-trust-code-page",
    includes: [
      "q({cwd:t,sources:r.sources,targetBranch:e})",
      'raisedBy:"branch_switch"',
    ],
  },
  sendTrust: {
    label: "workspace-trust-send",
    includes: [
      "ccd_send_check_trust",
      "e.trusted||n(a,e.sources,o).then(",
    ],
  },
  customize: {
    label: "workspace-trust-customize",
    includes: [
      "ccd_customize_check_trust",
      'raisedBy:"plugins_picker"',
    ],
  },
};

export const hostWorkspaceTrustOriginalHashes = {
  [trustQueryFile]: "semantic-18.35363.2",
  [trustStoreFile]: "semantic-18.35363.2",
  [trustGateFile]: "semantic-18.35363.2",
  [trustDialogFile]: "semantic-18.35363.2",
  [codePageFile]: "semantic-18.35363.2",
  [sendTrustFile]: "semantic-18.35363.2",
  [customizeFile]: "semantic-18.35363.2",
};
export const hostWorkspaceTrustInputHashes = {
  [trustQueryFile]: "semantic-18.35363.2",
  [trustStoreFile]: "semantic-18.35363.2",
  [trustGateFile]: "semantic-18.35363.2",
  [trustDialogFile]: "semantic-18.35363.2",
  [codePageFile]: "semantic-18.35363.2",
  [sendTrustFile]: "semantic-18.35363.2",
  [customizeFile]: "semantic-18.35363.2",
};

export const hostWorkspaceTrustMessages = {
  "de-DE": "Das Vertrauen gilt für das gesamte Repository unter {root}.",
  "es-419": "La confianza se aplica a todo el repositorio en {root}.",
  "es-ES": "La confianza se aplica a todo el repositorio en {root}.",
  "fr-FR": "La confiance s’applique à l’ensemble du dépôt situé dans {root}.",
  "hi-IN": "भरोसा {root} पर मौजूद पूरी रिपॉज़िटरी पर लागू होता है।",
  "id-ID": "Kepercayaan berlaku untuk seluruh repositori di {root}.",
  "it-IT": "L’attendibilità si applica all’intero repository in {root}.",
  "ja-JP": "信頼は {root} にあるリポジトリ全体に適用されます。",
  "ko-KR": "신뢰는 {root}에 있는 전체 저장소에 적용됩니다.",
  "pt-BR": "A confiança se aplica a todo o repositório em {root}.",
  "zh-CN": "信任将应用于位于 {root} 的整个仓库。",
};

export const hostWorkspaceTrustRules = [
  {
    file: trustQueryFile,
    role: "trustQuery",
    name: "ssh-trust-query-identity",
    before: 'return e("epitaxy","workspace-trust",h(n),t)',
    after:
      'return e("epitaxy","workspace-trust",h(n),t,...(n?.kind==="ssh"?[n.sshIdentityFile??""]:[]))',
  },
  {
    file: trustQueryFile,
    role: "trustQuery",
    name: "checked-root-display",
    before:
      "{gateId:i?.gateId??t,alsoSends:i?.alsoSends,requestedBy:i?.requestedBy})",
    after:
      "{gateId:i?.gateId??t,alsoSends:i?.alsoSends,requestedBy:i?.requestedBy,claudexTrustRoot:a.claudexTrustRoot})",
  },
  {
    file: trustStoreFile,
    role: "trustStore",
    name: "merge-root-display",
    before: "sources:Array.from(new Set([...c.sources,...a])),",
    after:
      "sources:Array.from(new Set([...c.sources,...a])),claudexTrustRoot:s?.claudexTrustRoot??c.claudexTrustRoot,",
  },
  {
    file: trustStoreFile,
    role: "trustStore",
    name: "pending-root-display",
    before: "cwd:i,sources:a,",
    after: "cwd:i,claudexTrustRoot:s?.claudexTrustRoot,sources:a,",
  },
  {
    file: trustGateFile,
    role: "trustGate",
    name: "requested-root-display",
    before: "g.getState().requestTrustOutcome(t,i.sources,n,{requestedBy:r})",
    after:
      "g.getState().requestTrustOutcome(t,i.sources,n,{requestedBy:r,claudexTrustRoot:i.claudexTrustRoot})",
  },
  {
    file: trustGateFile,
    role: "trustGate",
    name: "gate-root-prop",
    before: "isOpen:!0,workspace:L.cwd,isRemote:Y,",
    after: "isOpen:!0,workspace:L.cwd,workspaceRoot:L.claudexTrustRoot,isRemote:Y,",
  },
  {
    file: trustDialogFile,
    role: "trustDialog",
    name: "dialog-root-prop",
    before: "function Y(c){let $=J9(46),{isOpen:u,workspace:d,",
    after:
      "function Y(c){let $=J9(46),{isOpen:u,workspace:d,workspaceRoot:__claudexTrustRoot,",
  },
  {
    file: trustDialogFile,
    role: "trustDialog",
    name: "dialog-root-key",
    before: "T=y(),E=ce(f||!u?null:d),",
    after:
      'T=y(),__claudexRoot=typeof __claudexTrustRoot==="string"&&__claudexTrustRoot.length>0&&__claudexTrustRoot.length<=4096&&!/[\\0\\r\\n]/.test(__claudexTrustRoot)?__claudexTrustRoot:void 0,__claudexRootKey=JSON.stringify([d,__claudexRoot,T.locale]),E=ce(f||!u?null:d),',
  },
  {
    file: trustDialogFile,
    role: "trustDialog",
    name: "dialog-existing-scope-description",
    before:
      'Z=N1($,27,d,0)||($[28]=a("div",{dir:"ltr",className:"font-mono-ui text-code text-primary break-all",children:a(J,{value:d})})),',
    after:
      'Z=N1($,27,__claudexRootKey,0)||($[28]=__claudexRoot&&__claudexRoot!==d?e("div",{children:[a("div",{dir:"ltr",className:"font-mono-ui text-code text-primary break-all",children:a(J,{value:d})}),a("p",{className:"text-footnote text-secondary break-all",children:T.formatMessage({defaultMessage:__claudexTrustMessages[T.locale]??"Trusting applies to the whole repository at {root}.",id:"claudex.workspace-trust.repository-scope"},{root:__claudexRoot})})]}):a("div",{dir:"ltr",className:"font-mono-ui text-code text-primary break-all",children:a(J,{value:d})})),',
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "prefetched-root-display",
    before: ':n(r,c.sources,o)})}function Zje()',
    after: ':n(r,c.sources,o,{claudexTrustRoot:c.claudexTrustRoot})})}function Zje()',
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "picker-candidate-root-display",
    before:
      "let n=await I(e,t.sources,i,{unprompted:R.picked!==!0||R.afterWait===!0,alsoSends:ne()});",
    after:
      "let n=await I(e,t.sources,i,{unprompted:R.picked!==!0||R.afterWait===!0,alsoSends:ne(),claudexTrustRoot:t.claudexTrustRoot});",
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "branch-root-capture",
    before: "q({cwd:t,sources:r.sources,targetBranch:e})",
    after:
      "q({cwd:t,claudexTrustRoot:r.claudexTrustRoot,sources:r.sources,targetBranch:e})",
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "branch-root-state",
    before: "Ee?{cwd:Ee.cwd,sources:Ee.sources,",
    after: "Ee?{cwd:Ee.cwd,claudexTrustRoot:Ee.claudexTrustRoot,sources:Ee.sources,",
  },
  {
    file: codePageFile,
    role: "codePage",
    name: "branch-root-dialog",
    before: 'workspace:E.cwd,sources:E.sources,raisedBy:"branch_switch"',
    after:
      'workspace:E.cwd,workspaceRoot:E.claudexTrustRoot,sources:E.sources,raisedBy:"branch_switch"',
  },
  {
    file: sendTrustFile,
    role: "sendTrust",
    name: "send-prefetched-root-display",
    before: "e.trusted||n(a,e.sources,o).then(",
    after: "e.trusted||n(a,e.sources,o,{claudexTrustRoot:e.claudexTrustRoot}).then(",
  },
  {
    file: customizeFile,
    role: "customize",
    name: "customize-root-capture",
    before: "s({cwd:e,sources:t.sources})",
    after: "s({cwd:e,claudexTrustRoot:t.claudexTrustRoot,sources:t.sources})",
  },
  {
    file: customizeFile,
    role: "customize",
    name: "customize-root-dialog",
    before: 'workspace:o.cwd,sources:o.sources,raisedBy:"plugins_picker"',
    after:
      'workspace:o.cwd,workspaceRoot:o.claudexTrustRoot,sources:o.sources,raisedBy:"plugins_picker"',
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
      `Workspace trust semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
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
      throw Error("Workspace trust output symlink rejected");
    }
    fs.writeFileSync(location, output);
  }
}

function applyRole(role, source) {
  let result = source;
  for (const rule of hostWorkspaceTrustRules.filter((r) => r.role === role)) {
    const at = result.indexOf(rule.before);
    if (at < 0 || result.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error("Pinned workspace trust anchor mismatch: " + rule.name);
    }
    result = result.slice(0, at) + rule.after + result.slice(at + rule.before.length);
  }
  if (role === "trustDialog") {
    result =
      "const __claudexTrustMessages=" +
      JSON.stringify(hostWorkspaceTrustMessages) +
      ";\n" +
      result;
  }
  return result;
}

export function deriveOfficialUiHostWorkspaceTrustModule(file, source) {
  for (const [role, spec] of Object.entries(chunkSpecs)) {
    if (matchesSpec(source, spec)) return applyRole(role, source);
  }
  return source;
}

export function applyOfficialUiHostWorkspaceTrust(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const rows = Object.entries(chunkSpecs).map(([role, spec]) => {
    const { file, source } = findUniqueChunk(index, spec);
    return { role, file, source, output: applyRole(role, source) };
  });
  for (const row of rows) writeChunk(index, row.file, row.output);
  return {
    revision: hostWorkspaceTrustRevision,
    modules: rows.map((r) => ({
      file: r.file,
      originalSha256: sha(r.source),
      inputSha256: sha(r.source),
      outputSha256: sha(r.output),
      rules: hostWorkspaceTrustRules
        .filter((x) => x.role === r.role)
        .map((x) => x.name),
    })),
  };
}

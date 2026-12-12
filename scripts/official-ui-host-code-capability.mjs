/** Native local Code navigation capability; not a vendor tier or execution grant. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostCodeCapabilityRevision = "claudex-local-code-navigation-v2";

const codeCapabilityChunk = "shared-25-BAC41CMj.js";
const workspaceReaderChunk = "c56477982-VUViptss.js";
const workspacePaneChunk = "cd2efac6e-B3X0YF09.js";

export const hostCodeCapabilityOriginalHashes = {
  [codeCapabilityChunk]:
    "84ea1f1d70f705950b64d65369d9e11c5a6a078e6ccb64ed3c62ee0ff2c4c6a3",
  [workspaceReaderChunk]:
    "a9fd428862edd2da65c4d54ff907b1c0576692c5616bc4b74ab8b1e9981b55b8",
  [workspacePaneChunk]:
    "187c45b884683ab34bf0422543e149c28e081ae1e8d28461a863b79acf11ab05",
};

export const hostCodeCapabilityInputHashes = {
  ...hostCodeCapabilityOriginalHashes,
};

export const hostCodeCapabilitySource = `function __claudexLocalCodeNavigation(e, organization) {
 const capability = e?.claudex_local_code;
 return ${hostAuthenticatedExpression} && typeof organization?.uuid === "string" && organization.uuid.length > 0 && capability?.version === 1 && capability.available === true && capability.account_uuid === e.uuid && capability.organization_uuid === organization.uuid;
}\n`;

const chunkSpecs = [
  {
    role: "codeCapability",
    defaultFile: codeCapabilityChunk,
    prefix: "shared-",
    includes: [
      '"chillingSlothEnterprise"',
      '"ccd_org_disabled_popover_config"',
      '"desktop_update_needed"',
      '"disabled_by_enterprise"',
    ],
  },
  {
    role: "workspaceReader",
    defaultFile: workspaceReaderChunk,
    includes: [
      "readSessionPanelDocumentWithStatus",
      "canReadAsText:",
      "epitaxy-download-failed:",
    ],
  },
  {
    role: "workspacePane",
    defaultFile: workspacePaneChunk,
    includes: [
      '"file_access_extension_mismatch"',
      "canReadFromCloud(",
      "showSessionFilePreview",
      "inSessionFolders",
    ],
  },
];

export const hostCodeCapabilityRules = [
  {
    file: codeCapabilityChunk,
    role: "codeCapability",
    name: "local-code-account-context",
    before:
      "function MS(){let $=J9(11),e=nl(),t=_n(),{activeOrganization:n,isLoading:r}=on(),",
    after:
      "function MS(){let $=J9(11),__claudexRawCodeTier=nl(),t=_n(),{account:__claudexCodeAccount,activeOrganization:n,isLoading:r}=on(),__claudexCodeOrganization=n,",
  },
  {
    file: codeCapabilityChunk,
    role: "codeCapability",
    name: "local-code-navigation-not-vendor-tier",
    before: 'i=!n&&r,a=Lc.useAvailable(),o=Tc("claude_code_desktop"),',
    after:
      'e=__claudexRawCodeTier||__claudexLocalCodeNavigation(__claudexCodeAccount,__claudexCodeOrganization),i=!n&&r,a=Lc.useAvailable(),o=Tc("claude_code_desktop"),',
  },
  {
    file: workspaceReaderChunk,
    role: "workspaceReader",
    name: "local-code-workspace-document-reader",
    before: "Se=r(ge),D=w===null?null:Se,",
    after: "Se=r(ge),D=localSessionId??(w===null?null:Se),",
  },
  {
    file: workspaceReaderChunk,
    role: "workspaceReader",
    name: "local-code-workspace-reader-capability",
    before: "function ze(s,c,u,d){",
    after: "function ze(s,c,u,d,localSessionId){",
  },
  {
    file: workspaceReaderChunk,
    role: "workspaceReader",
    name: "local-code-workspace-document-availability",
    before:
      "z=N3($,9,k,w,F,(e,t)=>!F&&w!==null&&K(e)&&!x(_(e))&&!ve(e)&&!(k&&O(e))&&(t===void 0||t<=Oe)),",
    after:
      "__claudexReader=w??localSessionId??null,z=N3($,9,k,__claudexReader,F,(e,t)=>!F&&__claudexReader!==null&&K(e)&&!x(_(e))&&!ve(e)&&!(k&&O(e))&&(t===void 0||t<=Oe)),",
  },
  {
    file: workspacePaneChunk,
    role: "workspacePane",
    name: "local-code-workspace-download-menu",
    before: "xh=Cc(L)||U!==null,Sh=xh||B,",
    after:
      'xh=Cc(L)||U!==null,localWorkspaceDownload=L?.type==="local"&&L.id.startsWith("local_")&&typeof F?.readSessionPanelDocumentWithStatus==="function",Sh=xh||B||localWorkspaceDownload,',
  },
  {
    file: workspacePaneChunk,
    role: "workspacePane",
    name: "local-code-workspace-download-action",
    before: 'Hx=ul("pane",xh,Bx??wg,L),',
    after: 'Hx=ul("pane",xh,Bx??wg,L,localWorkspaceDownload?L.id:void 0),',
  },
  {
    file: workspacePaneChunk,
    role: "workspacePane",
    name: "local-code-download-ready-without-preview",
    before: "Xx=!B&&Ty&&Yx&&(!dd||dg instanceof ArrayBuffer),",
    after:
      "Xx=!B&&(localWorkspaceDownload?Yx||(J?.inSessionFolders!==!1&&Hx.canReadAsText(n,J?.fileSize??Infinity)):Ty&&Yx&&(!dd||dg instanceof ArrayBuffer)),",
  },
];

const sha = (s) => createHash("sha256").update(s).digest("hex");

function matchesSpec(file, source, spec) {
  if (spec.prefix && typeof file === "string" && !file.startsWith(spec.prefix)) {
    return false;
  }
  if (spec.includes) {
    for (const needle of spec.includes) {
      if (!source.includes(needle)) return false;
    }
  }
  return true;
}

function assertWritableDir(directory) {
  const real = fs.realpathSync(directory);
  if (real.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  if (real.split(path.sep).join("/").includes("/work/official-18.35363.2")) {
    throw Error("Official 18.35363.2 source directory is immutable");
  }
  return real;
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = assertWritableDir(dirOrIndex);
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".js"))
      .sort();
    const map = new Map();
    for (const file of files) {
      map.set(file, fs.readFileSync(path.join(dir, file), "utf8"));
    }
    return {
      dir,
      files,
      map,
      get: (file) => map.get(file),
      has: (file) => map.has(file),
      set: (file, source) => {
        if (!map.has(file)) files.push(file);
        map.set(file, source);
      },
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    const files = [...dirOrIndex.keys()]
      .filter((name) => name.endsWith(".js"))
      .sort();
    return {
      dir: null,
      files,
      map: dirOrIndex,
      get: (file) => dirOrIndex.get(file),
      has: (file) => dirOrIndex.has(file),
      set: (file, source) => {
        if (!dirOrIndex.has(file)) files.push(file);
        dirOrIndex.set(file, source);
      },
      entries: () => dirOrIndex.entries(),
    };
  }
  if (dirOrIndex && dirOrIndex.map instanceof Map) {
    return dirOrIndex;
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

function findUniqueChunk(index, spec) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(file, source, spec)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic local Code capability chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function detectRole(file, source) {
  for (const spec of chunkSpecs) {
    if (matchesSpec(file, source, spec)) return spec.role;
  }
  for (const spec of chunkSpecs) {
    if (file === spec.defaultFile) return spec.role;
  }
  return null;
}

function deriveRoleModule(role, source) {
  let result = source;
  for (const rule of hostCodeCapabilityRules.filter((r) => r.role === role)) {
    const at = result.indexOf(rule.before);
    if (at < 0 || result.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error("Pinned local Code capability anchor mismatch: " + rule.name);
    }
    result =
      result.slice(0, at) + rule.after + result.slice(at + rule.before.length);
  }
  if (
    role === "codeCapability" &&
    !result.includes("function __claudexLocalCodeNavigation(")
  ) {
    return hostCodeCapabilitySource + result;
  }
  return result;
}

export function deriveOfficialUiHostCodeCapabilityModule(file, source) {
  const role = detectRole(file, source);
  if (!role) return source;
  return deriveRoleModule(role, source);
}

export function applyOfficialUiHostCodeCapability(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const writableDir =
    typeof index.dir === "string" && index.dir.length > 0
      ? assertWritableDir(index.dir)
      : null;

  const rows = chunkSpecs.map((spec) => {
    const { file, source } = findUniqueChunk(index, spec);
    if (writableDir) {
      const location = path.join(writableDir, file);
      if (fs.existsSync(location) && fs.lstatSync(location).isSymbolicLink()) {
        throw Error("Code capability output symlink rejected");
      }
    }
    const output = deriveRoleModule(spec.role, source);
    return {
      role: spec.role,
      file,
      source,
      output,
    };
  });

  for (const row of rows) {
    index.set(row.file, row.output);
    if (writableDir) {
      fs.writeFileSync(path.join(writableDir, row.file), row.output);
    }
  }

  return {
    revision: hostCodeCapabilityRevision,
    modules: rows.map((r) => ({
      file: r.file,
      originalSha256:
        hostCodeCapabilityOriginalHashes[r.file] ?? sha(r.source),
      inputSha256: sha(r.source),
      outputSha256: sha(r.output),
      rules: hostCodeCapabilityRules
        .filter((x) => x.role === r.role)
        .map((x) => x.name),
    })),
  };
}

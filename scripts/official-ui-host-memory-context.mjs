/** Preserve settings mode and expose account files only when the host can serve them. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const settingsFile = "shared-47-C_RIhYCN.js";
const accountFile = "c953053b7-Cfa3zN5d.js";
const defaultModeContextChunk = "shared-19-Cl57LTk8.js";
const defaultSelectedModeChunk = "shared-8-D3Hz4OMv.js";
const defaultMemoryStateChunk = "shared-27-CqODibFK.js";

export const hostMemoryContextRevision = "claudex-memory-context-v2";

export const hostMemoryContextInputHashes = {
  [settingsFile]:
    "ea50a0ada147497449cb663699aab62ed730c7a912a40baae0a47abf17635a57",
  [accountFile]:
    "f25de2c88b2973dc8204001559dcf022fb43b5798e119b59fedbfd2f661e1ee9",
};

export const hostMemoryContextOriginalHashes = {
  [settingsFile]:
    "ea50a0ada147497449cb663699aab62ed730c7a912a40baae0a47abf17635a57",
  [accountFile]:
    "f25de2c88b2973dc8204001559dcf022fb43b5798e119b59fedbfd2f661e1ee9",
};

export const hostMemoryContextRules = [
  {
    file: accountFile,
    role: "account",
    name: "consume-hosted-memory-readiness",
    before: "ws as m,xs as h}from\"./vendor-frame-",
    after: "ws as m,xs as h,ys as __claudexUseMemoryReady}from\"./vendor-frame-",
  },
  {
    file: accountFile,
    role: "account",
    name: "hosted-file-placement",
    before:
      "{memories:a,isReadOnly:c,isLoading:d,failure:f,saveMemory:p,deleteMemory:m}=Kt(t),",
    after:
      "{memories:a,isReadOnly:c,isLoading:d,failure:f,saveMemory:p,deleteMemory:m}=Kt(effectivePlacement),",
  },
  {
    file: accountFile,
    role: "account",
    name: "hosted-file-route-placement",
    before: 'b=st(t==="sessionHost"?Fe:Tn,Pe)?.path,',
    after: 'b=st(effectivePlacement==="sessionHost"?Fe:Tn,Pe)?.path,',
  },
  {
    file: accountFile,
    role: "account",
    name: "account-file-panel-host-capability",
    before:
      "function On(e){let $=J9(21),{placement:t}=e,n=X(),r=Ve(),i=He(),{memories:a,",
    after:
      'function On(e){let $=J9(21),{placement:t}=e,n=X(),r=Ve(),hostedMemoryProbe=r&&window.__claudexHostedCoworkMemoryReady,hostedMemoryReady=hostedMemoryProbe?__claudexUseMemoryReady(hostedMemoryProbe):!1,effectivePlacement=hostedMemoryReady?"sessionHost":t,memoryState=__claudexUseMemoryState(),i=He()||(r&&memoryState.memoryOn&&(effectivePlacement==="device"&&!!globalThis["claude.web"]?.CoworkMemory?.listAccountMemories&&!!globalThis["claude.web"]?.CoworkMemory?.writeAccountMemory&&!!globalThis["claude.web"]?.CoworkMemory?.deleteAccountMemory||effectivePlacement==="sessionHost"&&hostedMemoryReady)),{memories:a,',
  },
  {
    file: settingsFile,
    role: "settings",
    name: "settings-selected-mode",
    before:
      "node:S(pe.SettingsModalContent,{section:q,onSubpage:X,subPortalEl:Ke,hideHeaderRow:et,popupScrolls:H,simpleEntries:p})",
    after:
      "node:S(__claudexSettingsMode,{component:pe.SettingsModalContent,contentProps:{section:q,onSubpage:X,subPortalEl:Ke,hideHeaderRow:et,popupScrolls:H,simpleEntries:p}})",
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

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
      `Pinned memory context chunk resolution mismatch for ${label}: expected 1, got ${matches.length} (${matches.map(([f]) => f).join(", ")})`,
    );
  }
  return matches[0];
}

function detectRole(name, source) {
  if (
    name === settingsFile ||
    source.includes(
      "node:S(pe.SettingsModalContent,{section:q,onSubpage:X,subPortalEl:Ke,hideHeaderRow:et,popupScrolls:H,simpleEntries:p})",
    )
  ) {
    return "settings";
  }
  if (
    name === accountFile ||
    source.includes(
      "function On(e){let $=J9(21),{placement:t}=e,n=X(),r=Ve(),i=He(),{memories:a,",
    )
  ) {
    return "account";
  }
  return null;
}

function transformRole(role, source, imports = {}) {
  let output = source;
  for (const rule of hostMemoryContextRules.filter((r) => r.role === role)) {
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + rule.before.length) !== -1) {
      throw Error("Pinned memory context anchor mismatch: " + rule.name);
    }
    output =
      output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
  }
  if (role === "settings") {
    const modeCtxFile = imports.modeContextFile ?? defaultModeContextChunk;
    const modeCtxExport = imports.modeContextExport ?? "Pp";
    const selectedModeFile =
      imports.selectedModeFile ?? defaultSelectedModeChunk;
    const selectedModeExport = imports.selectedModeExport ?? "Ba";
    output =
      `import {${modeCtxExport} as __claudexModeContext} from "./${modeCtxFile}";\n` +
      `import {${selectedModeExport} as __claudexSelectedMode} from "./${selectedModeFile}";\n` +
      output +
      "\nfunction __claudexSettingsMode({component,contentProps}){const {selectedMode}=__claudexSelectedMode();return S(__claudexModeContext.Provider,{value:Boolean(selectedMode),children:S(component,contentProps)});}\n";
  } else if (role === "account") {
    const memStateFile = imports.memoryStateFile ?? defaultMemoryStateChunk;
    const memStateExport = imports.memoryStateExport ?? "_q1";
    output =
      `import {${memStateExport} as __claudexUseMemoryState} from "./${memStateFile}";\n` +
      output;
  }
  return output;
}

export function deriveOfficialUiHostMemoryContextModule(name, source) {
  const role = detectRole(name, source);
  if (!role) return source;
  return transformRole(role, source);
}

export function applyOfficialUiHostMemoryContext(dirOrIndex) {
  const indexMode = isChunkIndex(dirOrIndex);
  const directory = indexMode ? null : fs.realpathSync(dirOrIndex);
  if (!indexMode && directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const entries = loadChunkEntries(dirOrIndex);

  const [resolvedSettingsFile, settingsSource] = resolveUniqueChunk(
    entries,
    "settings-modal",
    (source) =>
      source.includes("pe.SettingsModalContent,{section:q,onSubpage:X,") &&
      source.includes("popupScrolls:H,simpleEntries:p"),
  );
  const [resolvedAccountFile, accountSource] = resolveUniqueChunk(
    entries,
    "account-memory",
    (source) =>
      source.includes(
        "function On(e){let $=J9(21),{placement:t}=e,n=X(),r=Ve(),i=He(),{memories:a,",
      ),
  );
  const [modeContextFile, modeContextSource] = resolveUniqueChunk(
    entries,
    "mode-context",
    (source) =>
      source.includes("RR=O(!1)") &&
      source.includes('function UR(){return BR()==="cowork"}'),
  );
  const modeContextExport =
    modeContextSource
      .slice(modeContextSource.lastIndexOf("export{"))
      .match(/\bRR\s+as\s+(\w+)\b/)?.[1] ?? "Pp";

  const [selectedModeFile, selectedModeSource] = resolveUniqueChunk(
    entries,
    "selected-mode",
    (source) =>
      source.includes("{selectedMode:e,setSelectedMode:Lq}") &&
      source.includes("function Rq()"),
  );
  const selectedModeExport =
    selectedModeSource
      .slice(selectedModeSource.lastIndexOf("export{"))
      .match(/\bRq\s+as\s+(\w+)\b/)?.[1] ?? "Ba";

  const [memoryStateFile, memoryStateSource] = resolveUniqueChunk(
    entries,
    "memory-state",
    (source) =>
      source.includes("function kO(){let $=J9(3),e=ms(),{memoryOn:t,isBlocked:n}=OO()") &&
      source.includes("{memoryOn:i,isBlocked:n}"),
  );
  const memoryStateExport =
    memoryStateSource
      .slice(memoryStateSource.lastIndexOf("export{"))
      .match(/\bkO\s+as\s+(\w+)\b/)?.[1] ?? "_q1";

  const imports = {
    modeContextFile,
    modeContextExport,
    selectedModeFile,
    selectedModeExport,
    memoryStateFile,
    memoryStateExport,
  };

  const rows = [
    {
      role: "settings",
      file: resolvedSettingsFile,
      input: settingsSource,
      output: transformRole("settings", settingsSource, imports),
    },
    {
      role: "account",
      file: resolvedAccountFile,
      input: accountSource,
      output: transformRole("account", accountSource, imports),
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
    revision: hostMemoryContextRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256:
        hostMemoryContextOriginalHashes[row.file] ?? sha(row.input),
      inputSha256: sha(row.input),
      outputSha256: sha(row.output),
      rules: hostMemoryContextRules
        .filter((rule) => rule.role === row.role)
        .map((rule) => rule.name),
    })),
  };
}

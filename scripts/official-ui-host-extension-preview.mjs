import fs from "node:fs";
import path from "node:path";

export const hostExtensionPreviewRevision = "local-extension-preview-v3";

const chunkSpecs = [
  {
    role: "preview-card",
    defaultFile: "c1cbc13cc-d-44vquY.js",
    match: (s) => s.includes("{isDirectoryEnabled:r}=k();return n&&r&&t.manifest?"),
    rules: [
      [
        "{isDirectoryEnabled:r}=k();return n&&r&&t.manifest?",
        "{isDirectoryEnabled:r}=k();return n&&(r||!!t.onDiskPath)&&t.manifest?",
      ],
    ],
  },
  {
    role: "detail-banner",
    defaultFile: "ce2ba284a-Cyv9GYeW.js",
    match: (s) =>
      s.includes("directoryServer:y,session:b") &&
      s.includes("j=b?.localExtensionsDirectoryEnabled===!0,"),
    rules: [
      [
        "j=b?.localExtensionsDirectoryEnabled===!0,",
        "j=b?.localExtensionsDirectoryEnabled===!0||!!y.onDiskPath,",
      ],
    ],
  },
  {
    role: "required-config-checker",
    defaultFile: "c8e3f1bbb-PxsxuN0k.js",
    match: (s) =>
      s.includes("function ve({manifest:e,userConfig:t}){if(!e.user_config)return!1;") &&
      s.includes("if(r.required){let e=n[t];"),
    rules: [
      [
        "function ve({manifest:e,userConfig:t}){",
        "function ve({manifest:e,userConfig:t,savedSecrets}){",
      ],
      [
        "if(r.required){let e=n[t];",
        "if(r.required){if(r.sensitive&&!Object.hasOwn(n,t)&&savedSecrets?.includes(t))continue;let e=n[t];",
      ],
    ],
  },
  {
    role: "extension-detail-caller",
    defaultFile: "cb1a2a598-T0PXkdm0.js",
    match: (s) =>
      s.includes("Ee({manifest:i.manifest,userConfig:i.settings.userConfig})") &&
      s.includes("Ee({manifest:m.manifest,userConfig:m.settings.userConfig})"),
    rules: [
      [
        "Ee({manifest:i.manifest,userConfig:i.settings.userConfig})",
        "Ee({manifest:i.manifest,userConfig:i.settings.userConfig,savedSecrets:i.settings.savedSecrets})",
      ],
      [
        "Ee({manifest:i.manifest,userConfig:e})",
        "Ee({manifest:i.manifest,userConfig:e,savedSecrets:i.settings.savedSecrets})",
      ],
      [
        "Ee({manifest:m.manifest,userConfig:m.settings.userConfig})",
        "Ee({manifest:m.manifest,userConfig:m.settings.userConfig,savedSecrets:m.settings.savedSecrets})",
      ],
    ],
  },
  {
    role: "desktop-connector-badge-caller",
    defaultFile: "cbd3ba55a-BWz6ozrl.js",
    match: (s) =>
      s.includes("function q({manifest:e,settings:t}){return!t.configDegraded&&j({manifest:e,userConfig:t.userConfig})}"),
    rules: [
      [
        "j({manifest:e,userConfig:t.userConfig})",
        "j({manifest:e,userConfig:t.userConfig,savedSecrets:t.savedSecrets})",
      ],
    ],
  },
  {
    role: "extension-status-caller",
    defaultFile: "cb8fc7ae7-bP6AuiJg.js",
    match: (s) =>
      s.includes('configuration:n.configDegraded!==!0&&et({manifest:t,userConfig:n.userConfig})?"missing_required_setting":"complete"'),
    rules: [
      [
        "et({manifest:t,userConfig:n.userConfig})",
        "et({manifest:t,userConfig:n.userConfig,savedSecrets:n.savedSecrets})",
      ],
    ],
  },
  {
    role: "extension-card-caller",
    defaultFile: "c4a859a56-Dv19xMXb.js",
    match: (s) =>
      s.includes('a.configDegraded!==!0&&St({manifest:i,userConfig:a.userConfig})?{heading:"notActive",button:"configure",words:null}:Io'),
    rules: [
      [
        "St({manifest:i,userConfig:a.userConfig})",
        "St({manifest:i,userConfig:a.userConfig,savedSecrets:a.savedSecrets})",
      ],
    ],
  },
  {
    role: "extension-active-caller",
    defaultFile: "c08deabc8-BXlY-fWH.js",
    match: (s) =>
      s.includes("t.orgBlockedReason===void 0&&(t.configDegraded===!0||l({manifest:e,userConfig:t.userConfig})===!1)"),
    rules: [
      [
        "l({manifest:e,userConfig:t.userConfig})",
        "l({manifest:e,userConfig:t.userConfig,savedSecrets:t.savedSecrets})",
      ],
    ],
  },
  {
    role: "extension-config-form",
    defaultFile: "cff43335f-BYOTOosD.js",
    match: (s) =>
      s.includes('data-testid":"extension-config-fields"') &&
      s.includes("descriptionId:_,labelledBy:C}=a") &&
      s.includes("if(!u.user_config)return null;"),
    rules: [
      [
        "{fieldKey:o,config:u,value:h,onChange:g,descriptionId:_,labelledBy:C}=a,",
        "{fieldKey:o,config:u,value:h,onChange:g,descriptionId:_,labelledBy:C,savedSecret}=a,",
      ],
      [
        'return G1($,3,s(d,{type:e,"aria-label":u.title,"aria-required":t,"aria-describedby":_,value:n,onChange:r}))',
        'if(u.sensitive&&savedSecret&&h===void 0)return s(d,{type:e,"aria-label":u.title,"aria-required":t,"aria-describedby":_,value:n,placeholder:"\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022",onChange:r});return G1($,3,s(d,{type:e,"aria-label":u.title,"aria-required":t,"aria-describedby":_,value:n,onChange:r}))',
      ],
      [
        "var M=i=>{let $=J9(36),",
        "var M=i=>{let $=J9(41),",
      ],
      [
        "if(!u.user_config)return null;",
        "if(!u.user_config)return null;const savedKeys=d.savedSecrets;",
      ],
      [
        "L=J2($,1,E,u)||J1($,3,d.configDegraded)||J1($,4,d.userConfig)?I1($,4,Z1($,3,Z2($,1,!d.configDegraded&&C({manifest:u,userConfig:d.userConfig})&&!C({manifest:u,userConfig:E}),E,u),d.configDegraded),d.userConfig):$[5],",
        "L=!d.configDegraded&&C({manifest:u,userConfig:d.userConfig,savedSecrets:savedKeys})&&!C({manifest:u,userConfig:E,savedSecrets:savedKeys}),",
      ],
      [
        "U=J3($,16,E,w,H)?K3($,16,E,w,H,H.map(",
        "U=J4($,36,E,w,H,savedKeys)?K4($,36,E,w,H,savedKeys,H.map(",
      ],
      [
        "value:E[n],onChange:I,descriptionId:a,labelledBy:u?`${o} ${u}`:o",
        "value:E[n],savedSecret:savedKeys?.includes(n),onChange:I,descriptionId:a,labelledBy:u?`${o} ${u}`:o",
      ],
      [
        ',n)})):$[19],W=G1($,20,',
        ',n)})):$[40],W=G1($,20,',
      ],
    ],
  },
];

export const hostExtensionPreviewFiles = chunkSpecs.map((spec) => spec.defaultFile);

function assertMutableDir(dir) {
  const realDir = fs.realpathSync(dir);
  if (
    realDir.split(path.sep).includes(".restore") ||
    realDir.includes(`${path.sep}work${path.sep}official-18.35363.2`)
  ) {
    throw Error("Official source archives are immutable");
  }
  return realDir;
}

function toIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = assertMutableDir(dirOrIndex);
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".js")).sort();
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
      set: (file, next) => map.set(file, next),
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    return {
      dir: null,
      files: [...dirOrIndex.keys()].filter((name) => name.endsWith(".js")).sort(),
      map: dirOrIndex,
      get: (file) => dirOrIndex.get(file),
      has: (file) => dirOrIndex.has(file),
      set: (file, next) => dirOrIndex.set(file, next),
      entries: () => dirOrIndex.entries(),
    };
  }
  if (
    dirOrIndex &&
    typeof dirOrIndex === "object" &&
    typeof dirOrIndex.get === "function" &&
    typeof dirOrIndex.set === "function" &&
    typeof dirOrIndex.entries === "function"
  ) {
    return dirOrIndex;
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

function writeChunkIfBacked(index, file, content) {
  index.set(file, content);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    const dir = assertMutableDir(index.dir);
    const target = path.join(dir, file);
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      throw Error(`Native extension preview requires an unlinked regular file: ${file}`);
    }
    fs.writeFileSync(target, content);
  }
}

export function deriveOfficialUiHostExtensionPreviewModule(file, source) {
  if (typeof source !== "string") return source;
  const matched = chunkSpecs.filter((spec) => spec.match(source));
  if (matched.length === 0) return source;
  let output = source;
  for (const spec of matched) {
    for (const [anchor, replacement] of spec.rules) {
      if (output.split(anchor).length !== 2) {
        throw Error(`Native extension preview anchor mismatch (${spec.role}): ${file}`);
      }
      output = output.replace(anchor, () => replacement);
    }
  }
  return output;
}

export function applyOfficialUiHostExtensionPreview(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const resolved = chunkSpecs.map((spec) => {
    const hits = [];
    for (const [file, source] of index.entries()) {
      if (spec.match(source)) hits.push({ file, source });
    }
    if (hits.length !== 1) {
      throw Error(
        `Semantic extension preview chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
      );
    }
    return { spec, ...hits[0] };
  });
  const outputs = resolved.map(({ file, source }) => ({
    file,
    output: deriveOfficialUiHostExtensionPreviewModule(file, source),
  }));
  for (const { file, output } of outputs) {
    writeChunkIfBacked(index, file, output);
  }
  return {
    revision: hostExtensionPreviewRevision,
    files: outputs.map(({ file }) => file),
  };
}

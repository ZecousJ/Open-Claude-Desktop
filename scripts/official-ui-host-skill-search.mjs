import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostSkillSearchRevision = "claudex-installed-skill-search-v5";

const skillSearchChunk = "c5e558aae-DyRXr3jb.js";
const defaultAccountImport = {
  file: "shared-0-Bs78JH-j.js",
  exported: "Eh",
};

export const hostSkillSearchOriginalHashes = {
  [skillSearchChunk]:
    "6d9aa6bf39083f0a8aeffee6f710c527cb0e92540470741d2dbcac51fe28f52b",
};

export const hostSkillSearchInputHashes = {
  ...hostSkillSearchOriginalHashes,
};

// Canonical literal: derivation must be byte-identical after build-tool bundling.
export const hostSkillSearchModeSource = `function __claudexInstalledSkillSearchMode(unified,context,tab) {
 const e=context?.account;
 return tab === "mine" && ${hostAuthenticatedExpression} && typeof context?.activeOrganization?.uuid === "string" && context.activeOrganization.uuid.length > 0 ? false : unified;
}
function __claudexWebSkillAccount(context, frame) {
  return frame && !__claudexInstalledSkillSearchMode(true, context, "mine") &&
    frame.accountUuid === context.account.uuid &&
    frame.orgUuid === context.activeOrganization.uuid
    ? context.account : void 0;
}
`;

const skillSearchSpec = {
  role: "skillSearch",
  defaultFile: skillSearchChunk,
  includes: [
    "skills-tabbed-list-mine",
    "skills-tabbed-list-tab-mine",
    "JqiOyfKupb",
    "oSuR6WVQY6",
    "customize_skills_panel",
  ],
};

// Note: in official 18.35363.2, `catalogCapable:!1` and `onBrowseShared:void 0`
// are already native in Hn, so legacy `host-yours-search-catalog-memo-slot` and
// `host-yours-search-uses-only-installed-results` rules are obsolete.
export const hostSkillSearchRules = [
  {
    file: skillSearchChunk,
    name: "host-yours-original-library-search",
    before: "{query:ze}=Re,D=Et(),Ue=g(),qe=se(),",
    after: `{query:ze}=Re,__claudexSkillSearchContext=__claudexSkillSearchAccount(),D=__claudexInstalledSkillSearchMode(Et(),__claudexSkillSearchContext,E),__claudexYoursCatalog=__claudexInstalledSkillSearchMode(true,__claudexSkillSearchContext,E),__claudexSkillsFrame=typeof window==="undefined"?void 0:window.__claudexOfficialAccountContext,__claudexReadOnlyYours=!__claudexYoursCatalog&&__claudexSkillsFrame?.accountUuid===__claudexSkillSearchContext?.account?.uuid&&__claudexSkillsFrame?.orgUuid===__claudexSkillSearchContext?.activeOrganization?.uuid,Ue=g(),qe=se(),`,
  },
  {
    file: skillSearchChunk,
    name: "host-yours-search-preserves-list-context",
    before: "Ve(j&&!D,$t);",
    after:
      "Ve(j&&!D&&__claudexInstalledSkillSearchMode(true,__claudexSkillSearchContext,E),$t);",
  },
  {
    file: skillSearchChunk,
    name: "web-yours-empty-card-uses-stock-no-skills-copy",
    before:
      "fr=G1($,151,a(xt,{headline:J,description:ur,art:Cn,onBrowseShared:void 0,actionLabel:dr})),",
    after:
      'fr=G1($,151,a(xt,{headline:__claudexReadOnlyYours?a(C,{defaultMessage:"Your skills",id:"7Ktj7zC8i7"}):J,description:__claudexReadOnlyYours?a(C,{defaultMessage:"{kind, select, plugins {No plugins found.} skills {No skills found.} other {No connectors found.}}",id:"/vbo18j7ju",values:{kind:"skills"}}):ur,art:Cn,onBrowseShared:void 0,actionLabel:__claudexReadOnlyYours?void 0:dr})),',
  },
  {
    file: skillSearchChunk,
    name: "web-yours-enables-authoring-for-the-active-host-account",
    before: "pr=je(),mr=gt(),",
    after:
      "pr=je(),__claudexOriginalAddSkill=gt(),mr=__claudexReadOnlyYours?__claudexWebSkillAccount(__claudexSkillSearchContext,__claudexSkillsFrame)?.claudex_skill_upload===true||__claudexSkillSearchContext?.account?.claudex_skill_creation===true:__claudexOriginalAddSkill,",
  },
  {
    file: skillSearchChunk,
    name: "web-skill-author-menu-uses-supported-actions",
    before:
      'd=N1($,1,c,0)||($[2]=a(u.Item,{onClick:c,icon:"Upload",children:l})),f=J1($,3,o)?K1($,3,o,o&&a(u.Item,{onClick:o,icon:"Edit",children:a(C,{defaultMessage:"Create a skill",id:"oSuR6WVQY6"})})):$[4],',
    after:
      '__claudexUploadContext=__claudexSkillSearchAccount(),__claudexAuthorFrame=typeof window!=="undefined"&&window.__claudexOfficialAccountContext,__claudexUploadAccount=__claudexWebSkillAccount(__claudexUploadContext,__claudexAuthorFrame),__claudexCanUpload=!__claudexAuthorFrame||__claudexUploadAccount?.claudex_skill_upload===true,__claudexCanCreate=!__claudexAuthorFrame||__claudexUploadAccount?.claudex_skill_creation===true,__claudexUploadAction=__claudexCanUpload?c:void 0,__claudexCreateAction=__claudexCanCreate?o:void 0,d=J1($,1,__claudexUploadAction)?K1($,1,__claudexUploadAction,__claudexUploadAction&&a(u.Item,{onClick:__claudexUploadAction,icon:"Upload",children:l})):$[2],f=J1($,3,__claudexCreateAction)?K1($,3,__claudexCreateAction,__claudexCreateAction&&a(u.Item,{onClick:__claudexCreateAction,icon:"Edit",children:a(C,{defaultMessage:"Create a skill",id:"oSuR6WVQY6"})})):$[4],',
  },
  {
    file: skillSearchChunk,
    name: "web-skill-toolbar-allows-upload-without-creation",
    before: 'h=ce("skill_creation").isAvailable,te=N2($,0,r,m,',
    after:
      '__claudexUploadContext=__claudexSkillSearchAccount(),__claudexAuthorFrame=typeof window!=="undefined"&&window.__claudexOfficialAccountContext,h=ce("skill_creation").isAvailable||__claudexWebSkillAccount(__claudexUploadContext,__claudexAuthorFrame)?.claudex_skill_upload===true,te=N2($,0,r,m,',
  },
  {
    file: skillSearchChunk,
    name: "web-skill-upload-page-uses-active-account-capability",
    before: 'St=m.kind==="upload"&&D&&Ve&&He,',
    after:
      '__claudexSkillUploadAccount=__claudexSkillSearchAccount(),__claudexSkillUploadFrame=typeof window!=="undefined"&&window.__claudexOfficialAccountContext,St=m.kind==="upload"&&(__claudexSkillUploadFrame?__claudexWebSkillAccount(__claudexSkillUploadAccount,__claudexSkillUploadFrame)?.claudex_skill_upload===true:D&&Ve&&He),',
  },
];

const sha = (value) => createHash("sha256").update(value).digest("hex");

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
      `Semantic installed-skill search chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function parseNamedExports(source) {
  const localToExport = new Map();
  for (const match of source.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from\b)/g)) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const asMatch = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(trimmed);
      if (asMatch) localToExport.set(asMatch[1], asMatch[2]);
      else if (/^[A-Za-z0-9_$]+$/.test(trimmed)) localToExport.set(trimmed, trimmed);
    }
  }
  return localToExport;
}

function resolveAccountImport(index) {
  const { file, source } = findUniqueChunk(index, {
    role: "useAccount",
    prefix: "shared-",
    includes: ["Must call inside CurrentAccountProvider"],
  });
  const m =
    /([A-Za-z0-9_$]+)=\(\)=>\{let [A-Za-z0-9_$]+=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);if\(![A-Za-z0-9_$]+\)throw [^;]+Must call inside CurrentAccountProvider/.exec(
      source,
    );
  if (!m) {
    throw Error(
      `Could not resolve useAccount declaration in ${file} for installed-skill search`,
    );
  }
  const exported = parseNamedExports(source).get(m[1]);
  if (!exported) {
    throw Error(
      `Could not resolve exported useAccount symbol "${m[1]}" in ${file}`,
    );
  }
  return { file, exported };
}

function isSkillSearchChunk(file, source) {
  return (
    matchesSpec(file, source, skillSearchSpec) || file === skillSearchChunk
  );
}

export function deriveOfficialUiHostSkillSearchModule(file, source, ctx) {
  if (!isSkillSearchChunk(file, source)) return source;
  let output = source;
  for (const rule of hostSkillSearchRules) {
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error(
        "Pinned installed-skill search anchor mismatch: " + rule.name,
      );
    }
    output =
      output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
  }
  const acct = ctx?.accountImport ?? defaultAccountImport;
  const header =
    `import {${acct.exported} as __claudexSkillSearchAccount} from "./${acct.file}";\n` +
    hostSkillSearchModeSource;
  return header + output;
}

export function applyOfficialUiHostSkillSearch(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const writableDir =
    typeof index.dir === "string" && index.dir.length > 0
      ? assertWritableDir(index.dir)
      : null;

  const accountImport = resolveAccountImport(index);
  const { file, source } = findUniqueChunk(index, skillSearchSpec);

  if (writableDir) {
    const location = path.join(writableDir, file);
    if (fs.existsSync(location) && fs.lstatSync(location).isSymbolicLink()) {
      throw Error("Installed-skill search output symlink rejected");
    }
  }

  const output = deriveOfficialUiHostSkillSearchModule(file, source, {
    accountImport,
  });

  index.set(file, output);
  if (writableDir) {
    fs.writeFileSync(path.join(writableDir, file), output);
  }

  return {
    revision: hostSkillSearchRevision,
    modules: [
      {
        file,
        originalSha256: hostSkillSearchOriginalHashes[file] ?? sha(source),
        inputSha256: sha(source),
        outputSha256: sha(output),
        rules: hostSkillSearchRules.map((rule) => rule.name),
      },
    ],
  };
}

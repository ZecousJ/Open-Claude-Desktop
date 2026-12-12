import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostCodeAppScopeRevision = "claudex-code-app-scope-v1";
const code = "c01e7498d-BM2PEhKk.js";
const renderer = "cd9b7fccf-_9pyj15n.js";

const chunkSpecs = {
  code: {
    label: "code-app-row",
    includes: [
      'resolveHostContextExtras:"drop"',
      "function Rm(t){let $=J9(1160),",
      "client:Ke,toolName:Fn,toolResourceUri:Dr,",
    ],
  },
  renderer: {
    label: "code-app-renderer",
    includes: [
      "var jr=t=>{let $=J9(108),",
      "let i=Be(n,e,t,Qa.current,ve);",
      "I.oncalltool=async(e,t)=>{",
    ],
  },
};

export const hostCodeAppScopeOriginalHashes = {
  [code]: "semantic-18.35363.2",
  [renderer]: "semantic-18.35363.2",
};
export const hostCodeAppScopeInputHashes = {
  [code]: "semantic-18.35363.2",
  [renderer]: "semantic-18.35363.2",
};
export const hostCodeAppScopeRules = [
  {
    file: code,
    role: "code",
    name: "remember-code-app-tool-row",
    before: `function Rm(t){let $=J9(1160),`,
    after: `function Rm(t){let $=J9(1162),`,
  },
  {
    file: code,
    role: "code",
    name: "invalidate-the-app-element-when-the-tool-row-changes",
    before: `ub=dl?Vd:void 0,db=J5($,955,`,
    after: `ub=dl?Vd:void 0,db=J1($,1160,a.id)||J5($,955,`,
  },
  {
    file: code,
    role: "code",
    name: "bind-the-app-element-to-its-code-row",
    before: `||J5($,1054,Bd?.resolveHostContextExtras,Pt,I,F,Vt)?I5($,1054,`,
    after: `||J5($,1054,Bd?.resolveHostContextExtras,Pt,I,F,Vt)?I1($,1160,I5($,1054,`,
  },
  {
    file: code,
    role: "code",
    name: "pass-the-registered-code-app-origin",
    before: `client:Ke,toolName:Fn,toolResourceUri:Dr,`,
    after: `client:Ke,claudexCodeScope:v?.id&&/^(?:local_|session_|cse_)/.test(v.id)&&D?.server.type==="remote"&&a.name.startsWith("mcp__"+O+"__")?{sessionId:v.id,toolUseId:a.id}:void 0,toolName:Fn,toolResourceUri:Dr,`,
  },
  {
    file: code,
    role: "code",
    name: "cache-the-code-app-origin-with-the-element",
    before: `Bd?.resolveHostContextExtras,Pt,I,F,Vt):$[1059],`,
    after: `Bd?.resolveHostContextExtras,Pt,I,F,Vt),a.id):$[1161],`,
  },
  {
    file: renderer,
    role: "renderer",
    name: "keep-the-app-origin-with-the-sandbox-bridge",
    before: `Za=r(Nt),Qa=r(Lt),`,
    after: `Za=r(Nt),Qa=r(Lt),__claudexCodeScopeRef=r(t.claudexCodeScope),`,
  },
  {
    file: renderer,
    role: "renderer",
    name: "sync-the-app-origin-ref",
    before: `d(()=>{$i.current=E,`,
    after: `__claudexCodeScopeRef.current=t.claudexCodeScope;d(()=>{$i.current=E,`,
  },
  {
    file: renderer,
    role: "renderer",
    name: "send-the-host-supplied-app-origin",
    before: `r();let i=Be(n,e,t,Qa.current,ve);`,
    after: `r();const __claudexScope=__claudexCodeScopeRef.current;const __claudexParams=__claudexScope?{...e,_meta:{...e._meta,claudex_code_scope:__claudexScope}}:e;let i=Be(n,__claudexParams,t,Qa.current,ve);`,
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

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
    for (const file of files) map.set(file, fs.readFileSync(path.join(dir, file), "utf8"));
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
      `Code App origin semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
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
      throw Error("Symlink output rejected: " + file);
    }
    fs.writeFileSync(location, output);
  }
}

function applyRole(role, source) {
  let output = source;
  for (const { role: targetRole, name, before, after } of hostCodeAppScopeRules) {
    if (targetRole !== role) continue;
    if (output.split(before).length !== 2) {
      throw Error("Pinned Code App origin anchor mismatch: " + name);
    }
    output = output.replace(before, () => after);
  }
  return output;
}

export function deriveOfficialUiHostCodeAppScopeModule(file, source) {
  if (matchesSpec(source, chunkSpecs.code)) return applyRole("code", source);
  if (matchesSpec(source, chunkSpecs.renderer)) return applyRole("renderer", source);
  return source;
}

export function applyOfficialUiHostCodeAppScope(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = [
    { role: "code", ...findUniqueChunk(index, chunkSpecs.code) },
    { role: "renderer", ...findUniqueChunk(index, chunkSpecs.renderer) },
  ];
  const modules = resolved.map(({ role, file, source }) => {
    const output = applyRole(role, source);
    writeChunk(index, file, output);
    return {
      file,
      originalSha256: sha(source),
      inputSha256: sha(source),
      outputSha256: sha(output),
      rules: hostCodeAppScopeRules.filter((rule) => rule.role === role).map(({ name }) => name),
    };
  });
  return {
    revision: hostCodeAppScopeRevision,
    modules,
  };
}

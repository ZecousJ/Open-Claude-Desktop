import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostCodeConnectorMenuRevision =
  "claudex-local-code-connector-menu-v1";
const file = "c57bb7d88-JVf04Br4.js";

const chunkSpec = {
  label: "code-connector-menu",
  includes: [
    "function ia(e,t,n,r,i,a,o,c,u){let $=J9(303),",
    "?.withheldConnectorHosts:void 0",
    "let f=Ke(e)??Fe(e,d,k,!1),",
  ],
};

export const hostCodeConnectorMenuOriginalHashes = {
  [file]: "semantic-18.35363.2",
};
export const hostCodeConnectorMenuInputHashes = {
  [file]: "semantic-18.35363.2",
};
export const hostCodeConnectorMenuRules = [
  {
    file,
    name: "subscribe-to-local-session-connector-denials",
    before: `function ia(e,t,n,r,i,a,o,c,u){let $=J9(303),`,
    after: `function ia(e,t,n,r,i,a,o,c,u){let $=J9(304),`,
  },
  {
    file,
    name: "read-local-session-connector-denials",
    before: `h=zt(m),`,
    after: `h=zt(m),__claudexDisabledMcp=zt(e=>n?.type==="local"?e.sessions.find(e=>e.sessionId===n.id)?.claudexDisabledMcp:void 0),`,
  },
  {
    file,
    name: "invalidate-checkboxes-when-session-choices-change",
    before: `if(J2($,47,Mt,ct)||J1($,49,P.isEnabled)||J5($,50,P.toggle,`,
    after: `if(J2($,47,Mt,ct)||J1($,49,P.isEnabled)||$[303]!==__claudexDisabledMcp||J5($,50,P.toggle,`,
  },
  {
    file,
    name: "combine-local-session-denials-with-account-settings",
    before: `let f=Ke(e)??Fe(e,d,k,!1),`,
    after: `let f=Ke(e)??(!__claudexDisabledMcp?.connectors.includes(e.uuid)&&Fe(e,__claudexDisabledMcp?d.filter(key=>!__claudexDisabledMcp.tools.includes(key)):d,k,!1)),`,
  },
  {
    file,
    name: "remember-local-session-connector-denials",
    before: `K1($,47,Mt,ct),$[49]=P.isEnabled,`,
    after: `K1($,47,Mt,ct),$[49]=P.isEnabled,$[303]=__claudexDisabledMcp,`,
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
  for (const [name, source] of index.entries()) {
    if (matchesSpec(source, spec)) hits.push({ file: name, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Code connector menu semantic resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function writeChunk(index, name, output) {
  index.set(name, output);
  if (typeof index.dir === "string" && index.dir.length > 0) {
    const dir = fs.realpathSync(index.dir);
    if (
      dir.split(path.sep).includes(".restore") ||
      dir.includes(path.join("work", "official-18.35363.2"))
    ) {
      throw Error("Official source directory is immutable");
    }
    const location = path.join(dir, name);
    if (fs.existsSync(location) && !fs.lstatSync(location).isFile()) {
      throw Error("Code connector menu derivation requires a regular assembled file");
    }
    fs.writeFileSync(location, output);
  }
}

export function deriveOfficialUiHostCodeConnectorMenuModule(name, source) {
  if (!matchesSpec(source, chunkSpec)) return source;
  let output = source;
  for (const { before, after, name: ruleName } of hostCodeConnectorMenuRules) {
    if (output.split(before).length !== 2) {
      throw Error("Pinned local Code connector menu anchor mismatch: " + ruleName);
    }
    output = output.replace(before, () => after);
  }
  return output;
}

export function applyOfficialUiHostCodeConnectorMenu(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const { file: resolvedFile, source } = findUniqueChunk(index, chunkSpec);
  const output = deriveOfficialUiHostCodeConnectorMenuModule(resolvedFile, source);
  writeChunk(index, resolvedFile, output);
  return {
    revision: hostCodeConnectorMenuRevision,
    modules: [
      {
        file: resolvedFile,
        originalSha256: sha(source),
        inputSha256: sha(source),
        outputSha256: sha(output),
        rules: hostCodeConnectorMenuRules.map(({ name }) => name),
      },
    ],
  };
}

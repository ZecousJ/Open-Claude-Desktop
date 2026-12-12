/** Exact memory switch guards only; original page exports and archive remain unchanged. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const targetFile = "c6bba3086-CF1SWVWS.js";

export const hostMemoryStatusRevision = "claudex-memory-status-v4";

export const hostMemoryStatusInputHashes = {
  [targetFile]:
    "3df055229f6f90ca1097cb1a44cbd1997be33af7d7d00677b87b05b51c4bbce7",
};

export const hostMemoryStatusOriginalHashes = {
  [targetFile]:
    "3df055229f6f90ca1097cb1a44cbd1997be33af7d7d00677b87b05b51c4bbce7",
};

export const hostMemoryStatusRules = [
  {
    file: targetFile,
    name: "generation-mode-host-status",
    before:
      'control:e=>c(wt,{"aria-labelledby":e.labelId,"aria-describedby":e.descriptionId,mode:"select",',
    after:
      'control:e=>c(__claudexMemoryMode,{control:wt,"aria-labelledby":e.labelId,"aria-describedby":e.descriptionId,mode:"select",',
  },
  {
    file: targetFile,
    name: "generation-switch-host-status",
    before:
      'control:e=>c(D,{"aria-labelledby":e.labelId,"aria-describedby":S?e.descriptionId:void 0,checked:b,',
    after:
      'control:e=>c(__claudexMemorySwitch,{control:D,kind:"generate","aria-labelledby":e.labelId,"aria-describedby":S?e.descriptionId:void 0,checked:b,',
  },
  {
    file: targetFile,
    name: "classic-generation-switch-host-status",
    before:
      'control:e=>i(a,u(c(D,{"aria-labelledby":e.labelId,"aria-describedby":z?e.descriptionId:void 0,checked:P.isAvailable,',
    after:
      'control:e=>i(a,u(c(__claudexMemorySwitch,{control:D,kind:"generate","aria-labelledby":e.labelId,"aria-describedby":z?e.descriptionId:void 0,checked:P.isAvailable,',
  },
  {
    file: targetFile,
    name: "search-switch-host-status",
    before: '!o&&c(D,{"aria-labelledby":e.labelId,checked:a==="on",',
    after:
      '!o&&c(__claudexMemorySwitch,{control:D,kind:"search","aria-labelledby":e.labelId,checked:a==="on",',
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

function isMemoryStatusChunk(source) {
  return (
    source.includes('id:"pvsYTc0TOp"') &&
    source.includes('id:"rMjpxhtlWe"') &&
    source.includes("control:e=>c(wt,{")
  );
}

function transformMemoryStatus(source) {
  let output = source;
  for (const rule of hostMemoryStatusRules) {
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + rule.before.length) !== -1) {
      throw Error("Pinned memory status anchor mismatch: " + rule.name);
    }
    output =
      output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
  }
  return (
    'import {HostMemorySwitch as __claudexMemorySwitch,HostMemoryMode as __claudexMemoryMode} from "./claudex-host-memory-status.js";\n' +
    output
  );
}

export function deriveOfficialUiHostMemoryStatusModule(name, source) {
  if (name !== targetFile && !isMemoryStatusChunk(source)) return source;
  return transformMemoryStatus(source);
}

export function applyOfficialUiHostMemoryStatus(dirOrIndex) {
  const indexMode = isChunkIndex(dirOrIndex);
  const directory = indexMode ? null : fs.realpathSync(dirOrIndex);
  if (!indexMode && directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const entries = loadChunkEntries(dirOrIndex);
  const matches = entries.filter(([, source]) => isMemoryStatusChunk(source));
  if (matches.length !== 1) {
    throw Error(
      `Pinned memory status chunk resolution mismatch: expected 1, got ${matches.length} (${matches.map(([f]) => f).join(", ")})`,
    );
  }
  const [file, input] = matches[0];
  const output = transformMemoryStatus(input);
  if (indexMode) {
    dirOrIndex.set(file, output);
  } else {
    const target = path.join(directory, file);
    if (fs.lstatSync(target).isSymbolicLink()) {
      throw Error("Symlink output rejected");
    }
    fs.writeFileSync(target, output);
  }
  return {
    revision: hostMemoryStatusRevision,
    modules: [
      {
        file,
        originalSha256: hostMemoryStatusOriginalHashes[file] ?? sha(input),
        inputSha256: sha(input),
        outputSha256: sha(output),
        rules: hostMemoryStatusRules.map((rule) => rule.name),
      },
    ],
  };
}

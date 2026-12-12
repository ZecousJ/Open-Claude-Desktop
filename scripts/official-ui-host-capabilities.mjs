/**
 * Explicit, pinned host capability adaptation. This is NOT a permission grant.
 * Permission/ownership changes require a marker emitted by Claudex's readonly
 * adapter. Unmarked upstream objects retain their existing ownership/policy.
 * Call only from the authorized assembly pipeline, never on recovered sources.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostCapabilityRevision = "claudex-skill-capabilities-v11-18";

export const hostCapabilityOriginalHashes = {
  "cc20c35ef-BeLyrSnI.js": "7bfeb26a2a3710e55ece783d34b0edadc49db58b24a53bb64aa6ebdcfaa379f4",
  "c4a859a56-Dv19xMXb.js": "97b7ac4d34f6c646f893061def4ee2277ac0e4bedf24dc4cc769cc89b45c1bd4",
  "cdf025102-Cy03WZR7.js": "98e69ea458c2a36f82eea6e8f6dbe4da9054a5fb74bab938a1c1062b05d5d585",
  "c24c8737b-DhwRpcpG.js": "6e6d516af1c19557702fa6efb3c39bb6fec327577060ba2c27ce57adc6abbf98",
  "c6a2a31c4-DbxTt3K9.js": "e302c23a2e0b44cfdd248fd8fe56d0f0d2f69831177abd089d53b13908d4b085",
  "ccad2f062-Doa_hT8F.js": "5811e1b1f69cc19adfe06f926b4a83387af0a110f12cf6b2a98a798a41293f35",
  "c6dc96821-pyR5Bqiq.js": "eb9dd0a88fd4c26733c5b3c551e0e80f2d26b967c0cd2be9d41fdbabb592d746",
  "ce5782205-DP6cBM5H.js": "978832262d8fb50d1027534d0b64d85a09474b973685a0f7f574b7410305a2cf",
  "cc183b3ab-B8NjHe_7.js": "811e43589b589eb51916b19790e4f57e9a1f439d21968e4451a6abfcde6a558b",
  "c5cd1b4dc-DK0YzQn2.js": "c922fb6e67526535e85de4abb544fa1968deed2e05c330de76504ee085ce6020",
};
export const hostCapabilityInputHashes = { ...hostCapabilityOriginalHashes };

const digest = (text) => createHash("sha256").update(text).digest("hex");

export const hostCapabilityRules = [
  {
    file: "cc20c35ef-BeLyrSnI.js",
    name: "open-claudex-chrome-setup-from-install-hub",
    match: (s) =>
      s.includes('href:"https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn"') &&
      s.includes('href:"/upgrade?from=install_hub"'),
    before:
      'a?{label:r.formatMessage({defaultMessage:"Install",id:"ubmFc8rrea"}),href:"https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn"}:{label:r.formatMessage({defaultMessage:"Upgrade",id:"0h/lPMeYkq"}),href:"/upgrade?from=install_hub",isExternal:!1}',
    after:
      '{label:r.formatMessage({defaultMessage:"Install",id:"ubmFc8rrea"}),href:"/settings/desktop",isExternal:!1}',
  },
  {
    file: "c4a859a56-Dv19xMXb.js",
    name: "preserve-neutral-readonly-control-reason",
    match: (s) =>
      s.includes('case"org_required":return"required"') &&
      s.includes('case"plugin_contained":return"other"'),
    before: 'function bo(e){switch(e){case"org_required":',
    after: 'function bo(e){switch(e){case"host_read_only":return"other";case"org_required":',
  },
  {
    file: "cdf025102-Cy03WZR7.js",
    name: "preserve-skill-host-capabilities",
    match: (s) => s.includes("canEdit:e.viewer.installed?.can_edit??void 0,"),
    before: "canEdit:e.viewer.installed?.can_edit??void 0,",
    after:
      "claudexReadOnly:e.viewer.installed?.claudex_read_only===!0,claudexCanEditContents:e.viewer.installed?.claudex_can_edit_contents===!0,canEdit:e.viewer.installed?.can_edit??void 0,",
  },
  {
    file: "c24c8737b-DhwRpcpG.js",
    name: "enable-original-skill-contents-editor",
    match: (s) =>
      s.includes('Ke("skill_creation").isAvailable') &&
      s.includes("ze=J4($,21,g,Le,W,Re)?K4($,21,g,Le,W,Re,!1):$[25]"),
    before: "ze=J4($,21,g,Le,W,Re)?K4($,21,g,Le,W,Re,!1):$[25]",
    after: "ze=J4($,21,g,Le,W,Re)?K4($,21,g,Le,W,Re,!!W&&!g&&W.claudexCanEditContents===!0):$[25]",
  },
  {
    file: "c6a2a31c4-DbxTt3K9.js",
    name: "separate-skill-ownership-from-edit-capability",
    match: (s) =>
      s.includes('function Et(e){return P(e)||R(e)?"you":e.creatorType==="anthropic"?"anthropic":"org"}'),
    before: 'function Et(e){return P(e)||R(e)?"you":e.creatorType==="anthropic"?"anthropic":"org"}',
    after:
      'function Et(e){if(e.claudexReadOnly===!0&&e.source==="custom"&&e.creatorType==="user"&&e.partitionBy==="account"&&!e.isShared)return"you";return P(e)||R(e)?"you":e.creatorType==="anthropic"?"anthropic":"org"}',
  },
  {
    file: "ccad2f062-Doa_hT8F.js",
    name: "explain-personal-skill-host-readonly-without-fake-org-policy",
    match: (s) =>
      s.includes('function V(e){let t=e.source==="plugin"&&!e.backingPluginId;') &&
      s.includes('"anthropic_provided"'),
    before: 'function V(e){let t=e.source==="plugin"&&!e.backingPluginId;',
    after:
      'function V(e){if(e.claudexReadOnly===!0&&e.source==="custom"&&e.creatorType==="user"&&e.partitionBy==="account"&&!e.isShared&&e.backingPluginRequired!==!0&&e.canRemove===!1)return"host_read_only";let t=e.source==="plugin"&&!e.backingPluginId;',
  },
  {
    file: "c6dc96821-pyR5Bqiq.js",
    name: "display-skill-host-readonly-reason",
    match: (s) =>
      s.includes('function _(e,t){switch(t){case"plugin_contained":') &&
      s.includes('"dnlziXj8PC"'),
    before: 'function _(e,t){switch(t){case"plugin_contained":',
    after:
      'function _(e,t){switch(t){case"host_read_only":return"Read-only in this Web connection";case"plugin_contained":',
  },
  {
    file: "ce5782205-DP6cBM5H.js",
    name: "require-explicit-toggle-for-readonly-skills",
    match: (s) =>
      s.includes("function d(e){return e.canToggle===!1&&e.enabled!==!1?!1:") &&
      s.includes("backingPluginRequired!==!0"),
    before: "function d(e){return e.canToggle===!1&&e.enabled!==!1?!1:",
    after:
      "function d(e){return(e.claudexReadOnly===!0&&e.canToggle!==!0)||(e.canToggle===!1&&e.enabled!==!1)?!1:",
  },
  {
    file: "cc183b3ab-B8NjHe_7.js",
    name: "accept-empty-local-command-catalog",
    match: (s) => s.includes('"empty slash-command list (cold CLI bridge)"'),
    before:
      'async function q(t,n){let r=await U(t,n);if(r.length===0)throw e(Error("empty slash-command list (cold CLI bridge)"),["empty slash-command list (cold CLI bridge)"]);return r}',
    after: "async function q(t,n){return U(t,n)}",
  },
  {
    file: "c5cd1b4dc-DK0YzQn2.js",
    name: "use-remote-command-catalog-in-ssh-drafts",
    match: (s) =>
      s.includes("function kr(e,t){return Ar(e.filter(e=>!Cn.some(t=>e.description?.trimEnd().endsWith(t))),t)}"),
    before:
      "function kr(e,t){return Ar(e.filter(e=>!Cn.some(t=>e.description?.trimEnd().endsWith(t))),t)}",
    after:
      "function kr(_local,remote){return[...(remote??[])].sort((a,b)=>a.name.localeCompare(b.name))}",
  },
];

function applyRule(source, rule, fileLabel) {
  const first = source.indexOf(rule.before);
  if (first < 0 || source.indexOf(rule.before, first + rule.before.length) !== -1) {
    throw Error(`Pinned host capability anchor mismatch: ${fileLabel}/${rule.name}`);
  }
  return source.slice(0, first) + rule.after + source.slice(first + rule.before.length);
}

/** Pure preparation: validate every pinned anchor before changing any file. */
export function prepareOfficialUiHostCapabilities(sources) {
  const output = new Map(sources);
  for (const rule of hostCapabilityRules) {
    const source = output.get(rule.file);
    if (typeof source !== "string") {
      throw Error(`Missing pinned host capability module: ${rule.file}`);
    }
    output.set(rule.file, applyRule(source, rule, rule.file));
  }
  return output;
}

/** Exact derivation for build verification; all unlisted modules are unchanged. */
export function deriveOfficialUiHostCapabilityModule(name, source) {
  const matchingRules = hostCapabilityRules.filter((rule) => rule.match(source));
  if (matchingRules.length === 0) {
    if (Object.hasOwn(hostCapabilityInputHashes, name)) {
      throw Error(`Pinned host capability anchor mismatch: ${name}`);
    }
    return source;
  }
  let result = source;
  for (const rule of matchingRules) {
    result = applyRule(result, rule, name);
  }
  return result;
}

export function applyOfficialUiHostCapabilities(assetsDirOrIndex) {
  const isDir = typeof assetsDirOrIndex === "string";
  const directory = isDir ? fs.realpathSync(assetsDirOrIndex) : null;
  if (directory && directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered official sources are immutable.");
  }

  const allEntries = isDir
    ? fs
        .readdirSync(directory)
        .filter((name) => name.endsWith(".js"))
        .map((name) => {
          const full = path.join(directory, name);
          return [name, fs.readFileSync(full, "utf8")];
        })
    : [...assetsDirOrIndex.entries()];

  const resolvedByFile = new Map();
  for (const rule of hostCapabilityRules) {
    const hits = allEntries.filter(([, content]) => rule.match(content));
    if (hits.length !== 1) {
      throw Error(`Pinned host capability chunk mismatch (${hits.length}) for rule: ${rule.name}`);
    }
    const [fileName] = hits[0];
    if (!resolvedByFile.has(fileName)) resolvedByFile.set(fileName, []);
    resolvedByFile.get(fileName).push(rule);
  }

  const sources = new Map();
  const prepared = new Map();
  for (const [fileName, rules] of resolvedByFile) {
    if (isDir) {
      const full = path.join(directory, fileName);
      if (fs.lstatSync(full).isSymbolicLink()) {
        throw Error("Host capability output cannot be a symlink.");
      }
    }
    const content = isDir
      ? fs.readFileSync(path.join(directory, fileName), "utf8")
      : assetsDirOrIndex.get(fileName);
    sources.set(fileName, content);
    let next = content;
    for (const rule of rules) {
      next = applyRule(next, rule, fileName);
    }
    prepared.set(fileName, next);
  }

  for (const [fileName, content] of prepared) {
    if (isDir) fs.writeFileSync(path.join(directory, fileName), content);
    else assetsDirOrIndex.set(fileName, content);
  }

  return {
    revision: hostCapabilityRevision,
    modules: [...resolvedByFile].map(([fileName, rules]) => ({
      file: fileName,
      originalSha256: hostCapabilityOriginalHashes[fileName] ?? digest(sources.get(fileName)),
      inputSha256: digest(sources.get(fileName)),
      outputSha256: digest(prepared.get(fileName)),
      rules: rules.map((rule) => rule.name),
    })),
  };
}

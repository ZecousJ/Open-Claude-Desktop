/** Bind the original model selector to account preferences and conversation loading. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const modelCatalogStateRevision =
  "original-model-catalog-state-v7-official-18";

const menuListChunk = "shared-34-9ixXn1w2.js";
const selectorChunk = "shared-35-pVyqMFDc.js";
const defaultModelChunk = "shared-19-Cl57LTk8.js";
const completionChunk = "c1ed6bbed-DRoypHu1.js";

export const modelMenuOrderSource = String.raw`function claudexSortModelRows(options) {
  const vendors = new Map();
  const tier = ["astra", "fable", "opus", "ultra", "pro", "sol", "sonnet", "terra", "flash", "haiku", "mini", "lite", "fast", "nano"];
  for (const option of options) {
    const id = /^composer \d/i.test(option.name ?? "")
      ? option.name.toLowerCase().replaceAll(" ", "-")
      : (option.model ?? option.id).split("/").at(-1).toLowerCase();
    const family = id.match(/^(gpt|chatgpt|codex|o(?=\d)|claude|grok|composer|gemini|qwen|deepseek)/)?.[0] ?? "other";
    const vendor = ({ gpt: "openai", chatgpt: "openai", codex: "openai", o: "openai", grok: "xai", composer: "xai" })[family] ?? family;
    const releaseFamily = vendor === "openai" && family !== "o" ? "gpt" : family;
    const version = family === "other" ? null : id.match(/(?:^|[-a-z])v?(\d{1,2})(?:[.-](\d{1,2}))?(?:[.-](\d{1,2}))?(?=[-._]|$)/);
    const variant = tier.findIndex(name => id.split(/[-._]/).includes(name));
    const rank = !version || variant < 0 ? tier.indexOf("sol") : variant;
    const build = !!version && (/(?:^|[-._])latest(?:[-._]build)?$/.test(id) || /\(latest build\)$/i.test(option.name ?? ""));
    const row = { option, major: Number(version?.[1] ?? -1), minor: Number(version?.[2] ?? 0), patch: Number(version?.[3] ?? 0), rank, build };
    if (!vendors.has(vendor)) vendors.set(vendor, new Map());
    const families = vendors.get(vendor);
    if (!families.has(releaseFamily)) families.set(releaseFamily, []);
    families.get(releaseFamily).push(row);
  }
  return [...vendors.values()].flatMap(families => [...families.values()].flatMap(rows =>
    rows.sort((a, b) => b.major - a.major || b.minor - a.minor || b.patch - a.patch ||
      a.rank - b.rank || Number(b.build) - Number(a.build)).map(row => row.option),
  ));
}`;

export const modelCatalogStateInputHashes = {
  [menuListChunk]:
    "dcd26aae32eeff3bddec2daec7a75d735c4fd2a0d66d46863bb18017753938e5",
  [selectorChunk]:
    "8f62ad612694b0de2306f9b08f912bd858df4c9b045b58612ec0cd2bdbb90efe",
  [defaultModelChunk]:
    "5f4e69b7a1b2b82ddadca54fc0185136a366f498df310c288305254a548f7425",
  [completionChunk]:
    "e019264dc6be7f9c89f39f30d614841b08118d8452e195cc148f399d3e30d5a8",
};

export const modelCatalogStateOriginalHashes = {
  ...modelCatalogStateInputHashes,
};

const roleSpecs = {
  menuList: {
    label: "model-catalog-state/menuList",
    includes: [
      'e.section==="deprecated"&&e.id===n.model',
      "I=t.models,L=I.filter(B8),R=I.filter(z8)",
    ],
  },
  selector: {
    label: "model-catalog-state/selector",
    includes: [
      "allModelOptions:Se,mainModels:be,overflowModels:xe",
      'id:"D90Mq4jCm6"',
      "sessionRecordLoaded:H,sessionOpenFailed:ne",
    ],
  },
  defaultModel: {
    label: "model-catalog-state/defaultModel",
    includes: [
      'Ci("console_default_model","model",null,Ja)',
      '"claude-3-5-haiku-latest"',
    ],
  },
  completion: {
    label: "model-catalog-state/completion",
    includes: [
      "tools:bt,effortFor:ce,thinkingModeFor:V",
      "APPEND_MESSAGE_WITH_COMPLETION",
      "function Vv(",
    ],
  },
};

export const modelCatalogStateRules = [
  {
    file: menuListChunk,
    role: "menuList",
    name: "sort-both-model-menu-sections-within-provider",
    before: "I=t.models,L=I.filter(B8),R=I.filter(z8),",
    after:
      "I=t.models,L=claudexSortModelRows(I.filter(B8)),R=claudexSortModelRows(I.filter(z8)),",
  },
  {
    file: selectorChunk,
    role: "selector",
    name: "sort-model-menu-rows-within-provider",
    before: "Se=e,be=e.filter(MP),xe=e.filter(NP),K3($,0,X,be,xe,Se)",
    after:
      "Se=e,be=claudexSortModelRows(e.filter(MP)),xe=claudexSortModelRows(e.filter(NP)),K3($,0,X,be,xe,Se)",
  },
  {
    file: selectorChunk,
    role: "selector",
    name: "keep-provider-together-in-existing-conversation-more-menu",
    before:
      "le=(ce?[ie,ae].map(e=>e.filter(e=>e.model!==H)):A(ae)).filter(OP),",
    after:
      "le=(ce?[claudexSortModelRows(V.filter(e=>e.model!==H))]:A(ae)).filter(OP),",
  },
  {
    file: selectorChunk,
    role: "selector",
    name: "pending-chat-record-uses-original-model-loading",
    before:
      'if(h){if(!Bn)return null;let e=J1($,163,d)?K1($,163,d,_(d,"pointer-events-none max-sm:!w-auto")):$[164],t=N1($,165,Ln,0)||($[166]=Ln===null?void 0:{width:Ln});return G1($,167,T("div",{ref:qt,"aria-hidden":!0,"data-model-selector-pending":"",className:e,style:t}))}',
    after:
      'const __claudexPendingRecord=!j&&!H&&!V;if(h||__claudexPendingRecord){if(!Bn&&!__claudexPendingRecord)return null;let e=J1($,163,d)?K1($,163,d,_(d,"pointer-events-none max-sm:!w-auto")):$[164],t=N1($,165,Ln,0)||($[166]=Ln===null?void 0:{width:Ln});return G1($,167,T("div",{ref:qt,"aria-hidden":!0,"data-model-selector-pending":"",className:e,style:t}))}',
  },
  {
    file: selectorChunk,
    role: "selector",
    name: "new-conversation-uses-current-account-selection",
    before: "ge=(t?he:null)??n??fe,",
    after: "ge=(t?he||void 0:null)??n??fe,",
  },
  {
    file: selectorChunk,
    role: "selector",
    name: "original-loading-and-empty-model-states",
    before: "Me=Ae.length===0?we:null,",
    after:
      'Me=!me||(t&&!l&&!he&&!n&&!r)?"loading":Ae.length===0&&!he&&!n&&!r?"empty":null,',
  },
  {
    file: defaultModelChunk,
    role: "defaultModel",
    name: "account-selection-without-recorded-console-default",
    before:
      'function Tm(e){let t=ym(e),n=Ci("console_default_model","model",null,Ja),r=Ci("console_default_model","overrideSticky",!1,va),i=Ci("console_default_model","nuxId",null,Ja);return r&&n&&vm(n,i),t||n||"claude-3-5-haiku-latest"}',
    after:
      'function Tm(e){let t=ym(e),n=xm().entry?.model;return t||(e?"":n)||""}',
  },
  {
    file: completionChunk,
    role: "completion",
    name: "completion-reads-web-search-eligibility",
    before: "{applicationType:se}=je(),{account:B,activeOrganization:ce}=tt(),",
    after:
      '{hasCapability:__claudexChatCapability}=__claudexModelCatalog("chat"),__claudexWebSearchAvailable=__claudexFeature("web_search").isAvailable,__claudexCanSearchRef=__claudexUseRef(null),__claudexCanSearchInit=(__claudexCanSearchRef.current=model=>__claudexWebSearchAvailable&&__claudexChatCapability(model,"web_search")),{applicationType:se}=je(),{account:B,activeOrganization:ce}=tt(),',
  },
  {
    file: completionChunk,
    role: "completion",
    name: "completion-passes-web-search-ref",
    before:
      "Vv(t,n,r,re,a,ie,s,c,l,u,d,f,p,h,g,_,v,b,S,w,T,E,D,O,k,A,j,M,N,P,I,L,te,R,se,ce,he,ge,Me,oe,le,be,xe,Se,Ae,ue,de,V,fe,pe,me,Ce,ye,ke,Pe,U,we,Te,De,Ne)",
    after:
      "Vv(t,n,r,re,a,ie,s,c,l,u,d,f,p,h,g,_,v,b,S,w,T,E,D,O,k,A,j,M,N,P,I,L,te,R,se,ce,he,ge,Me,oe,le,be,xe,Se,Ae,ue,de,V,fe,pe,me,Ce,ye,ke,Pe,U,we,Te,De,Ne,__claudexCanSearchRef)",
  },
  {
    file: completionChunk,
    role: "completion",
    name: "completion-receives-web-search-ref",
    before:
      "function Vv(t,n,r,i,a,o,s,c,l,u,d,f,p,h,g,_,v,y,b,x,S,C,w,T,E,D,k,A,j,M,N,F,ee,I,L,te,R,ne,re,oe,se,B,ce,V,fe,pe,he,ge,_e,ve,ye,be,xe,Se,Ce,U,we,Te,Ee,De){",
    after:
      "function Vv(t,n,r,i,a,o,s,c,l,u,d,f,p,h,g,_,v,y,b,x,S,C,w,T,E,D,k,A,j,M,N,F,ee,I,L,te,R,ne,re,oe,se,B,ce,V,fe,pe,he,ge,_e,ve,ye,be,xe,Se,Ce,U,we,Te,Ee,De,__claudexCanSearchRef){",
  },
  {
    file: completionChunk,
    role: "completion",
    name: "completion-uses-the-selected-model-for-web-search",
    before:
      "let bt=l(),{completionFacts:xt,completionParams:St}=J_(f,t,{appends:r===Iu.APPEND_MESSAGE_WITH_COMPLETION,organizationUuid:te.uuid,locale:re.locale,model:B,tools:bt,effortFor:ce,thinkingModeFor:V}),",
    after:
      'let __claudexModel=Me||B,bt=(!__claudexCanSearchRef?.current||__claudexCanSearchRef.current(__claudexModel))?l():l().filter(tool=>tool.type!=="web_search_v0"),{completionFacts:xt,completionParams:St}=J_(f,t,{appends:r===Iu.APPEND_MESSAGE_WITH_COMPLETION,organizationUuid:te.uuid,locale:re.locale,model:B,tools:bt,effortFor:ce,thinkingModeFor:V}),',
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, name) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Pinned model catalog state anchor mismatch: " + name);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (
      dir
        .split(path.sep)
        .some((part) => part === ".restore" || part === "claude-frontend-4.4212.0")
    ) {
      throw Error("Recovered sources are immutable");
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const map = new Map();
    for (const file of files) {
      const full = path.join(dir, file);
      if (fs.lstatSync(full).isSymbolicLink()) continue;
      map.set(file, fs.readFileSync(full, "utf8"));
    }
    return {
      dir,
      fromDisk: true,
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
      fromDisk: false,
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
  if (
    dirOrIndex &&
    typeof dirOrIndex.entries === "function" &&
    typeof dirOrIndex.set === "function"
  ) {
    return { ...dirOrIndex, fromDisk: false };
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
      `Semantic chunk resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function detectRole(file, source) {
  for (const [role, spec] of Object.entries(roleSpecs)) {
    if (matchesSpec(source, spec)) return role;
  }
  const base = path.basename(file);
  if (base === menuListChunk) return "menuList";
  if (base === selectorChunk) return "selector";
  if (base === defaultModelChunk) return "defaultModel";
  if (base === completionChunk) return "completion";
  return null;
}

export function deriveOfficialModelCatalogStateModule(file, source, ctx = {}) {
  if (typeof source !== "string") return source;
  const role = ctx.role ?? detectRole(file, source);
  if (!role) return source;
  let output = source;
  for (const rule of modelCatalogStateRules.filter((r) => r.role === role)) {
    output = replaceOnce(output, rule.before, rule.after, rule.name);
  }
  if (role === "menuList" || role === "selector") {
    return modelMenuOrderSource + "\n" + output;
  }
  if (role === "completion") {
    const catalogChunk = ctx.catalogChunk ?? "shared-18-Bt3NXvw5.js";
    const catalogExport = ctx.catalogExport ?? "Of";
    const featureChunk = ctx.featureChunk ?? "shared-3-BSvr9NdN.js";
    const featureExport = ctx.featureExport ?? "UO";
    const vendorFrameMatch = /from"\.\/(vendor-frame-[^"]+\.js)"/.exec(source);
    const vendorFrameChunk = vendorFrameMatch?.[1] ?? "vendor-frame-Dj8s_jIO.js";
    return (
      `import { ${catalogExport} as __claudexModelCatalog } from "./${catalogChunk}";\n` +
      `import { ${featureExport} as __claudexFeature } from "./${featureChunk}";\n` +
      `import { Ms as __claudexUseRef } from "./${vendorFrameChunk}";\n` +
      output
    );
  }
  return output;
}

export function applyOfficialModelCatalogState(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = {};
  for (const [role, spec] of Object.entries(roleSpecs)) {
    resolved[role] = findUniqueChunk(index, spec);
  }
  // Dynamically resolve catalog hook & feature hook from selector chunk & index.
  const catalogImport = /import\{[^}]*\b([A-Za-z0-9_$]+)\s+as\s+Bp\b[^}]*\}from"\.\/([^"]+)"/.exec(
    resolved.selector.source,
  );
  const featureHit = findUniqueChunk(index, {
    label: "model-catalog-state/featureHook",
    includes: [
      "Vm[e].useAvailable()",
      "Vm[e].useEnabledForUser()",
      "skill_plugins_scanning",
    ],
  });
  let featureExport = "UO";
  const featureFnMatch = /function\s+([A-Za-z0-9_$]+)\(e\)\{return\s+Vm\[e\]\.useAvailable\(\)\}/.exec(
    featureHit.source,
  );
  if (featureFnMatch) {
    const expTail = featureHit.source.slice(featureHit.source.lastIndexOf("export{"));
    const expMatch = new RegExp(`\\b${featureFnMatch[1]}\\s+as\\s+([A-Za-z0-9_$]+)\\b`).exec(expTail);
    if (expMatch) featureExport = expMatch[1];
  }
  const ctx = {
    catalogChunk: catalogImport?.[2] ?? "shared-18-Bt3NXvw5.js",
    catalogExport: catalogImport?.[1] ?? "Of",
    featureChunk: featureHit.file,
    featureExport,
  };
  const modules = Object.entries(resolved).map(([role, { file, source }]) => {
    const output = deriveOfficialModelCatalogStateModule(file, source, {
      ...ctx,
      role,
    });
    return { role, file, input: source, output };
  });
  for (const item of modules) {
    index.set(item.file, item.output);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, item.file), item.output);
    }
  }
  return {
    revision: modelCatalogStateRevision,
    modules: modules.map((item) => ({
      file: item.file,
      originalSha256:
        modelCatalogStateOriginalHashes[item.file] ?? sha(item.input),
      inputSha256: sha(item.input),
      outputSha256: sha(item.output),
      rules: modelCatalogStateRules
        .filter((rule) => rule.role === item.role)
        .map((rule) => rule.name),
    })),
  };
}

/** Derived Chat protocol compatibility only; no engine permission or vendor verification changes. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostCompletionRevision = "claudex-host-completion-v4-official-18";

const toolsChunk = "c15d0fe8c-Czb7T0Bn.js";
const settingsChunk = "c71860c77-DK0ejEPg.js";

export const hostCompletionSourceHashes = {
  [toolsChunk]:
    "c1e2b085c04f8d15c6957fad5f30d6e043c299e044d4601e340a5a5da9ce8500",
  [settingsChunk]:
    "870da941ed059c94e1cfc113b3297af7e8328af6397134c018c82aabd42db2bd",
};

export const protocolPredicateSource =
  'function __claudexTextChatProtocol(state) {\n  const account = state?.account, org = state?.activeOrganization;\n  const descriptor = account?.claudex_frontend_completion_protocol;\n  return !!account && typeof account.uuid === "string" && account.uuid.length > 0 &&\n    !!org && typeof org.uuid === "string" && org.uuid.length > 0 && descriptor?.version === 1 && descriptor.account_uuid === account.uuid &&\n    descriptor.organization_uuid === org.uuid && descriptor.protocol === "text-chat-v1" &&\n    descriptor.surface === "chat" && descriptor.completion_path === "/chat_conversations/:id/completion" &&\n    descriptor.automatic_client_tools === "unsupported";\n}\nfunction __claudexKnownChatPath(pathname, state) {\n  return ((pathname === "/comparison" || pathname === "/comparison/") && state?.account?.claudex_comparison_supported === true) || pathname === "/new" || pathname === "/new/" || /^\\/chat\\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\/?$/i.test(pathname ?? "");\n}\n';

const toolsSpec = {
  label: "host-completion/tools",
  includes: [
    'type:"artifacts_v0",name:"artifacts"',
    'type:"repl_v0",name:"repl"',
    'type:"web_search_v0",name:"web_search"',
    "widgetNames:b(y(x,S),_)",
  ],
};

const settingsSpec = {
  label: "host-completion/settings",
  includes: [
    'id:"GOx7x4mbZd"',
    'source:`feature_preview_${t}`',
    'e==="enabled_artifacts_attachments"',
    'e==="preview_feature_uses_artifacts"',
  ],
};

export const hostCompletionRules = [
  {
    file: toolsChunk,
    role: "tools",
    name: "bind-chat-protocol-and-widget-filter",
    before:
      "function tw(e,t,n,r,i,a,o,s){let c=$C(i),l=[...c.filter(n=>(e||!Va.has(n))&&(t||n!==va.OfferScheduleV0)),...n,...[...a].filter(e=>!c.includes(e)&&!ew.has(e))];return o&&l.push(...ao),l.filter(e=>!s.has(e))}",
    after:
      protocolPredicateSource +
      "function tw(e,t,n,r,i,a,o,s,__limited){let c=$C(i),l=[...(__limited?[]:c.filter(n=>(e||!Va.has(n))&&(t||n!==va.OfferScheduleV0))),...n,...[...a].filter(e=>(__limited||!c.includes(e))&&!ew.has(e))];return o&&!__limited&&l.push(...ao),l.filter(e=>!s.has(e))}",
  },
  {
    file: toolsChunk,
    role: "tools",
    name: "pass-limited-flag-to-widget-builder",
    before:
      "(a,s)=>tw(a,i,s,e,zv(),r,(o||pe(\"__gb__3540273420\"))&&tC(),t?n:Ow)",
    after:
      "(a,s,__limited)=>tw(a,i,s,e,zv(),r,(o||pe(\"__gb__3540273420\"))&&tC(),t?n:Ow,__limited)",
  },
  {
    file: toolsChunk,
    role: "tools",
    name: "gate-automatic-artifact-and-repl-tools",
    before:
      'n.push({type:"artifacts_v0",name:"artifacts"}),(e?.enabled_artifacts_attachments??!0)&&n.push({type:"repl_v0",name:"repl"})',
    after:
      '!t.claudexLimited&&n.push({type:"artifacts_v0",name:"artifacts"}),(!t.claudexLimited||t.claudexExplicitRepl)&&(e?.enabled_artifacts_attachments??!0)&&n.push({type:"repl_v0",name:"repl"})',
  },
  {
    file: toolsChunk,
    role: "tools",
    name: "bind-chat-protocol-in-tool-hook",
    before:
      "function Iw(e,t,n){let $=J9(26),r=N1($,0,e,0)||($[1]=e??{}),",
    after:
      "function Iw(e,t,n){const __host=dt(),__path=Tt(),__limited=__claudexTextChatProtocol(__host)&&__claudexKnownChatPath(__path,__host),__explicitRepl=e?.enabled_artifacts_attachments===true||__host?.account?.settings?.enabled_artifacts_attachments===true;let $=J9(28),r=N1($,0,e,0)||($[1]=e??{}),",
  },
  {
    file: toolsChunk,
    role: "tools",
    name: "wire-chat-protocol-into-tool-builder",
    before:
      "w=N5($,4,l,o,i,h,f,d,c,b,_,C,v,m,a,x,S,y,u,g,e?.enabled_mcp_tools,e?.enabled_web_search,s,()=>sw({enabled_mcp_tools:e?.enabled_mcp_tools,enabled_web_search:e?.enabled_web_search,enabled_artifacts_attachments:i},{connectorTools:e=>qC(Iv(a,e,c,m,o),v),parentFrameTools:l,parentIntegrationName:u,blocksWebSearch:h,sendToUser:g,projectKnowledgeSearch:!!s,widgetNames:b(y(x,S),_),pageTools:[...d,...f],hidesAskUserInput:C}));",
    after:
      "w=N5($,4,l,o,i,h,f,d,c,b,_,C,v,m,a,x,S,y,u,g,e?.enabled_mcp_tools,e?.enabled_web_search,s,__limited,__explicitRepl,()=>sw({enabled_mcp_tools:e?.enabled_mcp_tools,enabled_web_search:e?.enabled_web_search,enabled_artifacts_attachments:i},{connectorTools:e=>qC(Iv(a,e,c,m,o),v),parentFrameTools:l,parentIntegrationName:u,blocksWebSearch:h,sendToUser:g,projectKnowledgeSearch:!!s,widgetNames:b(y(x,S),_,__limited),pageTools:[...d,...f],hidesAskUserInput:C,claudexLimited:__limited,claudexExplicitRepl:__explicitRepl}));",
  },
  {
    file: settingsChunk,
    role: "settings",
    name: "host-settings-predicate-and-preserve-saved",
    before:
      "function zr(){let $=J9(8),e=Ur(),t=Object.keys(e).length>0,{account:n}=B(),i=N0($,0,0)||($[0]={madeByApp:!0}),{mutate:a}=Fe(i),o=c(!1),s=hn(),l=n?.settings;if(b(()=>{if(!l)return;",
    after:
      protocolPredicateSource +
      "function zr(){const __limited=__claudexTextChatProtocol(B());let $=J9(8),e=Ur(),t=Object.keys(e).length>0,{account:n}=B(),i=N0($,0,0)||($[0]={madeByApp:!0}),{mutate:a}=Fe(i),o=c(!1),s=hn(),l=n?.settings;if(b(()=>{if(!l||__limited)return;",
  },
  {
    file: settingsChunk,
    role: "settings",
    name: "settings-effect-dependencies",
    before:
      "e&&n&&a({enabled_artifacts_attachments:!1})},m(l,a,s)),!t)return;",
    after:
      "e&&n&&a({enabled_artifacts_attachments:!1})},m(l,a,s,__limited)),!t)return;",
  },
  {
    file: settingsChunk,
    role: "settings",
    name: "host-settings-control-state",
    before: "function Vr(e){let $=J9(31),",
    after:
      "function Vr(e){const __limited=__claudexTextChatProtocol(B());let $=J9(31),",
  },
  {
    file: settingsChunk,
    role: "settings",
    name: "host-settings-visible-readonly",
    before:
      'return N3($,27,C,D,x,0)||($[30]=p("div","flex w-full flex-col",d(H,{label:x,description:C,control:D})))}',
    after:
      'if(__limited&&(t==="enabled_artifacts_attachments"||t==="preview_feature_uses_artifacts"))return p("div","flex w-full flex-col",d(H,{label:x,description:C,control:d(T,{checked:w,disabled:!0,"aria-labelledby":E})}));return N3($,27,C,D,x,0)||($[30]=p("div","flex w-full flex-col",d(H,{label:x,description:C,control:D})))}',
  },
];

const hash = (source) => createHash("sha256").update(source).digest("hex");

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceUnique(source, before, after, label) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) !== -1) {
    throw Error(`Pinned host-completion anchor mismatch: ${label}`);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    const sourceRoots = [
      process.env.CLAUDEX_OFFICIAL_EXTRACTED,
      process.env.CLAUDEX_OFFICIAL_UI_SOURCE,
    ]
      .filter((root) => root && fs.existsSync(root))
      .map((root) => fs.realpathSync(root));
    if (
      dir.split(path.sep).includes(".restore") ||
      sourceRoots.some((root) => dir === root || dir.startsWith(root + path.sep))
    ) {
      throw Error("Recovered official sources are immutable.");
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

function detectRole(name, source) {
  const base = path.basename(name);
  if (typeof source === "string") {
    if (matchesSpec(source, toolsSpec)) return "tools";
    if (matchesSpec(source, settingsSpec)) return "settings";
  }
  if (base === toolsChunk) return "tools";
  if (base === settingsChunk) return "settings";
  return null;
}

export function deriveOfficialUiHostCompletionModule(name, source) {
  if (typeof source !== "string") return source;
  const role = detectRole(name, source);
  if (!role) return source;
  let output = source;
  for (const rule of hostCompletionRules.filter((r) => r.role === role)) {
    output = replaceUnique(output, rule.before, rule.after, `${path.basename(name)}/${rule.name}`);
  }
  return output;
}

export function applyOfficialUiHostCompletion(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const targets = [
    { role: "tools", ...findUniqueChunk(index, toolsSpec) },
    { role: "settings", ...findUniqueChunk(index, settingsSpec) },
  ];
  const prepared = targets.map(({ role, file, source }) => {
    if (index.fromDisk) {
      const location = path.join(index.dir, file);
      if (fs.lstatSync(location).isSymbolicLink()) {
        throw Error("Host-completion derived output cannot be a symlink.");
      }
    }
    return {
      role,
      file,
      source,
      output: deriveOfficialUiHostCompletionModule(file, source),
    };
  });
  for (const item of prepared) {
    index.set(item.file, item.output);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, item.file), item.output);
    }
  }
  return {
    revision: hostCompletionRevision,
    modules: prepared.map((item) => ({
      file: item.file,
      originalSha256: hash(item.source),
      outputSha256: hash(item.output),
      rules: hostCompletionRules
        .filter((rule) => rule.role === item.role)
        .map((rule) => rule.name),
    })),
  };
}

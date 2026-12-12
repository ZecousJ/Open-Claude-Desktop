/** Refresh original conversation queries when the desktop cloud snapshot changes. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const hostListUpdatesRevision =
  "claudex-conversation-list-updates-v6-official-18";
export const hostListUpdatesTarget = "index-D4cbgaZ8.js";
export const projectInstructionsTarget = "c9b54eb90-DlfIwb1v.js";

export const hostListUpdatesInputHashes = {
  [hostListUpdatesTarget]:
    "996b1dc867eaf4c0ee00c5dcf1dd26fdc727f95e36ddfd42949140e100484c21",
  [projectInstructionsTarget]:
    "e6a9a0cf34b48b0d23e416770cfe3360100f18314c77d09eb5186950959ae5f7",
};
export const hostListUpdatesOriginalHashes = {
  ...hostListUpdatesInputHashes,
};

export const listUpdatesEffect = `function claudexObserveConversationLists(queryClient, orgUuid, target = window) {
  if (!orgUuid || typeof target.__claudexConversationListsRevision !== "number") return;
  const filters = [
    { queryKey: ["chat_conversation_list", { orgUuid }] },
    { queryKey: ["served-recents-search", orgUuid] },
    { queryKey: ["conversation_search_v2", { orgUuid }] },
    { queryKey: ["project_list", { orgUuid }] },
    { queryKey: ["project_list_v2", { orgUuid }] },
    { queryKey: ["projects_count", { orgUuid }] },
    { queryKey: ["project", { orgUuid }] },
    { queryKey: ["project_list_conversations", { orgUuid }] },
    { queryKey: ["sessions_api_list_sessions", { orgUuid }] },
    { queryKey: ["sessions_api_get_session", { orgUuid }] },
    { queryKey: ["trigger-sessions", { orgUuid }] },
    { queryKey: ["trigger-sessions-rollup", { orgUuid }] },
    { queryKey: ["cc-project-grouping-sessions", orgUuid] },
    { queryKey: ["epitaxy-sidebar-ath", orgUuid] },
    { queryKey: ["epitaxy-sidebar-ath", "projects", orgUuid] },
  ];
  let active = true, running = false, requested = 0, handled = 0;
  const refresh = async () => {
    if (running) return;
    running = true;
    try {
      while (active && requested > handled) {
        const version = requested;
        await Promise.all(filters.map(filter => queryClient.cancelQueries(filter)));
        if (!active) return;
        await Promise.all(filters.map(filter => queryClient.invalidateQueries(filter)));
        handled = version;
      }
    } finally { running = false; }
  };
  const changed = () => {
    requested = target.__claudexConversationListsRevision;
    void refresh().catch(() => console.warn("Claudex conversation lists could not be refreshed."));
  };
  target.addEventListener("claudex:conversation-lists-invalidated", changed);
  changed();
  return () => { active = false; target.removeEventListener("claudex:conversation-lists-invalidated", changed); };
}
`;

const roleSpecs = {
  shell: {
    label: "host-list-updates/shell",
    includes: [
      'keepUnsavedTurnMarks:!0,reason:null',
      'claude_ai_persisted_cache_retention',
      "function JOt(){",
    ],
  },
  projectInstructions: {
    label: "host-list-updates/projectInstructions",
    includes: [
      'id:"LiA4o5y3Gk"',
      'id:"WL3FdCcP2y"',
      'id:"uQIXv73nBK"',
      "prompt_template:e",
    ],
  },
};

export const hostListUpdatesRules = [
  {
    file: hostListUpdatesTarget,
    role: "shell",
    name: "desktop-list-update-consumer",
    before: "function JOt(){",
    after: `${listUpdatesEffect}\nfunction JOt(){`,
  },
  {
    file: hostListUpdatesTarget,
    role: "shell",
    name: "original-shell-list-subscription",
    before:
      "let v=!!m,y=h?.uuid,b=g!==void 0&&g===y,x=__(),S=sve(),C=Bde(),w=C.off,T=C.by,E=m?.uuid,D=k(!1),O=k(null);return Y(()=>{",
    after:
      "let v=!!m,y=h?.uuid,b=g!==void 0&&g===y,x=__(),S=sve(),C=Bde(),w=C.off,T=C.by,E=m?.uuid,D=k(!1),O=k(null);Y(()=>claudexObserveConversationLists(e,y),z(e,y));return Y(()=>{",
  },
  // The dialog owns one nullable draft. The textarea follows the query again
  // when an edit is undone or an external update matches a retained draft.
  {
    file: projectInstructionsTarget,
    role: "projectInstructions",
    name: "release-synchronized-project-draft",
    before: "u(()=>{c!==void 0&&(W.current=!1)},s(c));",
    after: "u(()=>{if(!W.current&&V.current===_.prompt_template){V.current=null;B(null)}},s(_.prompt_template));",
  },
  {
    file: projectInstructionsTarget,
    role: "projectInstructions",
    name: "retain-current-project-edit",
    before: "V.current=e===_.prompt_template?null:e,c===void 0&&B(V.current)",
    after: "V.current=!W.current&&e===_.prompt_template?null:e,B(V.current)",
  },
  {
    file: projectInstructionsTarget,
    role: "projectInstructions",
    name: "project-editor-reads-dialog-draft",
    before: "T=re(),{0:E,1:ne}=a(null),D=E??i,",
    after: "T=re(),D=i,",
  },
  {
    file: projectInstructionsTarget,
    role: "projectInstructions",
    name: "preserve-untrimmed-text-while-editing",
    before: "e=>{ne(e.target.value),b(P(e.target.value))}",
    after: "e=>b(e.target.value)",
  },
  {
    file: projectInstructionsTarget,
    role: "projectInstructions",
    name: "wait-for-project-instructions-save",
    before:
      'if(!h){W.current=!0,B(V.current),m(),q({prompt_template:e}).then(()=>{he(e),g(t)||n()},e=>{me(_.uuid),g(t)||J(e)});return}U(!0);try{if(await q({prompt_template:e}),U(!1),g(t)){Y();return}B(V.current),he(e),h(),m(),n()}catch(e){let n=e;if(U(!1),g(t)){Y();return}J(n)}',
    after:
      "W.current=!0,U(!0);try{if(await q({prompt_template:e}),g(t)){Y();return}if(V.current===null||P(V.current)!==e)return;he(V.current),h?.(),m(),n()}catch(e){let n=e;if(me(_.uuid),g(t)){Y();return}J(n)}finally{W.current=!1,U(!1)}",
  },
];

const sha = (text) => createHash("sha256").update(text).digest("hex");

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, name) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Pinned list-update anchor mismatch: " + name);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("List updates require an assembled module");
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
  if (base === hostListUpdatesTarget) return "shell";
  if (base === projectInstructionsTarget) return "projectInstructions";
  return null;
}

export function deriveOfficialUiHostListUpdatesModule(file, source) {
  if (typeof source !== "string") return source;
  const role = detectRole(file, source);
  if (!role) return source;
  let output = source;
  for (const rule of hostListUpdatesRules.filter((r) => r.role === role)) {
    output = replaceOnce(output, rule.before, rule.after, rule.name);
  }
  return output;
}

export function applyOfficialUiHostListUpdates(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = [
    { role: "shell", ...findUniqueChunk(index, roleSpecs.shell) },
    {
      role: "projectInstructions",
      ...findUniqueChunk(index, roleSpecs.projectInstructions),
    },
  ];
  const prepared = resolved.map(({ role, file, source }) => {
    if (index.fromDisk) {
      const location = path.join(index.dir, file);
      if (!fs.lstatSync(location).isFile()) {
        throw Error("List updates require an assembled module");
      }
    }
    return {
      role,
      file,
      input: source,
      output: deriveOfficialUiHostListUpdatesModule(file, source),
    };
  });
  for (const item of prepared) {
    index.set(item.file, item.output);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, item.file), item.output);
    }
  }
  return {
    revision: hostListUpdatesRevision,
    modules: prepared.map((item) => ({
      file: item.file,
      originalSha256:
        hostListUpdatesOriginalHashes[item.file] ?? sha(item.input),
      inputSha256: sha(item.input),
      outputSha256: sha(item.output),
      rules: hostListUpdatesRules
        .filter((rule) => rule.role === item.role)
        .map((rule) => rule.name),
    })),
  };
}

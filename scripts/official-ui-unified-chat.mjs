import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const unifiedChatFiles = [
  "shared-21-BUn2XD-K.js",
  "ca2ef848d-DB7vm2Fo.js",
  "c65edf914-BDaTTqVv.js",
  "shared-46-COUEDbjK.js",
  "shared-35-pVyqMFDc.js",
  "cc011544b-dUA1TicP.js",
  "shared-45-kbnHPesJ.js",
  "ca768caa9-1pY16UlH.js",
  "c2771e1f6-D_fiUOnV.js",
  "c623cddd3-BWf3MVoU.js",
  "cbd6c85c8-C48Y_H6u.js",
  "shared-19-Cl57LTk8.js",
  "index-D4cbgaZ8.js",
];

export const retiredChatPages = ["c71860c77-BcXPtAtm.js"];

const roleSpecs = {
  placeholder: {
    label: "unified-chat/placeholder",
    includes: [
      '"data-testid":"conversation-loading-placeholder"',
      "h-frame-row",
    ],
  },
  transcript: {
    label: "unified-chat/transcript",
    includes: [
      "onShownLate:S.cancel",
      "placeholderHold:E,onPresented:S.arm",
      "iFsDVRnIHW",
    ],
  },
  routeLoading: {
    label: "unified-chat/routeLoading",
    includes: [
      'n==="given_up"||i&&a?c(gr,{conversationUuid:t,failed:r}):r===void 0?c(Ye,{className:"flex h-full"})',
    ],
  },
  modeNav: {
    label: "unified-chat/modeNav",
    includes: [
      ".cowork.data-privacy-controls",
      'icon:"Tasks",label:"Cowork"',
      'id:"ejEGdxSUGs"',
    ],
  },
  settingsNav: {
    label: "unified-chat/settingsNav",
    includes: [
      'href:"/settings/cowork"',
      'id:"+MH0VdRCHz"',
      'testId:"settings-nav-import"',
    ],
  },
  settingsLoader: {
    label: "unified-chat/settingsLoader",
    includes: [
      'Q("cowork",()=>t(()=>import("./c71860c77-BcXPtAtm.js")',
      'id:"U6j5yOpKQh"',
    ],
  },
  settingsPreload: {
    label: "unified-chat/settingsPreload",
    includes: [
      'cowork:()=>r(()=>import("./c71860c77-BcXPtAtm.js"))',
      '"data-privacy-controls":',
    ],
  },
  settingsRoutes: {
    label: "unified-chat/settingsRoutes",
    includes: [
      '{path:"cowork",component:EV}',
      '{path:"claude-code",component:cF}',
    ],
  },
  recentsList: {
    label: "unified-chat/recents-list",
    includes: ['defaultMessage:"Search recents..."', "codeRowLinkComponent:", "Bh as EpitaxySessionsRoute"],
  },
  recentsRoutes: {
    label: "unified-chat/recents-routes",
    includes: ["Ft as ChatsPageClient,q as RecentsRoute", "s(Ot,{reportsRecentsLoad:!0})"],
  },
  searchPalette: {
    label: "unified-chat/searchPalette",
    includes: ["new_task_nav", "listingsPending!==!0"],
  },
  commandRegistry: {
    label: "unified-chat/commandRegistry",
    includes: ['new_task_nav:{description:', 'href:"/task/new"'],
  },
  routerEntry: {
    label: "unified-chat/routerEntry",
    includes: [
      'path:"task/new",component:qC("TaskNewRoute")',
      'path:"task/examples"',
      "function NBt({location:e})",
    ],
  },
  retiredCoworkSettings: {
    label: "unified-chat/retiredCoworkSettings",
    includes: ["/settings/cowork", "cowork_backend"],
    prefix: "c71860c77-",
  },
};

function matchesSpec(file, source, spec) {
  if (spec.prefix && !path.basename(file).startsWith(spec.prefix)) return false;
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceUnique(source, before, after, label) {
  if (before instanceof RegExp) {
    const flags = before.flags.includes("g") ? before.flags : before.flags + "g";
    const matches = [...source.matchAll(new RegExp(before.source, flags))];
    if (matches.length !== 1) {
      throw Error(`Unified chat regex anchor mismatch (${label}): got ${matches.length}`);
    }
    const m = matches[0];
    const replacement = typeof after === "function" ? after(...m) : after;
    return source.slice(0, m.index) + replacement + source.slice(m.index + m[0].length);
  }
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error(`Unified chat anchor mismatch (${label})`);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function editNodes(file, source, visit) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const edits = [];
  const replace = (node, value) =>
    edits.push({ start: node.getStart(tree), end: node.end, value });
  const walk = (node) => {
    if (visit(node, tree, replace, edits)) return;
    ts.forEachChild(node, walk);
  };
  walk(tree);
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, edit.start) + edit.value + source.slice(edit.end);
  }
  return source;
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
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
    if (matchesSpec(file, source, spec)) hits.push({ file, source });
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
    if (role === "retiredCoworkSettings") continue;
    if (matchesSpec(file, source, spec)) return role;
  }
  return null;
}

export function deriveUnifiedChat(file, source, ctx = {}) {
  if (typeof source !== "string") return source;
  const base = path.basename(file);
  const role = ctx.role ?? detectRole(base, source);
  if (!role) return source;

  if (role === "placeholder") {
    return editNodes(base, source, (node, _tree, replace) => {
      if (!ts.isFunctionDeclaration(node) || node.name?.text !== "Yq") return;
      replace(
        node,
        `let claudexRouteSkeleton;
export function claudexTakeRouteEntrance(uuid) {
  const shown = claudexRouteSkeleton === uuid;
  claudexRouteSkeleton = undefined;
  return shown;
}
function Yq(e) {
  const { className: t, conversationUuid, widthBesidePane: r, titleRowStaysInPlace: i, hold: o } = e;
  const placeholder = l(null);
  k(() => {
    if (!conversationUuid) return;
    const frame = requestAnimationFrame(() => {
      if (placeholder.current?.checkVisibility?.({ visibilityProperty: true })) {
        claudexRouteSkeleton = conversationUuid;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, v(conversationUuid));
  const s = i !== void 0 && i;
  const c = o === void 0 ? { none: "route" } : o;
  const d = Dq(!s && iu() && !Je()) !== null;
  const f = r ? { marginInlineEnd: \`calc(100% - \${r})\`, "--chat-list-inset": "0px" } : void 0;
  const m = a("flex-col gap-2 px-[var(--df-ceded-gutter,0px)]", "overflow-hidden [scrollbar-gutter:stable_both-edges] md:px-[calc(var(--df-ceded-gutter,0px)+0.75rem)] [.dframe-pane-primary_&]:ms-[calc(var(--df-content-gutter,0px)-var(--df-content-gutter-start,0px))]", t);
  const y = p("div", { className: a("shrink-0", !d && "h-frame-row") });
  const x = _("div", a(Aq, jq, "pt-1"), p(Kq, { hold: c }));
  return n("div", { ref: placeholder, "data-testid": "conversation-loading-placeholder", "aria-hidden": true, style: f, className: m, children: v(y, x) });
}`,
      );
      return true;
    });
  }

  if (role === "transcript") {
    const placeholderChunk = ctx.placeholderFile ?? "shared-21-BUn2XD-K.js";
    const vendorFrameMatch = /from"\.\/(vendor-frame-[^"]+\.js)"/.exec(source);
    const vendorFrameChunk = vendorFrameMatch?.[1] ?? "vendor-frame-Dj8s_jIO.js";
    source = replaceUnique(
      source,
      "onShownLate:S.cancel",
      "onShownLate:S.arm",
      "transcript/onShownLate",
    );
    source = replaceUnique(
      source,
      "S=AR(t,N1($,0,b,()=>b()?.shownAt)),C=Qa()",
      'S=AR(t,N1($,0,b,()=>b()?.shownAt));__claudexRouteEntranceEffect(()=>{if(u!=="pending"&&claudexTakeRouteEntrance(t)&&u==="rows"&&!p&&!a)S.arm()},x(t,u,p,a,S.arm));let C=Qa()',
      "transcript/routeEntrance",
    );
    return (
      `import { claudexTakeRouteEntrance } from "./${placeholderChunk}";\n` +
      `import { ws as __claudexRouteEntranceEffect } from "./${vendorFrameChunk}";\n` +
      source
    );
  }

  if (role === "routeLoading") {
    return replaceUnique(
      source,
      'r===void 0?c(Ye,{className:"flex h-full"})',
      'r===void 0?c(Ye,{className:"flex h-full",conversationUuid:t})',
      "routeLoading/conversationUuid",
    );
  }

  if (role === "modeNav") {
    source = replaceUnique(
      source,
      ".cowork.data-privacy-controls",
      ".data-privacy-controls",
      "modeNav/privacy-route",
    );
    source = replaceUnique(
      source,
      'M=N4($,0,m,s,b,S,e=>e==="code"&&b?"code":e==="cowork"&&S?"cowork":m&&!s?"chat":"cowork")',
      'M=N4($,0,m,s,b,S,e=>e==="code"&&b?"code":e==="cowork"&&S?"cowork":!s&&(!S||m)?"chat":"cowork")',
      "modeNav/iO-clamp-chat-default",
    );
    source = replaceUnique(
      source,
      'if(!e){let e=Qd&&t?["chat"]:[];if(a&&e.push("cowork"),(!_||e.length===0)&&e.push("code"),e.includes("chat")&&(a||n.loading||!o||s||f||h)){v=u(["cowork",...e.filter(Hz)]);break bb0}v=u(e);break bb0}',
      'if(!e){let __claudexWebHost=typeof window!=="undefined"&&!!window.__claudexOfficialAccountContext;let e=Qd&&(t||__claudexWebHost)?["chat"]:[];if(a&&e.push("cowork"),(!_||e.length===0)&&e.push("code"),e.includes("chat")&&(a||(!__claudexWebHost&&(n.loading||!o))||s||f||h)){v=u(["cowork",...e.filter(Hz)]);break bb0}v=u(e);break bb0}',
      "modeNav/Bz-web-host-loading",
    );
    source = editNodes(base, source, (node, _tree, replace) => {
      if (!ts.isFunctionDeclaration(node)) return;
      if (node.name?.text === "sK") {
        replace(
          node,
          'function sK(){const home={mode:AK(),icon:"Chats",label:"Claudex"};return{chat:home,cowork:home,code:oK.code}}',
        );
        return true;
      }
      if (node.name?.text === "cK") {
        replace(node, 'function cK(){return"Claudex"}');
        return true;
      }
      if (node.name?.text === "hK") {
        replace(node, "function hK(){const{codeSide:e}=mK();return{codeSide:e,coworkPill:null}}");
        return true;
      }
      if (node.name?.text === "NK") {
        replace(
          node,
          'function NK(){const e=Fd(),t=Om(),n=pK(),r=n!==null&&n.reason===null&&n.discoveryUpsell===void 0&&n.hidden!==!0;if(t)return MK;const home=e.some(m=>m==="chat"||m==="cowork");const out=[...(home?[AK()]:[]),...(r&&e.includes("code")?["code"]:[])];return out.length>=2?out:MK}',
        );
        return true;
      }
    });
    return source;
  }

  if (role === "settingsNav") {
    return replaceUnique(
      source,
      /if\(p&&!M\)\{let t=N0\(\$,59,0\)\|\|\(\$\[59\]=T\(pd,\{defaultMessage:"Cowork",id:"\+MH0VdRCHz"\}\)\);e\.push\(\{id:"cowork",href:"\/settings\/cowork",label:t,name:s\.formatMessage\(\{defaultMessage:"Cowork",id:"\+MH0VdRCHz"\}\),icon:"Tasks"\}\)\}/,
      "",
      "settingsNav/remove-cowork",
    );
  }

  if (role === "settingsLoader") {
    return replaceUnique(
      source,
      /,cowork:Q\("cowork",\(\)=>t\(\(\)=>import\("\.\/c71860c77-BcXPtAtm\.js"\),__vite__mapDeps\(\[0,1\]\)\)\)/,
      "",
      "settingsLoader/remove-cowork",
    );
  }

  if (role === "settingsPreload") {
    return replaceUnique(
      source,
      /,cowork:\(\)=>r\(\(\)=>import\("\.\/c71860c77-BcXPtAtm\.js"\)\)/,
      "",
      "settingsPreload/remove-cowork",
    );
  }

  if (role === "settingsRoutes") {
    return replaceUnique(
      source,
      '{path:"cowork",component:EV},',
      "",
      "settingsRoutes/remove-cowork",
    );
  }

  if (role === "recentsList") {
    return replaceUnique(
      source,
      "Bh as EpitaxySessionsRoute",
      "Bh as EpitaxySessionsRoute,mh as ClaudexRecentsList",
      "recentsList/export",
    );
  }

  if (role === "recentsRoutes") {
    const listFile = ctx.recentsListFile ?? "cbd6c85c8-C48Y_H6u.js";
    source = replaceUnique(
      source,
      "s(Ot,{reportsRecentsLoad:!0})",
      "s(ClaudexRecentsList,{reportsRecentsLoad:!0})",
      "recentsRoutes/recents",
    );
    source = replaceUnique(source, "var K=Nt,Pt=Ot;", "var K=Nt,Pt=ClaudexRecentsList;", "recentsRoutes/chats");
    return `import { ClaudexRecentsList } from "./${listFile}";\n` + source;
  }

  if (role === "searchPalette") {
    return source.replaceAll("new_task_nav", "new_conversation");
  }

  if (role === "commandRegistry") {
    let removed = 0;
    source = editNodes(base, source, (node, tree, _replace, edits) => {
      if (!ts.isPropertyAssignment(node) || node.name.getText(tree) !== "new_task_nav") return;
      const props = node.parent.properties;
      const idx = props.indexOf(node);
      if (idx < props.length - 1) {
        edits.push({ start: node.getStart(tree), end: props[idx + 1].getStart(tree), value: "" });
      } else if (idx > 0) {
        edits.push({ start: props[idx - 1].end, end: node.end, value: "" });
      } else {
        edits.push({ start: node.getStart(tree), end: node.end, value: "" });
      }
      removed++;
      return true;
    });
    if (removed !== 1) throw Error("Expected one standalone task command");
    return source;
  }

  if (role === "routerEntry") {
    source = replaceUnique(
      source,
      'WVt=Z({getParentRoute:()=>bQ,path:"task/new",component:qC("TaskNewRoute")})',
      'WVt=Z({getParentRoute:()=>bQ,path:"task/new",beforeLoad:()=>{throw FC({href:"/new",replace:!0})}})',
      "routerEntry/task-new",
    );
    source = replaceUnique(
      source,
      'throw FC({href:`/task/new${e.searchStr}`,replace:!0})',
      'throw FC({href:"/new",replace:!0})',
      "routerEntry/task-examples",
    );
    source = replaceUnique(
      source,
      "function NBt({location:e}){",
      `function NBt({location:e}){if(e.pathname==="/settings/cowork")throw FC({href:"/settings/general",replace:!0});const __claudexSearch=new URLSearchParams(e.searchStr);if(/^\\/(?:task(?:\\/(?:new|examples))?|cowork(?:\\/new)?)\\/?$/.test(e.pathname)||(e.pathname==="/new"&&(["cowork","task"].includes(__claudexSearch.get("mode"))||["cowork","task"].includes(__claudexSearch.get("surface"))))){__claudexSearch.delete("mode");__claudexSearch.delete("surface");throw FC({href:"/new"+(__claudexSearch.size?"?"+__claudexSearch:""),replace:!0});}`,
      "routerEntry/guard-cowork-routes",
    );
    source = replaceUnique(
      source,
      'i=N1($,2,t,0)||($[3]=!t&&N(fle,{className:"draggable-none"}));',
      'i=N1($,2,t,0)||($[3]=!t&&!(typeof window!=="undefined"&&!!window.__claudexOfficialAccountContext)&&N(fle,{className:"draggable-none"}));',
      "routerEntry/suppress-cowork-beta-badge",
    );
    return source;
  }

  return source;
}

export function applyUnifiedChat(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = {};
  for (const [role, spec] of Object.entries(roleSpecs)) {
    if (role === "retiredCoworkSettings") continue;
    resolved[role] = findUniqueChunk(index, spec);
  }
  const placeholderFile = resolved.placeholder.file;
  const prepared = [];
  for (const [role, hit] of Object.entries(resolved)) {
    const output = deriveUnifiedChat(hit.file, hit.source, {
      role,
      placeholderFile,
      recentsListFile: resolved.recentsList.file,
    });
    prepared.push({ file: hit.file, output });
  }
  for (const item of prepared) {
    index.set(item.file, item.output);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, item.file), item.output);
    }
  }
  for (const file of retiredChatPages) {
    if (index.map?.has(file)) index.map.delete(file);
    if (index.fromDisk) {
      const full = path.join(index.dir, file);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    }
  }
  return true;
}

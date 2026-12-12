import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostConnectorLimitRevision = "claudex-custom-connector-lifecycle-v8";

const connectorSchema = "shared-3-BSvr9NdN.js";
const directoryBrowser = "shared-18-Bt3NXvw5.js";
const wizard = "ce99eb202-Dv3LJNhI.js";
const refresh = "shared-35-pVyqMFDc.js";
const directorySchema = "c384c256e-B7HeuaVR.js";
const directoryWizard = "c68689876-Cxfsahfg.js";
const directoryPage = "c6e2a37b3-DY0f4Q-G.js";
const connectorDetail = "c08e79e85-D0_4yR7b.js";
const toolPermissions = "c4ac4d9d6-BHiSV3GX.js";
const defaultUseGetChunk = "shared-160-FX4Old8v.js";

export const hostConnectorLimitOriginalHashes = {
  [connectorSchema]: "",
  [connectorDetail]: "",
  [toolPermissions]: "",
  [directoryBrowser]: "",
  [directorySchema]: "",
  [directoryWizard]: "",
  [directoryPage]: "",
  [refresh]: "",
  [wizard]: "",
};

export const hostConnectorLimitInputHashes = {
  [connectorSchema]: "",
  [connectorDetail]: "",
  [toolPermissions]: "",
  [directoryBrowser]: "",
  [directorySchema]: "",
  [directoryWizard]: "",
  [directoryPage]: "",
  [refresh]: "",
  [wizard]: "",
};

const hostAuthentication = hostAuthenticatedExpression.replace(/\be\b/g, "__claudexConnectorAccount");

const overridesDeclaration = `{account:__claudexConnectorAccount,activeOrganization:__claudexConnectorOrganization}=be(),__claudexConnectorFrame=typeof window<"u"&&window.__claudexOfficialAccountContext,__claudexConnectorOverrides=__claudexConnectorAccount?.claudex_custom_connector_creation===true&&(${hostAuthentication})&&!!__claudexConnectorOrganization?.uuid&&(!__claudexConnectorFrame||(__claudexConnectorFrame.accountUuid===__claudexConnectorAccount.uuid&&__claudexConnectorFrame.orgUuid===__claudexConnectorOrganization.uuid)),`;

function managedDetailHeader(useGetChunk) {
  return (
    `import{er as __claudexUseGet}from"./${useGetChunk}";` +
    `function useManagedConnectorDetail(orgUuid,serverUuid,opts){return __claudexUseGet(orgUuid&&serverUuid?\`/api/organizations/\${orgUuid}/mcp/remote_servers/\${serverUuid}\`:null,{queryKey:["claudex-managed-connector-detail",orgUuid,serverUuid],enabled:!!(orgUuid&&serverUuid&&opts?.enabled),meta:{noToast:!0}});}\n`
  );
}

const chunkSpecs = [
  {
    role: "connector-schema",
    defaultFile: connectorSchema,
    match: (s) =>
      s.includes("label:c().nullable().optional(),owner_account_uuid:") &&
      s.includes("installation_source:c().nullable().optional()"),
    rules: [
      {
        file: connectorSchema,
        name: "decode-host-connector-description",
        before: "label:c().nullable().optional(),owner_account_uuid:",
        after: "label:c().nullable().optional(),description:c().optional(),owner_account_uuid:",
      },
    ],
  },
  {
    role: "connector-detail",
    defaultFile: connectorDetail,
    match: (s) =>
      s.includes('Ve=re("claudeai_mcp_servers_with_connection")') &&
      s.includes('id:"YuGYokTijv"') &&
      s.includes("J1($,98,p.connector)"),
    prepend: (ctx) => managedDetailHeader(ctx.useGetChunk ?? defaultUseGetChunk),
    rules: [
      {
        file: connectorDetail,
        name: "read-managed-connector-description",
        before: '{activeOrganization:ze}=ie(),Ve=re("claudeai_mcp_servers_with_connection"),',
        after:
          '{activeOrganization:ze}=ie(),managed=p.connector?.cai_flags?.includes("claudex_managed")===true,{data:managedDetail}=useManagedConnectorDetail(ze?.uuid,p.connector?.uuid,{enabled:managed}),description=managed?managedDetail?.description:p.description,Ve=re("claudeai_mcp_servers_with_connection"),',
      },
      {
        file: connectorDetail,
        name: "managed-connector-detail-display",
        before:
          'jr=N1($,357,p.description,0)||($[358]=p.description&&l(ft,{markdown:p.description,className:"text-body-regular text-secondary [&>div]:whitespace-normal"})),',
        after:
          'jr=N1($,357,description,0)||($[358]=description&&l(ft,{markdown:description,className:"text-body-regular text-secondary [&>div]:whitespace-normal"})),',
      },
      {
        file: connectorDetail,
        name: "managed-connector-offline-state",
        before: "let ir=J1($,98,p.connector)",
        after:
          'if(managed&&!p.isConnected){return d("div","px-6 pb-6",f(l("h2",{className:"text-heading-semibold text-primary",children:p.name}),description&&l(ft,{markdown:description,className:"text-body-regular text-secondary"}),!p.connector.isConnecting&&l(M,{defaultMessage:"Connection issue",id:"YuGYokTijv"})));}let ir=J1($,98,p.connector)',
      },
      {
        file: connectorDetail,
        name: "managed-connector-lifecycle",
        before: "ie=J1($,1,n)?K1($,1,n,!we(n)&&!(n!==void 0&&ye(n))):$[2],",
        after:
          'ie=J1($,1,n)?K1($,1,n,!n?.cai_flags?.includes("claudex_managed")&&!we(n)&&!(n!==void 0&&ye(n))):$[2],',
      },
      {
        file: connectorDetail,
        name: "managed-connector-disconnect",
        before: 'wr=G2($,348,d("div","flex items-center gap-2",f(xr,Cr))),',
        after:
          'wr=managed?d("div","flex items-center gap-2",f(null,Cr)):G2($,348,d("div","flex items-center gap-2",f(xr,Cr))),',
      },
    ],
  },
  {
    role: "tool-permissions",
    defaultFile: toolPermissions,
    match: (s) =>
      s.includes('componentName:"ViewToolApprovalsGroup"') &&
      s.includes("showPermissionControl:!0,"),
    rules: [
      {
        file: toolPermissions,
        name: "managed-connector-permission-heading",
        before: "ee=G1($,37,c(vr,{id:_,lead:I})),",
        after: 'ee=o.cai_flags?.includes("claudex_managed")?c("div",{id:_}):G1($,37,c(vr,{id:_,lead:I})),',
      },
      {
        file: toolPermissions,
        name: "managed-connector-approval-history",
        before:
          'B=N1($,75,o,0)||($[76]=c(he,{fallback:null,componentName:"ViewToolApprovalsGroup",children:c(bn,{connector:o})})),',
        after:
          'B=o.cai_flags?.includes("claudex_managed")?void 0:N1($,75,o,0)||($[76]=c(he,{fallback:null,componentName:"ViewToolApprovalsGroup",children:c(bn,{connector:o})})),',
      },
      {
        file: toolPermissions,
        name: "managed-connector-group-permissions",
        before: "ue=G2($,14,i(a,d(ce,le))),",
        after: 'ue=l.cai_flags?.includes("claudex_managed")?void 0:G2($,14,i(a,d(ce,le))),',
      },
      {
        file: toolPermissions,
        name: "managed-connector-tool-permissions",
        before: "showPermissionControl:!0,",
        after: 'showPermissionControl:!l.cai_flags?.includes("claudex_managed"),',
      },
    ],
  },
  {
    role: "directory-schema",
    defaultFile: directorySchema,
    match: (s) =>
      s.includes('verified_tier:U(l(["anthropic","partner","community"])).optional(),taxonomy:') &&
      s.includes("/api/directory/plugins"),
    rules: [
      {
        file: directorySchema,
        name: "retain-approved-connector-template",
        before: 'verified_tier:U(l(["anthropic","partner","community"])).optional(),taxonomy:',
        after: 'verified_tier:U(l(["anthropic","partner","community"])).optional(),legacy:r().optional(),taxonomy:',
      },
    ],
  },
  {
    role: "directory-page",
    defaultFile: directoryPage,
    match: (s) => s.includes('let t=e.thenInitOAuth||k&&e.audience==="self",'),
    rules: [
      {
        file: directoryPage,
        name: "respect-approved-connector-sign-in-mode",
        before: 'let t=e.thenInitOAuth||k&&e.audience==="self",',
        after:
          'let t=e.thenInitOAuth||k&&e.audience==="self"&&e.params.mcp_directory_server_uuid===void 0,',
      },
    ],
  },
  {
    role: "directory-wizard",
    defaultFile: directoryWizard,
    match: (s) =>
      s.includes("function K(e){return e.gates.urlTemplate===!0&&B(e.server)?e.server.urlTemplate:void 0}") &&
      s.includes("installSpecEnabled:S,"),
    rules: [
      {
        file: directoryWizard,
        name: "use-original-connector-template-form",
        before: "function K(e){return e.gates.urlTemplate===!0&&B(e.server)?e.server.urlTemplate:void 0}",
        after:
          'function K(e){return(e.gates.urlTemplate===!0||e.server.sourceFeed==="claudex")&&B(e.server)?e.server.urlTemplate:void 0}',
      },
      {
        file: directoryWizard,
        name: "use-published-connector-setup-fields",
        before: "installSpecEnabled:S,",
        after: 'installSpecEnabled:S&&t.sourceFeed!=="claudex",',
      },
    ],
  },
  {
    role: "directory-browser",
    defaultFile: directoryBrowser,
    match: (s) =>
      s.includes('function mF(){return iF("production")}') &&
      s.includes("function TW(e){") &&
      s.includes('ur("conditional_mcp_directory_servers","visibility",AI,kI)'),
    rules: [
      {
        file: directoryBrowser,
        name: "map-approved-template-to-original-install-form",
        before: "urlOptions:void 0,urlAnyHost:!0};",
        after:
          'urlOptions:void 0,urlAnyHost:!0,...e.checks.review.by?.type==="your_admin"&&{urlTemplate:YF(e.legacy,e.slug??"")}};',
      },
      {
        file: directoryBrowser,
        name: "approved-connector-directory-origin",
        before: 'function mF(){return iF("production")}',
        after: "function mF(){return window.location.origin}",
      },
      {
        file: directoryBrowser,
        name: "approved-connector-directory-endpoint-options",
        before: 'l=t.review.state!=="done";',
        after: 'l=t.review.state!=="done"&&e.source_feed!=="claudex";',
      },
      {
        file: directoryBrowser,
        name: "approved-connector-directory-endpoint-options-readback",
        before: 'let r=BF(e),i=r==="community",a=e.legacy,o=VF(e,t,i);',
        after:
          'let r=BF(e),i=r==="community",a=e.legacy,o=VF(e,t,i&&a?.source_feed!=="claudex"&&e.checks.review.by?.type!=="your_admin");',
      },
      {
        file: directoryBrowser,
        name: "approved-connector-directory-selection",
        before: 'function WP(e){return e.verifiedTier!=="community"&&e.sourceFeed!=="custom"}',
        after:
          'function WP(e){return e.sourceFeed==="claudex"||e.verifiedTier!=="community"&&e.sourceFeed!=="custom"}',
      },
      {
        file: directoryBrowser,
        name: "approved-connector-directory-provenance",
        before: "sourceFeed:i?.source_feed}}",
        after: 'sourceFeed:e.checks.review.by?.type==="your_admin"?"claudex":i?.source_feed}}',
      },
      {
        file: directoryBrowser,
        name: "approved-connector-directory-visibility",
        before:
          'i=ur("conditional_mcp_directory_servers","visibility",AI,kI),a=i.length>0?i:e?.visibilityTagsWhenConfigEmpty??AI,',
        after: 'i=ur("conditional_mcp_directory_servers","visibility",AI,kI),a=["claudex"],',
      },
      {
        file: directoryBrowser,
        name: "custom-connector-creation-grant",
        before: 'n=t===void 0||t,r=sr()==="free",i=Ad(n&&r?void 0:wW),',
        after:
          `{account:__claudexConnectorAccount,activeOrganization:__claudexConnectorOrganization}=Y(),` +
          `__claudexConnectorFrame=typeof window<"u"&&window.__claudexOfficialAccountContext,` +
          `__claudexConnectorCreation=__claudexConnectorFrame||__claudexConnectorAccount?.claudex_host_authentication?__claudexConnectorAccount?.claudex_custom_connector_creation===true&&(${hostAuthentication})&&!!__claudexConnectorOrganization?.uuid&&(!__claudexConnectorFrame||(__claudexConnectorFrame.accountUuid===__claudexConnectorAccount.uuid&&__claudexConnectorFrame.orgUuid===__claudexConnectorOrganization.uuid)):void 0,` +
          `n=(t===void 0||t)&&__claudexConnectorCreation!==false,` +
          `r=sr()==="free"&&__claudexConnectorCreation!==true,` +
          `i=Ad(n&&r?void 0:wW),`,
      },
    ],
  },
  {
    role: "custom-connector-wizard",
    defaultFile: wizard,
    match: (s) =>
      s.includes('ze=vt("dig_dug"),Be=ve("dig_dug_provisioned_oauth"),') &&
      s.includes('w=vt("dig_dug"),T=ve("dig_dug_provisioned_oauth"),'),
    rules: [
      {
        file: wizard,
        name: "custom-connector-oauth-overrides-grant",
        before: 'ze=vt("dig_dug"),Be=ve("dig_dug_provisioned_oauth"),',
        after:
          `${overridesDeclaration}ze=vt("dig_dug")||__claudexConnectorOverrides,Be=ve("dig_dug_provisioned_oauth")||__claudexConnectorOverrides,`,
      },
      {
        file: wizard,
        name: "custom-connector-retain-public-https-overrides",
        before: 'ln=!!F&&!!E?.discovery&&(Y??"").trim()!==(b??"")&&ar(Y,Fe)&&!Ze((Y??"").trim()),',
        after:
          'ln=!!F&&!!E?.discovery&&(Y??"").trim()!==(b??"")&&ar(Y,Fe)&&!__claudexConnectorOverrides&&!Ze((Y??"").trim()),',
      },
      {
        file: wizard,
        name: "custom-connector-https-oauth-overrides",
        before: 'w=vt("dig_dug"),T=ve("dig_dug_provisioned_oauth"),D=J3($,3,T,w,n)?K3($,3,T,w,n,w&&T&&Ze(n)):$[6],',
        after:
          `${overridesDeclaration}w=vt("dig_dug")||__claudexConnectorOverrides,T=ve("dig_dug_provisioned_oauth")||__claudexConnectorOverrides,D=__claudexConnectorOverrides?ar(n,!1)&&!or(n)&&!ir(n):J3($,3,T,w,n)?K3($,3,T,w,n,w&&T&&Ze(n)):$[6],`,
      },
    ],
  },
  {
    role: "connector-refresh",
    defaultFile: refresh,
    match: (s) =>
      s.includes("function x1(){") &&
      s.includes("await y1(n,r,e,t?.orgFilteredList?a:i)") &&
      s.includes("setRemoteToolsRefreshing"),
    rules: [
      {
        file: refresh,
        name: "connector-refresh-original-tool-decoder",
        before: /,zf as Wl,zl as Gl\}from"(\.\/shared-12-[^"]+\.js)"/,
        after: ',gb as __claudexDecodeConnectorTools,zf as Wl,zl as Gl}from"$1"',
      },
      {
        file: refresh,
        name: "connector-refresh-original-tool-filter",
        before: /,zh as sp,zv as cp\}from"(\.\/shared-8-[^"]+\.js)"/,
        after: ',Cy as __claudexSplitConnectorTools,zh as sp,zv as cp}from"$1"',
      },
      {
        file: refresh,
        name: "connector-refresh-host-inventory",
        before: "await y1(n,r,e,t?.orgFilteredList?a:i)",
        after:
          `const __host=window.__claudexOfficialAccountContext;` +
          `if(__host?.orgUuid===n&&__host.accountUuid===r){` +
          `ff.getState().setRemoteToolsRefreshing(e,!0);` +
          `try{await new Promise((resolve,reject)=>{` +
          `const stream=new EventSource("/api/organizations/"+n+"/mcp/v2/"+"bootstrap");` +
          `let tools,connected=!1;` +
          `const fail=()=>{stream.close();reject(Error("Connector tools are unavailable."));};` +
          `stream.addEventListener("error",fail,{once:!0});` +
          `stream.addEventListener("server_base",ev=>{const res=JSON.parse(ev.data);if(res.uuid===e)connected=res.connected===!0;});` +
          `stream.addEventListener("tools",ev=>{const res=JSON.parse(ev.data);if(res.server_uuid===e&&Array.isArray(res.tools))tools=res.tools;});` +
          `stream.addEventListener("completed",()=>{stream.close();if(!connected||!tools||window.__claudexOfficialAccountContext!==__host)return fail();try{const{modelVisible,appOnly}=__claudexSplitConnectorTools(__claudexDecodeConnectorTools(tools));ff.getState().setRemoteTools(e,modelVisible,appOnly);resolve();}catch(err){reject(err);}},{once:!0});` +
          `});}catch(err){ff.getState().setRemoteToolsRefreshError(e,{message:err.message});throw err;}finally{ff.getState().setRemoteToolsRefreshing(e,!1);}return;}` +
          `await y1(n,r,e,t?.orgFilteredList?a:i)`,
      },
    ],
  },
];

export const hostConnectorLimitRules = chunkSpecs.flatMap((spec) =>
  spec.rules.map(({ file, name, before, after }) => ({
    file,
    name,
    before: typeof before === "string" ? before : before.source,
    after,
  })),
);

const sha = (source) => createHash("sha256").update(source).digest("hex");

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
    const location = path.join(dir, file);
    const stat = fs.lstatSync(location);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      throw Error("Custom connector creation derivation requires an unlinked regular file");
    }
    fs.writeFileSync(location, content);
  }
}

function replaceRule(source, before, after, label) {
  if (typeof before === "string") {
    const at = source.indexOf(before);
    if (at < 0 || source.indexOf(before, at + before.length) >= 0) {
      throw Error(`Pinned custom connector creation anchor mismatch: ${label}`);
    }
    return source.slice(0, at) + after + source.slice(at + before.length);
  }
  const flags = before.flags.includes("g") ? before.flags : `${before.flags}g`;
  const matches = [...source.matchAll(new RegExp(before.source, flags))];
  if (matches.length !== 1) {
    throw Error(`Pinned custom connector creation anchor mismatch: ${label} (matches=${matches.length})`);
  }
  return source.replace(before, after);
}

function deriveWithContext(name, source, ctx = {}) {
  if (typeof source !== "string") return source;
  const matched = chunkSpecs.filter((spec) => spec.match(source));
  if (matched.length === 0) return source;
  let output = source;
  for (const spec of matched) {
    for (const rule of spec.rules) {
      output = replaceRule(output, rule.before, rule.after, `${rule.name} (${name})`);
    }
    if (spec.prepend) {
      output = spec.prepend(ctx) + output;
    }
  }
  return output;
}

export function deriveOfficialUiHostConnectorLimitModule(name, source) {
  return deriveWithContext(name, source, { useGetChunk: defaultUseGetChunk });
}

function findUseGetChunk(index) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (source.includes('"Query error"') && source.includes("dJ=(e,t,n)=>E(uJ(e,t,n))") && /\bdJ as er\b/.test(source)) {
      hits.push(file);
    }
  }
  if (hits.length !== 1) {
    throw Error(`Semantic useGet chunk resolution failed: expected 1 match, got ${hits.length}`);
  }
  return hits[0];
}

export function applyOfficialUiHostConnectorLimit(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const useGetChunk = findUseGetChunk(index);
  const resolved = chunkSpecs.map((spec) => {
    const hits = [];
    for (const [file, source] of index.entries()) {
      if (spec.match(source)) hits.push({ file, source });
    }
    if (hits.length !== 1) {
      throw Error(
        `Semantic connector limit chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
      );
    }
    return { spec, ...hits[0] };
  });
  const modules = resolved.map(({ spec, file, source }) => ({
    spec,
    name: file,
    input: source,
    output: deriveWithContext(file, source, { useGetChunk }),
  }));
  for (const { name, output } of modules) {
    writeChunkIfBacked(index, name, output);
  }
  return {
    revision: hostConnectorLimitRevision,
    modules: modules.map(({ spec, name, input, output }) => ({
      file: name,
      originalSha256: sha(input),
      inputSha256: sha(input),
      outputSha256: sha(output),
      rules: spec.rules.map((rule) => rule.name),
    })),
  };
}

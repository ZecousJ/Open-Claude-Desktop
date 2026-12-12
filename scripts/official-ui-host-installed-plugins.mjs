/** Pinned host installed-library summaries. No invented native component/path inventory. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostInstalledPluginsRevision =
  "claudex-installed-plugin-summary-v8";

const listChunk = "cf0e8a0d3-CUA-8tVa.js";
const mergeChunk = "c40f64ad8-DJOVDX7s.js";
const pluginDetailChunk = "ccf794ab8-CxPulw3M.js";
const setWebEnabledChunk = "cb4f9a930-CqO3uXBn.js";
const installPluginChunk = "c9805634d-BR3jvM_L.js";
const uninstallAndEnabledActionChunk = "cd72e67d6-XkeQApIy.js";
const toggleLocalChunk = "ca5b0a285-CP_wej-H.js";
const addMarketplaceChunk = "c5d360ea5-C2Xuh6rd.js";
const removeMarketplaceChunk = "c53b2458a-DPqJWIdw.js";
const actionsChunk = "c653e7dc0-BAsFm81M.js";
const libraryDetailChunk = "c24c8737b-DhwRpcpG.js";
const searchChunk = "ccea1f474-BiEDFGqz.js";
const customizeChunk = "c76f00e40-D8-gWg81.js";
const discoveryCardsChunk = "ce446a475-DcqOIMrY.js";
const installTargetChunk = "c3f8083d2-SsIrxECr.js";

const defaultSharedImports = {
  account: { file: "shared-0-Bs78JH-j.js", exported: "Eh" },
  memo: { file: "vendor-frame-Dj8s_jIO.js", exported: "As" },
  discoveryCards: {
    file: discoveryCardsChunk,
    cardsExport: "I",
    listExport: "u",
  },
};

export const hostInstalledPluginsOriginalHashes = {
  [listChunk]:
    "e9d4295f07039668bbe837a406588ce4a6f985cafc3705a4d97c34273c33832f",
  [mergeChunk]:
    "ecbf5d46b07609ca5767de09b79d8972d1929d4854d4ebc253ca25c6dceec3ab",
  [pluginDetailChunk]:
    "37b91614d6547933c959c19f781792ef15a8b18d2f9cbf2eb077b60fe636a40e",
  [setWebEnabledChunk]:
    "3cfb013078c09ca0a220061e1373c4b24ca761a6b8f15486941cc5bc5cabbb39",
  [installPluginChunk]:
    "fa587dbbe8506de01c7424dca7281f6a0b4a3f4e79adf5c60cc862e4ca0adb6f",
  [uninstallAndEnabledActionChunk]:
    "9e46a5eb9c1bf9f5f1e8dcef9bb752d2fe15a1251dd45af5c82d847abe02b19d",
  [toggleLocalChunk]:
    "8518328a6ac4e79cb2dac7d6af3a104c2bdcbfe3cea0f541178e05e9745da64f",
  [addMarketplaceChunk]:
    "3b693382d1ec4ddc22f4116631ab89798966820623833809c476474d72f7e07c",
  [removeMarketplaceChunk]:
    "e6ded75e9a2af3fd341de6a9205c2949b33380d16b84e73ccd2f4517d75aaad4",
  [actionsChunk]:
    "0c31983af4c5ab79966f5f47da2536b8ed75f57b4bc3033aac47392ad9c9338e",
  [libraryDetailChunk]:
    "6e6d516af1c19557702fa6efb3c39bb6fec327577060ba2c27ce57adc6abbf98",
  [searchChunk]:
    "714dc54d8143af04d1c4d818a472382ece3c6b3186738f3abfae6fa98a211dc2",
  [customizeChunk]:
    "71b3d336a8b73deecc871a1dee3880c8e9eae9fb32d7b46aa7514c32c766a9a1",
  [discoveryCardsChunk]:
    "e0ee52fedf20374b95583df27ee5f66f835a53caf9ce4a01dfc5fca78046b1bd",
  [installTargetChunk]:
    "01b9a658c872f9cfa8cac73c512e4cd915644fa0125e2469a1ff4e0ab00e0548",
};

export const hostInstalledPluginsInputHashes = {
  ...hostInstalledPluginsOriginalHashes,
};

export const installedSummaryHostSource = `function __claudexInstalledSummaryHost(context) { const e=context?.account; return ${hostAuthenticatedExpression} && typeof context?.activeOrganization?.uuid === "string" && context.activeOrganization.uuid.length > 0; }\n`;

const managedDetailProjection = `function __claudexPluginDetail(detail, record) {
 if (record.claudex_organization_plugin === true) return {...detail,id:record.id,backendId:record.id,source:"org",notOnThisComputer:false,claudexOrganizationPlugin:true};
 if (record.claudex_local_marketplace === true) return {...detail,id:record.id,source:"local",notOnThisComputer:false,claudexLocalMarketplace:true};
 return {...detail,id:record.id};
}
`;

export const installedSummaryDetailSource =
  managedDetailProjection +
  `function l(id,options) {
 const context=__claudexDetailAccount(), supported=__claudexInstalledSummaryHost(context) && typeof id === "string" && /^plugin_[a-f0-9]{24}$/.test(id);
 const vendor=__claudexVendorPluginDetail(supported ? null : id, options);
 const read=we(supported ? id : undefined,{enabled:supported,quietFailure:true});
 if(!supported)return vendor;
 return {data:read.data ? __claudexPluginDetail(a(read.data),read.data) : null,isLoading:read.isLoading,error:read.error ?? null,resolvedViaRemoteApi:true,linkVerdict:read.isError ? "failed" : null,retryLink:()=>read.refetch()};
}
`;

const registeredRepositoryQuery =
  "function useClaudexRegisteredRepositories(enabled) {\n" +
  "  const context = ye();\n" +
  '  const bridge = globalThis["claude.web"]?.CustomPlugins;\n' +
  '  const mode = hr() ? "ccd" : "cowork";\n' +
  '  const active = enabled && __claudexInstalledSummaryHost(context) && typeof bridge?.listMarketplaces === "function" && typeof bridge?.removeMarketplace === "function";\n' +
  "  const query = er({\n" +
  '    queryKey: ["marketplaces", "claudex-registered-repositories", context?.account?.uuid, mode],\n' +
  "    enabled: active,\n" +
  '    queryFn: () => bridge.listMarketplaces([], {mode, scope:"registered-repositories"}),\n' +
  "  });\n" +
  "  return {active, rows: active ? query.data : undefined, refetch: query.refetch};\n" +
  "}\n";

const chunkSpecs = [
  {
    role: "list",
    defaultFile: listChunk,
    includes: [
      "customizeSyncOfMissingPlugins",
      "pluginKeptOut",
      "servedListIsMembership:",
    ],
  },
  {
    role: "merge",
    defaultFile: mergeChunk,
    includes: [
      "orgInstallListedWhileOff",
      "isDownloadedAndOff",
      "shared_copy_on",
      "ownKeptOutBy:",
    ],
  },
  {
    role: "pluginDetail",
    defaultFile: pluginDetailChunk,
    includes: [
      "resolvedViaRemoteApi:",
      "linkVerdict:",
      "isScanFilteredRestore:",
      "readsTheServersRecordInTheCodeTab",
    ],
  },
  {
    role: "setWebEnabled",
    defaultFile: setWebEnabledChunk,
    includes: [
      "claudeai.plugins.turn_on_reread_result",
      "actsOnServedRecord:!0",
      "composedMoves:W.get(t)",
    ],
  },
  {
    role: "installPlugin",
    defaultFile: installPluginChunk,
    includes: [
      'y==="servedRow"',
      "composedMoves:b",
      "ranAccountPass",
      "getDownloadedRemotePlugins",
    ],
  },
  {
    role: "uninstallAndEnabledAction",
    defaultFile: uninstallAndEnabledActionChunk,
    includes: [
      "claudeai.fusion.uninstall_failed",
      "claudeai.fusion.uninstalled",
      "ccdPluginRemoveByInstall",
      "4ipmjbYc32",
    ],
  },
  {
    role: "toggleLocal",
    defaultFile: toggleLocalChunk,
    includes: [
      "Failed to toggle plugin",
      "claudeai.fusion.toggled",
      "actsOnServedRecord:!1",
    ],
  },
  {
    role: "addMarketplace",
    defaultFile: addMarketplaceChunk,
    includes: [
      'savedTo:"this_computer"',
      "ManageMarketplacesDialog",
      "hnzoQ2sXM6",
    ],
  },
  {
    role: "removeMarketplace",
    defaultFile: removeMarketplaceChunk,
    includes: [
      "claudeai.fusion.source.removed",
      "folderOnRemoval",
      "P?.removeMarketplace",
    ],
  },
  {
    role: "actions",
    defaultFile: actionsChunk,
    includes: [
      "isWebInstallEnabled:d,webEnabledIds:f",
      "fusion_detail_uninstall",
      "setWebPluginEnabled:b.web.setEnabled",
    ],
  },
  {
    role: "libraryDetail",
    defaultFile: libraryDetailChunk,
    includes: [
      "plugin:A,shell:oi",
      "plugin-header-finish-setup",
      "Synced from a repository",
    ],
  },
  {
    role: "search",
    defaultFile: searchChunk,
    includes: [
      "customize-unified-search-results",
      "customize-unified-search-in-page",
      "customize-unified-search-categories",
    ],
  },
  {
    role: "customize",
    defaultFile: customizeChunk,
    includes: [
      "marketplace_add_refused_toast",
      "UYlPDbWMZe",
      "17nTx/XEph",
      "QbGUW01p0C",
    ],
  },
  {
    role: "discoveryCards",
    defaultFile: discoveryCardsChunk,
    includes: ["discover-home", "N9GJozQabJ", "XMZLKVfh4K", "BLtNuGqL4L"],
  },
  {
    role: "installTarget",
    defaultFile: installTargetChunk,
    includes: [
      'isFromDefaultMarketplace:e.plugin.partition_by==="marketplace"',
      "partitionBy:i?null:H({plugin:e,provenance:t})",
    ],
  },
];

export const hostInstalledPluginsRules = [
  // merge
  {
    file: mergeChunk,
    role: "merge",
    name: "project-server-confirmed-installed-organization-row",
    before: "return{id:_?s(g):f({name:p,marketplaceName:m}),backendId:g,",
    after:
      "return{id:i.claudex_organization_plugin===true?g:_?s(g):f({name:p,marketplaceName:m}),...(i.claudex_organization_plugin===true&&{claudexOrganizationPlugin:true}),backendId:g,",
  },
  {
    file: mergeChunk,
    role: "merge",
    name: "explicit-host-summary-input",
    before: "function le(e,t,n,r,a,s,c=ce,l=!1,u=L,d=!1,f=L,p=!1,m=!1){",
    after:
      "function le(e,t,n,r,a,s,c=ce,l=!1,u=L,d=!1,f=L,p=!1,m=!1,__hostSummary=!1){",
  },
  {
    file: mergeChunk,
    role: "merge",
    name: "installed-summary-disabled-membership",
    before:
      'let h=new Set,g=e=>p?null:o(e.viewer.installed);if(n==="web"){',
    after:
      'let h=new Set,g=e=>p?null:o(e.viewer.installed);if(__hostSummary){const rows=[],seen=new Set();for(const item of e??[]){if(!Y(item)||item.viewer?.added!==true||!item.viewer.installed)continue;const client={...q(item),id:item.plugin.backend_id};if(seen.has(client.id))continue;seen.add(client.id);rows.push(R(item,client,"server",n,L,d));}return{rows,projectKeys:h,offListRows:[],ownKeptOutBy:new Set};}if(n==="web"){',
  },

  // installTarget
  {
    file: installTargetChunk,
    role: "installTarget",
    name: "preserve-organization-approval-on-discovery-card",
    before: 'isInstalled:t.has(i)||t.has(o),source:"remote",',
    after:
      'isInstalled:t.has(i)||t.has(o),...(e.claudex_organization_plugin===true&&{claudexOrganizationPlugin:true}),source:"remote",',
  },
  {
    file: installTargetChunk,
    role: "installTarget",
    name: "preserve-organization-approval-on-card-action-target",
    before: "partitionBy:i?null:H({plugin:e,provenance:t}),presentsAs:",
    after:
      "partitionBy:i?null:H({plugin:e,provenance:t}),...(e.claudexOrganizationPlugin===true&&{claudexOrganizationPlugin:true}),presentsAs:",
  },
  {
    file: installTargetChunk,
    role: "installTarget",
    name: "carry-organization-approval-to-the-original-action",
    before:
      "return W(t,j(e),e.provenance.marketplace_id??void 0,U(e.provenance))",
    after:
      "return{...W(t,j(e),e.provenance.marketplace_id??void 0,U(e.provenance)),...(e.claudex_organization_plugin===true&&{claudexOrganizationPlugin:true})}",
  },

  // uninstallAndEnabledAction
  {
    file: uninstallAndEnabledActionChunk,
    role: "uninstallAndEnabledAction",
    name: "use-server-enabled-mutation-for-an-organization-plugin",
    before: "if(i)g=d({pluginId:a,backendId:e.backendId??a,",
    after:
      "if(i||e.claudexOrganizationPlugin===true)g=d({pluginId:a,backendId:e.backendId??a,claudexOrganizationPlugin:e.claudexOrganizationPlugin===true,",
  },
  {
    file: uninstallAndEnabledActionChunk,
    role: "uninstallAndEnabledAction",
    name: "bind-organization-uuid-for-plugin-removal",
    before: "function J(e){let $=J9(45),t=te(),r=H(),",
    after: "function J(e){let $=J9(45),t=te(),r=H(),__claudexOrgUuid=r,",
  },
  {
    file: uninstallAndEnabledActionChunk,
    role: "uninstallAndEnabledAction",
    name: "use-account-plugin-removal-for-local-marketplace",
    before:
      "let{pluginId:n,scope:r,rowFolder:i,backendId:a,source:o,namesScope:l}=e;if(T(n)){",
    after:
      'let{pluginId:n,scope:r,rowFolder:i,backendId:a,source:o,namesScope:l}=e;if(e.claudexOrganizationPlugin===true){if(!__claudexOrgUuid||!/^plugin_[a-f0-9]{24}$/.test(a??n))throw Error("Missing organization plugin identity.");const response=await fetch(`/api/organizations/${__claudexOrgUuid}/plugins/${a??n}?source=organization`,{method:"DELETE"});if(!response.ok)throw Error("The organization plugin could not be removed.");const record=await response.json();if(record.claudex_organization_plugin!==true||record.id!==(a??n)||record.installed!==false)throw Error("The organization plugin removal could not be confirmed.");return;}if(o==="local"&&/^plugin_[a-f0-9]{24}$/.test(n)){if(!B?.uninstallPlugin)throw Error("Local plugin removal is unavailable.");await B.uninstallPlugin(n,[],{...c,pluginSource:"local"});return;}if(T(n)){',
  },
  {
    file: uninstallAndEnabledActionChunk,
    role: "uninstallAndEnabledAction",
    name: "skip-optimistic-removal-for-organization-plugins",
    before: "N.set(r,z());let a=F(e);",
    after:
      "N.set(r,z());if(e.claudexOrganizationPlugin===true)return;let a=F(e);",
  },
  {
    file: uninstallAndEnabledActionChunk,
    role: "uninstallAndEnabledAction",
    name: "refresh-organization-plugin-detail-after-verified-removal",
    before: "let{name:f}=h(o.pluginId),g=N.get(c);(g===void 0||g===z())&&",
    after:
      'let{name:f}=h(o.pluginId),g=N.get(c);if(o.claudexOrganizationPlugin===true&&g===z()){t.invalidateQueries({queryKey:["pluginDetail"],predicate:query=>query.queryKey[1]?.backendPluginId===(o.backendId??o.pluginId)});}(g===void 0||g===z())&&',
  },

  // setWebEnabled
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "carry-organization-marker-through-set-enabled",
    before:
      "return a({backendId:n,enabled:i,installSource:o,isPress:s,press:c,ownSetUpShown:l,callerTellsSessions:u,composedMoves:W.get(t),",
    after:
      "return a({backendId:n,enabled:i,claudexOrganizationPlugin:e.claudexOrganizationPlugin===true,installSource:o,isPress:s,press:c,ownSetUpShown:l,callerTellsSessions:u,composedMoves:W.get(t),",
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "bind-organization-marker-in-web-enable",
    before:
      "let{backendId:u,enabled:d,installSource:f,isPress:h,press:g,ownSetUpShown:_,callerTellsSessions:v,composedMoves:y,rereadsNoAnswer:b}=t;",
    after:
      "let{backendId:u,enabled:d,claudexOrganizationPlugin:__claudexOrgPlugin,installSource:f,isPress:h,press:g,ownSetUpShown:_,callerTellsSessions:v,composedMoves:y,rereadsNoAnswer:b}=t;",
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "send-organization-enable-to-the-approved-runtime",
    before: 'let x=K(r,u);y!==void 0&&l(x,"PUT",y);',
    after:
      'let x=K(r,u)+(__claudexOrgPlugin===true?"?source=organization":"");y!==void 0&&l(x,"PUT",y);',
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "verify-returned-managed-state-before-reporting-success",
    before: 'T=await a(x,{method:"PUT",body:Pe(d,f,g,_)})',
    after:
      'T=await a(x,{method:"PUT",body:Pe(d,f,g,_)});if(__claudexOrgPlugin===true&&(T?.claudex_organization_plugin!==true||T.id!==u||T.installed!==true||T.enabled!==d))throw Error("The organization plugin state could not be confirmed.");',
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "require-current-managed-update-response",
    before: "let t=e,n=d&&Be(t)&&C()&&b?.()?await w():void 0;",
    after:
      "let t=e,n=__claudexOrgPlugin!==true&&d&&Be(t)&&C()&&b?.()?await w():void 0;",
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "avoid-legacy-plugin-sync-after-managed-disable",
    before: "!d&&M()&&s?.syncSkills?.(),d&&o()===S",
    after: "!d&&__claudexOrgPlugin!==true&&M()&&s?.syncSkills?.(),d&&o()===S",
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "retain-consent-without-optimistic-managed-installation",
    before:
      "W.set(i,a),e.enabled&&ze.set(i,await c(be(e),{actsOnServedRecord:!0,addSource:e.installSource,marketplaceName:e.marketplaceName,isAddInChat:e.isAddInChat,toldThatIt:e.toldThatIt,tellsRefusal:e.tellsRefusal}));let s=E(n),",
    after:
      "W.set(i,a),e.enabled&&ze.set(i,await c(be(e),{actsOnServedRecord:!0,addSource:e.installSource,marketplaceName:e.marketplaceName,isAddInChat:e.isAddInChat,toldThatIt:e.toldThatIt,tellsRefusal:e.tellsRefusal}));if(e.claudexOrganizationPlugin===true)return{movesAtMutate:a};let s=E(n),",
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "avoid-optimistic-rollback-for-managed-installation",
    before:
      'if(Q(i,"failure",t),a===void 0||a.movesAtMutate!==o()){e?.onError?.(t,i);return}',
    after:
      'if(Q(i,"failure",t),i.claudexOrganizationPlugin===true||a===void 0||a.movesAtMutate!==o()){e?.onError?.(t,i);return}',
  },
  {
    file: setWebEnabledChunk,
    role: "setWebEnabled",
    name: "reread-managed-installation-without-vendor-materialization",
    before: "let d=ze.get(u);if(l?.movesAtMutate!==o()){",
    after:
      'let d=ze.get(u);if(c.claudexOrganizationPlugin===true){if(l?.movesAtMutate===o()){r.setQueriesData({queryKey:["pluginDetail"],predicate:query=>query.queryKey[1]?.backendPluginId===c.backendId},record=>record&&{...record,enabled:a.enabled});b(r,n);D(r,n);}e?.onSuccess?.(c,a,d);return;}if(l?.movesAtMutate!==o()){',
  },

  // installPlugin
  {
    file: installPluginChunk,
    role: "installPlugin",
    name: "use-confirmed-host-marketplace-install",
    before:
      "await F({backendId:S,enabled:!0,installSource:t.installSource,isPress:t.isPress,press:t.press,composedMoves:b})",
    after:
      "const applied=await F({backendId:S,enabled:!0,installSource:t.installSource,isPress:t.isPress,press:t.press,composedMoves:b});if(applied?.claudex_local_marketplace===true&&applied.enabled===true&&applied.id===S){return{success:!0,pluginId:r};}",
  },

  // toggleLocal
  {
    file: toggleLocalChunk,
    role: "toggleLocal",
    name: "capture-query-client-for-local-toggle",
    before: "function Re(e){let $=J9(30),n=N(),",
    after: "function Re(e){let $=J9(30),n=N(),__claudexQueryClient=n,",
  },
  {
    file: toggleLocalChunk,
    role: "toggleLocal",
    name: "refresh-local-marketplace-detail-after-toggle",
    before:
      'if(!S.success)throw Error(S.error??"Failed to toggle plugin");return S',
    after:
      'if(!S.success)throw Error(S.error??"Failed to toggle plugin");if(e.inHand?.claudexLocalMarketplace===true){__claudexQueryClient.setQueriesData({queryKey:["pluginDetail"],predicate:query=>query.queryKey[1]?.backendPluginId===n},record=>record&&{...record,enabled:S.enabled??i});await __claudexQueryClient.invalidateQueries({queryKey:["pluginDetail"],predicate:query=>query.queryKey[1]?.backendPluginId===n});__claudexQueryClient.invalidateQueries({queryKey:["localPlugins"]});__claudexQueryClient.invalidateQueries({queryKey:["marketplacePlugins"]});}return S',
  },

  // addMarketplace
  {
    file: addMarketplaceChunk,
    role: "addMarketplace",
    name: "read-desktop-repository-binding-during-render",
    before: "function gn(e){let $=J9(22),",
    after:
      "function gn(e){const localMarketplace=__claudexInstalledSummaryHost(ge())&&!!y?.addMarketplace;let $=J9(22),",
  },
  {
    file: addMarketplaceChunk,
    role: "addMarketplace",
    name: "use-desktop-repository-marketplace",
    before: "if(s||!y?.addMarketplace){let e=await l(t);",
    after:
      'if(o!=="account"&&localMarketplace){return{...(await y.addMarketplace(t,[],a)),savedTo:"this_computer"};}if(s||!y?.addMarketplace){let e=await l(t);',
  },
  {
    file: addMarketplaceChunk,
    role: "addMarketplace",
    name: "read-registered-repositories-again-after-native-add",
    before: '_t.has(e)||n.setQueryData(u("marketplaces",i,a),t=>Yt(t,e)),',
    after:
      'if(e.savedTo==="this_computer")await n.invalidateQueries({queryKey:["marketplaces","claudex-registered-repositories"]});_t.has(e)||n.setQueryData(u("marketplaces",i,a),t=>Yt(t,e)),',
  },
  {
    file: addMarketplaceChunk,
    role: "addMarketplace",
    name: "render-registered-repositories-in-manage-dialog",
    before:
      "function Vn(e){let $=J9(15),{isOpen:n,onClose:r}=e,i=je(),a=Fe(),{marketplaces:o}=Tt(n),c=Ct(n);if(a)return G1($,0,s(Un,{isOpen:n,onClose:r,marketplaces:c.marketplaces,plugins:c.plugins,adminManagedNames:c.adminManagedNames}));",
    after:
      "function Vn(e){let $=J9(15),{isOpen:n,onClose:r}=e,i=je(),a=Fe(),{marketplaces:o}=Tt(n),c=Ct(n);if(e.claudexRegisteredRepositories)return s(Un,{isOpen:n,onClose:r,marketplaces:e.claudexRegisteredRepositories,plugins:e.claudexRegisteredRepositories.flatMap(row=>row.installedPlugins),adminManagedNames:new Set()});if(a)return G1($,0,s(Un,{isOpen:n,onClose:r,marketplaces:c.marketplaces,plugins:c.plugins,adminManagedNames:c.adminManagedNames}));",
  },

  // removeMarketplace
  {
    file: removeMarketplaceChunk,
    role: "removeMarketplace",
    name: "read-registered-repositories-again-after-removal",
    before:
      'h=N5($,18,a,e,n,t,o,async(r,i)=>{await t.invalidateQueries({queryKey:f("localPlugins")}),',
    after:
      'h=N5($,18,a,e,n,t,o,async(r,i)=>{if(!i.backendId)await t.invalidateQueries({queryKey:["marketplaces","claudex-registered-repositories"]});await t.invalidateQueries({queryKey:f("localPlugins")}),',
  },

  // discoveryCards
  {
    file: discoveryCardsChunk,
    role: "discoveryCards",
    name: "organization-catalog-list-disables-plugin-actions",
    before: "onAdd:o.onAddPlugin,addPending:s,tryInChat:o.tryInChat,",
    after:
      "onAdd:n.item.claudex_organization_catalog_only?void 0:o.onAddPlugin,addPending:s,tryInChat:n.item.claudex_organization_catalog_only||n.item.claudex_organization_plugin?void 0:o.tryInChat,",
  },
  {
    file: discoveryCardsChunk,
    role: "discoveryCards",
    name: "reserve-managed-try-in-chat-for-confirmed-session-activation",
    before: '!(n&&!g)&&(t.placement==="plugin"||t.placement==="wrap")&&',
    after:
      '!t.item.claudex_organization_plugin&&!(n&&!g)&&(t.placement==="plugin"||t.placement==="wrap")&&',
  },
  {
    file: discoveryCardsChunk,
    role: "discoveryCards",
    name: "do-not-offer-try-in-chat-in-the-managed-install-action",
    before: 'tryInChat:t.placement==="plugin"&&r!=="cta"?i.tryInChat:void 0',
    after:
      'tryInChat:!t.item.claudex_organization_plugin&&t.placement==="plugin"&&r!=="cta"?i.tryInChat:void 0',
  },
  {
    file: discoveryCardsChunk,
    role: "discoveryCards",
    name: "organization-catalog-grid-disables-plugin-actions",
    before: "f=J1($,0,t)?K1($,0,t,Ms(t)):$[1],",
    after:
      "f=J1($,0,t)?K1($,0,t,t.item.claudex_organization_catalog_only?null:Ms(t)):$[1],",
  },
  {
    file: discoveryCardsChunk,
    role: "discoveryCards",
    name: "organization-catalog-card-does-not-advertise-add",
    before: 'case"plugin":case"wrap":return t.onAddPlugin!==void 0;',
    after:
      'case"plugin":case"wrap":return!e.item.claudex_organization_catalog_only&&t.onAddPlugin!==void 0;',
  },

  // customize
  {
    file: customizeChunk,
    role: "customize",
    name: "show-marketplace-management-for-registered-repositories",
    before: "F=J3($,2,P,p,N)?K3($,2,P,p,N,p&&(N.length>0||P.some(Nm))):$[5],",
    after:
      "hostRepositories=useClaudexRegisteredRepositories(p),F=p&&(N.length>0||P.some(Nm)||(hostRepositories.rows?.length??0)>0),",
  },
  {
    file: customizeChunk,
    role: "customize",
    name: "refresh-registered-repositories-on-dialog-open",
    before: "Ge=N0($,51,()=>te(!0)),",
    after:
      'Ge=()=>{if(hostRepositories.rows?.length){void hostRepositories.refetch();te("registered");}else te(!0);},',
  },
  {
    file: customizeChunk,
    role: "customize",
    name: "render-original-local-marketplace-dialog",
    before: "tt=N1($,92,M,0)||($[93]=M&&d(ap,{isOpen:!0,onClose:Ke})),",
    after:
      'tt=M==="registered"?hostRepositories.active&&hostRepositories.rows&&d(ap,{isOpen:!0,onClose:Ke,claudexRegisteredRepositories:hostRepositories.rows}):M&&d(ap,{isOpen:!0,onClose:Ke}),',
  },

  // search
  {
    file: searchChunk,
    role: "search",
    name: "carry-confirmed-marketplace-search-results",
    before:
      "K=N3($,24,de,W,fe,0)||($[27]={cardDeps:W,pending:de,cards:fe});",
    after:
      'K=N3($,24,de,W,fe,0)||($[27]={cardDeps:W,pending:de,cards:fe});const __claudexBrowse=t==="plugins"&&f&&!i.narrowed&&globalThis["claude.web"]?.CustomPlugins?.addMarketplace?se:void 0,__claudexBrowseItems=__claudexBrowse&&!r.unsettled&&!se.isFetching&&!se.isError?se.items.filter(item=>item.claudex_local_marketplace===true):void 0;',
  },
  {
    file: searchChunk,
    role: "search",
    name: "pass-confirmed-marketplace-search-results",
    before: "return G2($,91,n(Vn,c(I,G,Ce)))}",
    after:
      "return G2($,91,n(Vn,c(I,G,__claudexBrowse?o(Yn,{...Ce.props,browseItems:__claudexBrowseItems,browseQuery:__claudexBrowse}):Ce)))}",
  },
  {
    file: searchChunk,
    role: "search",
    name: "render-confirmed-marketplace-search-results",
    before: "nt=d.errored||v.isError,",
    after:
      "__claudexDirectoryIds=new Set([...d.inPage.plugins,...d.addable.plugins,...d.yours.plugins].map(item=>item.id)),__claudexMarketplaceCards=I&&i.browseItems?.length?__claudexBrowseCards(i.browseItems.filter(item=>!__claudexDirectoryIds.has(item.plugin?.backend_id)),I.cardDeps.overlay,true,I.pending.tryingKey):[],nt=d.errored||v.isError||i.browseQuery?.isError===true,",
  },
  {
    file: searchChunk,
    role: "search",
    name: "include-marketplace-rows-in-search-empty-state",
    before: "!d.inPage.hasMore,lt=N2($,113,d,v,",
    after:
      "!d.inPage.hasMore&&__claudexMarketplaceCards.length===0&&!i.browseQuery?.isFetching,lt=N2($,113,d,v,",
  },
  {
    file: searchChunk,
    role: "search",
    name: "retry-marketplace-search-with-the-directory",
    before: "lt=N2($,113,d,v,()=>{d.retry(),v.refetch()}),",
    after:
      "lt=i.browseQuery?()=>{d.retry();v.refetch();i.browseQuery.refetch();}:N2($,113,d,v,()=>{d.retry(),v.refetch()}),",
  },
  {
    file: searchChunk,
    role: "search",
    name: "include-marketplace-rows-in-announced-search-count",
    before: "zt=Ee(It??0,q,De,Rt),",
    after:
      "zt=Ee((It??0)+__claudexMarketplaceCards.length,q,De,__claudexMarketplaceCards.length&&(It===0||It!==void 0&&!i.browseQuery?.hasMore)?void 0:Rt),",
  },
  {
    file: searchChunk,
    role: "search",
    name: "announce-newly-resolved-marketplace-search-count",
    before:
      "Bt&&(Ut===!1||!Gt&&Vt?.none!==(It===0))&&Ht({query:q,tokenWords:oe,message:zt.message,none:It===0});",
    after:
      "Bt&&(Ut===!1||Vt?.message!==zt.message||!Gt&&Vt?.none!==((It??0)+__claudexMarketplaceCards.length===0))&&Ht({query:q,tokenWords:oe,message:zt.message,none:(It??0)+__claudexMarketplaceCards.length===0});",
  },
  {
    file: searchChunk,
    role: "search",
    name: "append-original-marketplace-cards-to-search",
    before: "return G2($,243,e(un,{query:pe,children:c(fn,Nn)}))}",
    after:
      'return e(un,{query:pe,children:[fn,Nn,__claudexMarketplaceCards.length>0&&o("section",{"data-testid":"customize-marketplace-search-results",children:o(__claudexBrowseCardList,{cards:__claudexMarketplaceCards,block:Te,deps:I.cardDeps,pending:I.pending,listCount:"installs"})})]})}',
  },

  // libraryDetail
  {
    file: libraryDetailChunk,
    role: "libraryDetail",
    name: "project-local-marketplace-capability-into-library-detail",
    before: "q=J1($,42,it)?K1($,42,it,it?Ie(it):null):$[43],",
    after:
      "q=J1($,42,it)?K1($,42,it,it?it.claudex_local_marketplace===true||it.claudex_organization_plugin===true?__claudexPluginDetail(Ie(it),it):Ie(it):null):$[43],",
  },
  {
    file: libraryDetailChunk,
    role: "libraryDetail",
    name: "use-confirmed-local-marketplace-record-for-detail-controls",
    before: "l(gp,{plugin:A,shell:oi,",
    after:
      "l(gp,{plugin:E?.claudexLocalMarketplace===true||E?.claudexOrganizationPlugin===true?E:A,shell:oi,",
  },
  {
    file: libraryDetailChunk,
    role: "libraryDetail",
    name: "organization-catalog-details-disable-install",
    before: "Or=!!p?.canInstall,",
    after: "Or=!!p?.canInstall&&!x.claudex_organization_catalog_only,",
  },

  // actions
  {
    file: actionsChunk,
    role: "actions",
    name: "read-local-marketplace-enablement-from-runtime-record",
    before: "{isWebInstallEnabled:d,webEnabledIds:f}=e,",
    after:
      "{isWebInstallEnabled:__claudexWebInstall,webEnabledIds:f}=e,d=__claudexWebInstall&&t.claudexLocalMarketplace!==true&&t.claudexOrganizationPlugin!==true,",
  },
  {
    file: actionsChunk,
    role: "actions",
    name: "toggle-verified-local-marketplace-plugin",
    before: "if(!n.offHere&&(D||P&&N)){",
    after:
      "if(n.claudexOrganizationPlugin===true){if(!_)d({...ce,enabled:!N,claudexOrganizationPlugin:true});return;}if(n.claudexLocalMarketplace===true){if(!v)g({pluginId:n.id,enabled:!n.enabled,isLocal:true,inHand:n});return;}if(!n.offHere&&(D||P&&N)){",
  },
  {
    file: actionsChunk,
    role: "actions",
    name: "remove-verified-local-marketplace-plugin",
    before: "if(n.isFromManualMarketplace&&n.marketplaceName&&!S){",
    after:
      'if(n.claudexOrganizationPlugin===true){f({pluginId:n.id,backendId:n.backendId,claudexOrganizationPlugin:true});return;}if(n.claudexLocalMarketplace===true){f({pluginId:n.id,source:"local"});return;}if(n.isFromManualMarketplace&&n.marketplaceName&&!S){',
  },

  // pluginDetail
  {
    file: pluginDetailChunk,
    role: "pluginDetail",
    name: "host-summary-detail-retain-vendor-hooks",
    before: "function l(l,{resolveSharedLink:Oe=!1,",
    after: "function __claudexVendorPluginDetail(l,{resolveSharedLink:Oe=!1,",
  },

  // list
  {
    file: listChunk,
    role: "list",
    name: "host-account-context",
    before: "function z(n){let $=J9(90),",
    after:
      "function z(n){const __hostSummary=__claudexInstalledSummaryHost(__claudexPluginAccount());let $=J9(90),",
  },
  {
    file: listChunk,
    role: "list",
    name: "no-inapplicable-native-sync",
    before: "l=i===void 0||i,",
    after: "l=(i===void 0||i)&&!__hostSummary,",
  },
  {
    file: listChunk,
    role: "list",
    name: "account-library-read-enabled",
    before: 'ae=v.web&&f!=="loading",',
    after: 'ae=__hostSummary||(v.web&&f!=="loading"),',
  },
  {
    file: listChunk,
    role: "list",
    name: "host-library-independent-native-routing",
    before: 'x=!_&&f==="loading",',
    after: 'x=!__hostSummary&&!_&&f==="loading",',
  },
  {
    file: listChunk,
    role: "list",
    name: "no-inapplicable-remote-inventory",
    before: "C=se(_);",
    after: "C=se(_)&&!__hostSummary;",
  },
  {
    file: listChunk,
    role: "list",
    name: "no-inapplicable-local-inventory",
    before: "E=b&&d,",
    after: "E=b&&d&&!__hostSummary,",
  },
  {
    file: listChunk,
    role: "list",
    name: "no-inapplicable-local-loading",
    before: "Se=b&&g&&(D.isLoading||!d&&k===void 0),",
    after: "Se=!__hostSummary&&b&&g&&(D.isLoading||!d&&k===void 0),",
  },
  {
    file: listChunk,
    role: "list",
    name: "enable-host-server-plugin-query",
    before: "Ce=N2($,7,o,!1,0)||($[9]={enabled:!1,clientFeature:o}),",
    after:
      "Ce=N2($,7,o,__hostSummary&&d,0)||($[9]={enabled:__hostSummary&&d,clientFeature:o}),",
  },
  {
    file: listChunk,
    role: "list",
    name: "keep-native-inventory-unknown",
    before: "bb0:{if(!b){V=N0($,17,0)",
    after: "bb0:{if(!b||__hostSummary){V=N0($,17,0)",
  },
  {
    file: listChunk,
    role: "list",
    name: "no-native-marketplace-probe",
    before: "{data:Ie}=y(b&&d),",
    after: "{data:Ie}=y(b&&d&&!__hostSummary),",
  },
  {
    file: listChunk,
    role: "list",
    name: "real-server-summary-membership",
    before: "let K=Ve,",
    after:
      "const __hostRows=__claudexPluginMemo(()=>__hostSummary?ge(j,[],S,_,z,R,U,G,Re,!0,W,p,m,!0):null,[__hostSummary,j,S,_,z,R,U,G,Re,W,p,m]);let K=__hostRows??Ve,",
  },
  {
    file: listChunk,
    role: "list",
    name: "ignore-only-inapplicable-native-query-state",
    before: "X=b&&g&&D.isError&&k===void 0,",
    after: "X=!__hostSummary&&b&&g&&D.isError&&k===void 0,",
  },
  {
    file: listChunk,
    role: "list",
    name: "summary-data-readiness",
    before: 'nt=S!=="desktop"||!Z.ipc&&!He&&(!G||j!==void 0||N),',
    after:
      'nt=__hostSummary?j!==void 0:S!=="desktop"||!Z.ipc&&!He&&(!G||j!==void 0||N),',
  },
];

const sha = (s) => createHash("sha256").update(s).digest("hex");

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
      `Semantic installed-plugin chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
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

function resolveSharedImports(index) {
  const acctHit = findUniqueChunk(index, {
    role: "useAccount",
    prefix: "shared-",
    includes: ["Must call inside CurrentAccountProvider"],
  });
  const acctMatch =
    /([A-Za-z0-9_$]+)=\(\)=>\{let [A-Za-z0-9_$]+=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);if\(![A-Za-z0-9_$]+\)throw [^;]+Must call inside CurrentAccountProvider/.exec(
      acctHit.source,
    );
  if (!acctMatch) {
    throw Error(
      `Could not resolve useAccount declaration in ${acctHit.file}`,
    );
  }
  const acctExported = parseNamedExports(acctHit.source).get(acctMatch[1]);
  if (!acctExported) {
    throw Error(
      `Could not resolve exported useAccount symbol "${acctMatch[1]}" in ${acctHit.file}`,
    );
  }

  const memoHit = findUniqueChunk(index, {
    role: "vendorFrame",
    prefix: "vendor-frame-",
    includes: ["createContext", "useSyncExternalStore"],
  });
  const memoMatch = /([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\.useMemo,/.exec(
    memoHit.source,
  );
  if (!memoMatch) {
    throw Error(`Could not resolve useMemo declaration in ${memoHit.file}`);
  }
  const memoExported = parseNamedExports(memoHit.source).get(memoMatch[1]);
  if (!memoExported) {
    throw Error(
      `Could not resolve exported useMemo symbol "${memoMatch[1]}" in ${memoHit.file}`,
    );
  }

  const cardsHit = findUniqueChunk(
    index,
    chunkSpecs.find((s) => s.role === "discoveryCards"),
  );
  const cardsExports = parseNamedExports(cardsHit.source);
  const cardsFnMatch =
    /function ([A-Za-z0-9_$]+)\(e,t,n=!0,r=null\)\{let i=\[\];for\(let a of e\)/.exec(
      cardsHit.source,
    );
  const listCompMatch =
    /([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\(function\(e\)\{let \$=J9\(\d+\),\{cards:t,block:n,deps:r,pending:i,listCount:a\}=e/.exec(
      cardsHit.source,
    );
  if (!cardsFnMatch || !listCompMatch) {
    throw Error(
      `Could not resolve browse card helpers in ${cardsHit.file}`,
    );
  }
  const cardsExport = cardsExports.get(cardsFnMatch[1]);
  const listExport = cardsExports.get(listCompMatch[1]);
  if (!cardsExport || !listExport) {
    throw Error(
      `Could not resolve exported browse card helpers in ${cardsHit.file}`,
    );
  }

  return {
    account: { file: acctHit.file, exported: acctExported },
    memo: { file: memoHit.file, exported: memoExported },
    discoveryCards: { file: cardsHit.file, cardsExport, listExport },
  };
}

function detectRole(file, source) {
  for (const spec of chunkSpecs) {
    if (matchesSpec(file, source, spec)) return spec.role;
  }
  for (const spec of chunkSpecs) {
    if (file === spec.defaultFile) return spec.role;
  }
  return null;
}

function deriveRoleModule(role, source, shared) {
  let result = source;
  for (const rule of hostInstalledPluginsRules.filter((r) => r.role === role)) {
    const at = result.indexOf(rule.before);
    if (at < 0 || result.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error(
        "Pinned installed-plugin summary anchor mismatch: " + rule.name,
      );
    }
    result =
      result.slice(0, at) + rule.after + result.slice(at + rule.before.length);
  }

  const acct = shared?.account ?? defaultSharedImports.account;
  const memo = shared?.memo ?? defaultSharedImports.memo;
  const cards = shared?.discoveryCards ?? defaultSharedImports.discoveryCards;

  if (role === "list") {
    return (
      `import {${acct.exported} as __claudexPluginAccount} from "./${acct.file}";\n` +
      `import {${memo.exported} as __claudexPluginMemo} from "./${memo.file}";\n` +
      installedSummaryHostSource +
      result
    );
  }
  if (role === "pluginDetail") {
    return (
      `import {${acct.exported} as __claudexDetailAccount} from "./${acct.file}";\n` +
      installedSummaryHostSource +
      installedSummaryDetailSource +
      result
    );
  }
  if (role === "addMarketplace") {
    return installedSummaryHostSource + result;
  }
  if (role === "libraryDetail") {
    return managedDetailProjection + result;
  }
  if (role === "customize") {
    return installedSummaryHostSource + registeredRepositoryQuery + result;
  }
  if (role === "search") {
    return (
      `import {${cards.cardsExport} as __claudexBrowseCards, ${cards.listExport} as __claudexBrowseCardList} from "./${cards.file}";\n` +
      result
    );
  }
  return result;
}

export function deriveOfficialUiHostInstalledPluginsModule(file, source, ctx) {
  const role = detectRole(file, source);
  if (!role) return source;
  return deriveRoleModule(role, source, ctx?.shared);
}

export function applyOfficialUiHostInstalledPlugins(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const writableDir =
    typeof index.dir === "string" && index.dir.length > 0
      ? assertWritableDir(index.dir)
      : null;

  const shared = resolveSharedImports(index);

  const records = chunkSpecs.map((spec) => {
    const { file, source } = findUniqueChunk(index, spec);
    if (writableDir) {
      const location = path.join(writableDir, file);
      if (fs.existsSync(location) && fs.lstatSync(location).isSymbolicLink()) {
        throw Error("Installed-plugin output symlink rejected");
      }
    }
    const output = deriveRoleModule(spec.role, source, shared);
    return { role: spec.role, file, input: source, output };
  });

  for (const row of records) {
    index.set(row.file, row.output);
    if (writableDir) {
      fs.writeFileSync(path.join(writableDir, row.file), row.output);
    }
  }

  return {
    revision: hostInstalledPluginsRevision,
    modules: records.map((r) => ({
      file: r.file,
      originalSha256:
        hostInstalledPluginsOriginalHashes[r.file] ?? sha(r.input),
      inputSha256: sha(r.input),
      outputSha256: sha(r.output),
      rules: hostInstalledPluginsRules
        .filter((x) => x.role === r.role)
        .map((x) => x.name),
    })),
  };
}

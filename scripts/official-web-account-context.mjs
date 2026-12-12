import fs from "node:fs";
import path from "node:path";

const officialImageHook = (useState, useEffect) => `function __claudexUseChatImage(source){const path=window.__claudexOfficialChatImagePath?.(source);const[asset,setAsset]=${useState}(void 0);${useEffect}(()=>{if(!path)return;const request=new AbortController;let objectUrl;void window.fetch(path,{signal:request.signal}).then(async response=>{if(!response.ok||!/^image\\/(png|jpeg|gif|webp)(?:;|$)/i.test(response.headers.get("content-type")??""))return;const blob=await response.blob();if(request.signal.aborted||!blob.size)return;objectUrl=URL.createObjectURL(blob);setAsset({path,url:objectUrl})}).catch(()=>{});return()=>{request.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}},[path]);return path?(asset?.path===path?asset.url:void 0):source}`;

/** Logical names for the pinned 18.35363.2/ion-dist Web account-context chunks. */
export const officialWebAccountTargets = {
  common: "assets/v1/shared-160-FX4Old8v.js",
  hint: "assets/v1/shared-0-Bs78JH-j.js",
  rawCookies: "assets/v1/shared-1-qLGsD3NA.js",
  eager: "assets/v1/shared-3-BSvr9NdN.js",
  dictationWs: "assets/v1/ccc68ce7f-ICTl4jxG.js",
  coworkActions: "assets/v1/shared-22-C1otpUHd.js",
  pushNotifications: "assets/v1/c0db37792-CpBZvxr3.js",
  remoteDevices: "assets/v1/c79197f2b-DTEGCbRC.js",
  accountSignOut: "assets/v1/c71860c77-C5Pe98U3.js",
  menuSignOut: "assets/v1/shared-46-COUEDbjK.js",
  chatImages: "assets/v1/shared-26-X6pccS4w.js",
  chatUpload: "assets/v1/shared-18-Bt3NXvw5.js",
  skillMutations: "assets/v1/shared-12-kkHdSDrE.js",
  skillLibrary: "assets/v1/cdf025102-Cy03WZR7.js",
  skillActions: "assets/v1/cfaabd194-BFuST-hN.js",
  skillList: "assets/v1/ce446a475-DcqOIMrY.js",
  codePreviewUrl: "assets/v1/ca66f3eeb-rkeeJbCY.js",
  codePreviewPane: "assets/v1/c73f45bc3-CZmezWKW.js",
  imageTiles: "assets/v1/cf57c419d--QXTdz6i.js",
  codeInputReceipt: "assets/v1/c1c1ec7b9-DXukr_oT.js",
  codeQueueStore: "assets/v1/c06cf64bb-DitpWflo.js",
  codeQueueBar: "assets/v1/cd96f2f13-5LkiueD2.js",
  codeStopHook: "assets/v1/c6b8adeaf-BJMzU8Oz.js",
  codeComposer: "assets/v1/c57bb7d88-JVf04Br4.js",
  codeTerminal: "assets/v1/c03935b01-CS-blGFX.js",
  codeElicitationSchema: "assets/v1/ce6aaa9ba-BfGcyqxP.js",
  codeControls: "assets/v1/c5da7eb42-DzKBD6rO.js",
  codeWorkspacePanel: "assets/v1/ca18582d8-COtmgg34.js",
  codeFilePanel: "assets/v1/cd2efac6e-B3X0YF09.js",
  codeSearch: "assets/v1/c9bd7af9c-CY9ltYYz.js",
  codeFilePaneMode: "assets/v1/ce12b3e72-DiM-vTXc.js",
  coworkHistory: "assets/v1/c4f16e4f0-CDG6nSSY.js",
  generatedFileBatch: "assets/v1/c09a4f97e-CoM5QrLi.js",
  compactInstructions: "assets/v1/c71dee58b-YJuZfrlt.js",
  codeChrome: "assets/v1/index-D4cbgaZ8.js",
  sseTransport: "assets/v1/c30db9bec-CC83_J3F.js",
  sseParser: "assets/v1/cae49eebd-vASPe4y5.js",
  coworkProjectPatch: "assets/v1/c69c27f34-yFNuYvQT.js",
  coworkProjectHook: "assets/v1/shared-25-BAC41CMj.js",
  coworkPermissionsA: "assets/v1/c10762262-CdpiaxLq.js",
  coworkPermissionsB: "assets/v1/c11ebc6ef-C5px9UIx.js",
  coworkPermissionsC: "assets/v1/c3669dfbf-BVTcNsnw.js",
  coworkPermissionCards: "assets/v1/ca44d5dae-DMXGWBW1.js",
  coworkTaskMenu: "assets/v1/cc18d27d7-u71ewQfX.js",
  layout: "assets/v1/shared-47-C_RIhYCN.js",
  desktopFrameLayout: "assets/v1/shared-52-Bvj06GqV.js",
  sidebarRecents: "assets/v1/shared-38--NyDmH_f.js",
  chorusChatEngine: "assets/v1/shared-27-CqODibFK.js",
  chatActionsMenu: "assets/v1/c178ebb6c-ChUoAC9C.js",
  moveDialog: "assets/v1/c9d22852b-DWt9tP4A.js",
};

const accountHookImport = [
  '}from"./shared-0-Bs78JH-j.js";',
  ',Eh as __claudexUseAccount}from"./shared-0-Bs78JH-j.js";',
];

const coworkPermissionRules = (reqVar, seqVar, itemVar) => [
  [
    `if(${itemVar}.kind==="permission_request"||${itemVar}.kind==="connect_request"&&t){`,
    `if(${itemVar}.kind==="permission_request"||${itemVar}.kind==="connect_request"&&(t||${itemVar}.request.claudexCoworkApproval===!0)){`,
  ],
  [
    `if(${seqVar}<=s){${reqVar}.add(e.requestId),`,
    `if(e.claudexCoworkApproval!==!0&&${seqVar}<=s){${reqVar}.add(e.requestId),`,
  ],
];

export const officialWebAccountRules = {
  // 1. Persisted bootstrap session marker & lastActiveOrg cookie scoping
  [officialWebAccountTargets.common]: [
    [
      "function _x(e,t=xx(e)){",
      'function _x(e,t=xx(e)){const marker=typeof window<"u"?window.__claudexOfficialAccountContext?.sessionMarker:void 0;if(typeof marker=="string"&&marker)return{value:marker,source:"lc"};',
    ],
    [
      "function Br(e,t){",
      'function __claudexWebChatOrganization(key){return key==="lastActiveOrg"&&typeof window<"u"?window.__claudexOfficialAccountContext?.orgUuid:void 0}function Br(e,t){const organization=__claudexWebChatOrganization(t);if(organization!==void 0)return organization;',
    ],
    [
      "function Ur(e,t,n=!0){",
      "function Ur(e,t,n=!0){const organization=__claudexWebChatOrganization(t);if(organization!==void 0)return organization;",
    ],
    [
      "set:(e,t,n={})=>{",
      "set:(e,t,n={})=>{if(__claudexWebChatOrganization(e)!==void 0)return;",
    ],
    [
      "delete:(e,t)=>{ri.delete(e),Fr(e,t);",
      "delete:(e,t)=>{if(__claudexWebChatOrganization(e)!==void 0)return;ri.delete(e),Fr(e,t);",
    ],
  ],

  // 2. Account / org localStorage hint isolation
  [officialWebAccountTargets.hint]: [
    [
      'function rO(){let e=xl("lastActiveOrg"),',
      'function rO(){if(typeof window<"u"&&window.__claudexOfficialAccountContext)return window.__claudexOfficialAccountContext;let e=xl("lastActiveOrg"),',
    ],
    [
      "function dO(e){e.accountUuid&&z.setItem(nO,e.accountUuid),",
      'function dO(e){e.accountUuid&&!(typeof window<"u"&&window.__claudexOfficialAccountContext)&&z.setItem(nO,e.accountUuid),',
    ],
  ],

  // 3. Raw cookie reader (sessionKeyLC / lastActiveOrg)
  [officialWebAccountTargets.rawCookies]: [
    [
      "function Im(e,t=document.cookie){return t.split",
      'function Im(e,t=document.cookie){const marker=e==="sessionKeyLC"&&typeof window<"u"?window.__claudexOfficialAccountContext?.sessionMarker:void 0;if(marker!==void 0)return[e+"="+marker];const organization=e==="lastActiveOrg"&&typeof window<"u"?window.__claudexOfficialAccountContext?.orgUuid:void 0;if(organization!==void 0)return[e+"="+organization];return t.split',
    ],
  ],

  // 4. Web Code navigation capability gate & internal_session normalizer
  [officialWebAccountTargets.eager]: [
    [
      'var bm=G({feature:"claude_code",useClientSideGate:W}),',
      `export function __claudexWebCodeNavigation({account,activeOrganization}){const host=typeof window<"u"?window.__claudexOfficialAccountContext:void 0;const capability=account?.claudex_web_code;return!!(host&&capability?.version===1&&capability.available===!0&&account.uuid===host.accountUuid&&capability.account_uuid===host.accountUuid&&activeOrganization?.uuid===host.orgUuid&&capability.organization_uuid===host.orgUuid)}var bm=G({feature:"claude_code",useClientSideGate:W}),`,
    ],
    [
      'Sm=()=>{let e=xm();return I("bad_moon_rising")&&e},',
      'Sm=()=>{const original=xm(),flag=I("bad_moon_rising"),auth=In();return(flag&&original)||__claudexWebCodeNavigation(auth)},',
    ],
    [
      'claude_code_web:G({feature:"claude_code_web",useClientSideGate:()=>{let e=I("bad_moon_rising");return Mt()&&e}}),',
      'claude_code_web:G({feature:"claude_code_web",useClientSideGate:()=>{const flag=I("bad_moon_rising"),surface=Mt(),auth=In();return(surface&&flag)||__claudexWebCodeNavigation(auth)}}),',
    ],
    [
      'return{...YZ(t??{}),type:"internal_session"}}function QZ(e){',
      'const session=YZ(t??{}),{mcp_config:mcpConfig,cwd}=t?.session_context??{};if(typeof window<"u"&&window.__claudexOfficialAccountContext&&/^session_[a-f0-9]{32}$/.test(session.id)){if(mcpConfig!==void 0)session.session_context.mcp_config=mcpConfig;if(typeof cwd=="string")session.session_context.cwd=cwd;if(t?.project)session.project=t.project}return{...session,type:"internal_session"}}function QZ(e){',
    ],
  ],

  // 5. Dictation WebSocket bridge
  [officialWebAccountTargets.dictationWs]: [
    [
      "v=n?new WebSocket(e,[bo,`${xo}${n.ticket}`]):new WebSocket(e)",
      "v=n?new WebSocket(e,[bo,`${xo}${n.ticket}`]):window.__claudexOfficialDictation?window.__claudexOfficialDictation.open(e):new WebSocket(e)",
    ],
    [
      "this.maxDurationMs=Lo,",
      "this.maxDurationMs=window.__claudexOfficialDictation?.recordingMillis()??Lo,",
    ],
    [
      "f=u+Do+l,",
      "f=u+(window.__claudexOfficialDictation?.drainMillis??Do)+l,",
    ],
  ],

  // 6. Browser notification permission, iframe host shell flag & Cowork live approval snapshots
  [officialWebAccountTargets.coworkActions]: [
    [
      "setIsInIframe:t=>e({isInIframe:t})",
      'setIsInIframe:t=>e({isInIframe:t&&!(typeof window<"u"&&window.__claudexOfficialAccountContext)})',
    ],
    [
      'if(!("Notification"in window))return{success:!1,errorSource:"browser_or_permissions"};',
      'const requestBrowserPermission=window.__claudexOfficialAccountContext?.requestNotificationPermission;if(requestBrowserPermission){if(a||!navigator.userActivation.isActive)return{success:!1,errorSource:"unavailable"};const permission=await requestBrowserPermission();if(permission==="granted")return{success:!0};if(permission==="unavailable")return{success:!1,errorSource:"unavailable"};return{success:!1,errorSource:"browser_or_permissions",permission}}if(!("Notification"in window))return{success:!1,errorSource:"browser_or_permissions"};',
    ],
    [
      "ingest(n,r,i){let a=Ew(n);if(!a)return;",
      `ingest(n,r,i){let a=Ew(n);if(!a)return;const snapshot=__claudexRunnerCowork(n)&&r.find(event=>event.kind==="claudex_cowork_approvals");if(snapshot)return e(state=>__claudexApplyCoworkApprovals(state,n,snapshot.requests));`,
    ],
    [
      "function hw(e,t){",
      `export function __claudexRunnerCowork(session){return typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(session)}function __claudexApplyCoworkApprovals(state,session,requests){const log=state.logs[session];if(!log)return state;const retained=log.events.filter(event=>event.request?.claudexCoworkApproval!==!0);const requestIds=new Set(requests.map(event=>event.request.requestId));const inFlight=new Set(log.inFlightRespondToolUseIds);const responding=new Map(log.inFlightRespondRequestIdByToolUseId);for(const event of log.events){const request=event.request;if(!request?.claudexCoworkApproval||requestIds.has(request.requestId))continue;const key=request.toolUseId??request.requestId;if(responding.get(key)!==request.requestId)continue;responding.delete(key);inFlight.delete(key)}return{logs:{...state.logs,[session]:{...log,events:[...retained,...requests],inFlightRespondToolUseIds:inFlight,inFlightRespondRequestIdByToolUseId:responding}}}}function hw(e,t){`,
    ],
  ],

  // 7. Push notification toggles check browser permission
  [officialWebAccountTargets.pushNotifications]: [
    ['t=Q("routines","enable_push"),', 't=xi(Q("routines","enable_push")),'],
    ['n=Q("code_requires_action","enable_push");', 'n=xi(Q("code_requires_action","enable_push"));'],
  ],

  // 8. Settings remote devices table reads persistent devices
  [officialWebAccountTargets.remoteDevices]: [
    ["{enabled:!0,forRemoval:h}", "{enabled:!0,forRemoval:!0}"],
    ["N1($,0,f,0)||($[1]={enabled:f})", "N1($,0,f,0)||($[1]={enabled:f,forRemoval:!0})"],
  ],

  // 9. Account settings sign-out & revoke-all-sessions host bridge
  [officialWebAccountTargets.accountSignOut]: [
    [
      'r.is_current?(re("single",null),p.push("/logout")):(c(),d(!1))',
      'if(!r.is_current){c(),d(!1);return}const accountHost=window.__claudexOfficialAccountContext;if(accountHost){accountHost.signOutCurrentSession();d(!1)}else(re("single",null),p.push("/logout"))',
    ],
    [
      'f.push("/logout/all-sessions"),Ie(),o(!1)',
      'const accountHost=window.__claudexOfficialAccountContext;if(accountHost)accountHost.revokeAllSessions();else(f.push("/logout/all-sessions"),Ie());o(!1)',
    ],
  ],

  // 10. User menu sign-out host bridge
  [officialWebAccountTargets.menuSignOut]: [
    [
      'N(e)||dn("single",e)',
      'N(e)||(window.__claudexOfficialAccountContext?(e.preventDefault(),window.__claudexOfficialAccountContext.signOutCurrentSession()):dn("single",e))',
    ],
  ],

  // 11. Chat attachment modal & thumbnail image fetch bridge
  [officialWebAccountTargets.chatImages]: [
    [
      "function Ax(e){",
      `${officialImageHook("_", "I")}function Ax(e){`,
    ],
    [
      "if(!R&&(A!==void 0||M!==void 0)&&(j(void 0),N(void 0)),!R)return null;let J=t?t.preview_asset.url:n,",
      "const source=t?t.preview_asset.url:n,J=__claudexUseChatImage(R?source:void 0);if(!R&&(A!==void 0||M!==void 0)&&(j(void 0),N(void 0)),!R)return null;let ",
    ],
    [
      "if(!J&&!c)return null;",
      "if(!source&&!c)return null;",
    ],
    [
      "O=D!==w&&D||C?.url,k=x?S:O,",
      "O=D!==w&&D||C?.url,k=__claudexUseChatImage(x?S:O),",
    ],
  ],

  // 12. Chat upload bridge
  [officialWebAccountTargets.chatUpload]: [
    [
      "function vj(e,t,r){let{signal:i,headers:a,onUploadProgress:o,onUploadSettled:s}=r;return new Promise",
      "function vj(e,t,r){let{signal:i,headers:a,onUploadProgress:o,onUploadSettled:s}=r;let sent=0,total=0,last=performance.now();const bridged=window.__claudexOfficialChatUpload?.(e,t,{signal:i,onProgress:(loaded,length)=>{sent=loaded;total=length;last=performance.now();o(loaded,length)}});if(bridged)return bridged.catch(error=>{try{s?.({sentBand:rs(sent,total,total>0&&sent===total),idleMs:performance.now()-last})}catch{}throw error});return new Promise",
    ],
  ],

  // 13. Skill mutation normalizer & installed viewer flag retention
  [officialWebAccountTargets.skillMutations]: [
    [
      "function nY(e){return{skillId:e.id,skillName:e.name,",
      "function nY(e){const installed=e.viewer?.installed;return{...(installed?.claudex_read_only===!0&&{claudexReadOnly:!0,claudexCanEditContents:installed.claudex_can_edit_contents===!0,claudexCanRenameDuplicate:installed.claudex_can_rename_duplicate===!0,canEdit:installed.can_edit,canRemove:installed.can_remove,canToggle:installed.can_toggle,displayName:e.display_name??null}),skillId:e.id,skillName:e.name,",
    ],
    [
      "source:e.source??null,isShared:e.is_shared??!1,",
      'source:installed?.claudex_read_only===!0&&e.source==="user"?"custom":e.source??null,isShared:e.is_shared??!1,',
    ],
    [
      'can_toggle:!0,can_remove:e.canRemove??r!=="organization",can_edit:t?uQ(e):lQ(e),',
      '...(e.claudexReadOnly===!0&&{claudex_read_only:!0,claudex_can_edit_contents:e.claudexCanEditContents===!0,claudex_can_rename_duplicate:e.claudexCanRenameDuplicate===!0}),can_toggle:e.claudexReadOnly===!0?e.canToggle===!0:!0,can_remove:e.canRemove??r!=="organization",can_edit:t?uQ(e):lQ(e),',
    ],
    [
      "G=_e?.source??(f?new jC(p):new EventSource(p,{withCredentials:!0}))",
      'G=_e?.source??(f&&!(typeof window<"u"&&window.__claudexOfficialAccountContext)?new jC(p):new EventSource(p,{withCredentials:!0}))',
    ],
  ],

  // 14. Skill library normalizer preserves claudexCanRenameDuplicate
  [officialWebAccountTargets.skillLibrary]: [
    [
      "canEdit:e.viewer.installed?.can_edit??void 0,",
      "claudexCanRenameDuplicate:e.viewer.installed?.claudex_can_rename_duplicate===!0,canEdit:e.viewer.installed?.can_edit??void 0,",
    ],
  ],

  // 15. Skill detail menu grants Rename/Duplicate/Remove per Web host flags
  [officialWebAccountTargets.skillActions]: [
    [
      'se=Oe("skill_creation").isAvailable,ce=t.partitionBy==="organization",',
      '__claudexWebSkill=typeof window<"u"&&window.__claudexOfficialAccountContext,__claudexCanRenameDuplicate=t.claudexCanRenameDuplicate===!0,__claudexCanRemove=!!__claudexWebSkill&&t.canRemove===!0,se=__claudexWebSkill?__claudexCanRenameDuplicate:Oe("skill_creation").isAvailable,ce=t.partitionBy==="organization",',
    ],
    [
      "N=e===null,ue=e===null?null:pt(E,e),K3($,5,E,t,N,ue)",
      "N=e===null&&(!__claudexWebSkill||__claudexCanRemove),ue=e===null?null:pt(E,e),K3($,5,E,t,N,ue)",
    ],
    [
      "k&&F&&ve&&(le||!1)&&!!p",
      "k&&F&&ve&&(__claudexWebSkill?__claudexCanRenameDuplicate:le||!1)&&!!p",
    ],
    [
      "Se=k&&!!f&&xe.duplicate,",
      "Se=k&&!!f&&(__claudexWebSkill?__claudexCanRenameDuplicate:xe.duplicate),",
    ],
  ],

  // 16. Skill list row menu offers Remove only when explicitly removable on Web
  [officialWebAccountTargets.skillList]: [
    [
      "let e=Cn(t),r=n.removeAvailable&&e===null;",
      'let e=Cn(t),r=e===null&&(typeof window<"u"&&window.__claudexOfficialAccountContext?t.canRemove===!0:n.removeAvailable);',
    ],
  ],

  // 17. Code live preview URL builder
  [officialWebAccountTargets.codePreviewUrl]: [
    [
      "let o=`session-${t}-${n}`,{base:s,hash:c}=j(i),",
      'const hosted=window.__claudexOfficialAccountContext;if(hosted){const{base,hash}=j(i);return hosted.codePreviewUrl(r,base+hash)??""}let o=`session-${t}-${n}`,{base:s,hash:c}=j(i),',
    ],
  ],

  // 18. Code preview pane auto-start gate
  [officialWebAccountTargets.codePreviewPane]: [
    [
      'sf({landing:n.type==="landing",overSsh:l,canAutoStart:s&&c})',
      'sf({landing:n.type==="landing",overSsh:l,canAutoStart:(s&&c)||(n.type==="remote"&&window.__claudexOfficialAccountContext?.codePreviewAvailable===!0)})',
    ],
  ],

  // 19. History image tiles fetch owned previews and release object URLs
  [officialWebAccountTargets.imageTiles]: [
    [
      "function Qb(e){let $=J9(92),{images:t,files:n,videos:r,chipsLead:i,namedByFile:a}=e,",
      `function useClaudexHistoryImages(images){const org=window.__claudexOfficialAccountContext?.orgUuid;const prefix=org&&"/api/"+org+"/files/";const[resolved,setResolved]=p();const isPreview=src=>prefix&&typeof src=="string"&&src.startsWith(prefix)&&/^[a-f0-9-]{36}\\/preview$/.test(src.slice(prefix.length));A(()=>{const paths=new Set(images.filter(({src})=>isPreview(src)).map(({src})=>src));if(!paths.size)return;const controller=new AbortController;const urls=new Map;void Promise.all([...paths].map(async src=>{try{const response=await fetch(src,{signal:controller.signal});if(!response.ok||!response.headers.get("content-type")?.startsWith("image/"))throw Error("Image unavailable");const blob=await response.blob();if(!controller.signal.aborted)urls.set(src,URL.createObjectURL(blob))}catch{if(!controller.signal.aborted)urls.set(src,null)}})).then(()=>{if(!controller.signal.aborted)setResolved({images,urls})});return()=>{controller.abort();for(const url of urls.values())if(url)URL.revokeObjectURL(url)}},[images,org]);if(!images.some(({src})=>isPreview(src)))return images;return images.map(image=>{if(!isPreview(image.src))return image;const url=resolved?.images===images?resolved.urls.get(image.src):void 0;return url===null?image:{...image,src:url??"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",fullSrc:url??"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"}})}function Qb(e){let $=J9(92),{images:rawImages,files:n,videos:r,chipsLead:i,namedByFile:a}=e,t=useClaudexHistoryImages(rawImages),`,
    ],
  ],

  // 20. Code input receipt check
  [officialWebAccountTargets.codeInputReceipt]: [
    [
      'function TU(e,t,n,r,i,a,o,s,c){let $=J9(73),',
      `function __claudexUseInputReceipt(sessionId,entry){
  const host=typeof window<"u"&&sessionId&&entry.awaitingTurn==="head"?window.__claudexOfficialAccountContext:void 0;
  return g(host?.subscribeCodeInputReceipts??Qt,()=>host?.isCodeInputProcessed?.(sessionId,entry.sourceUuid??entry.id)===!0)
}
function TU(e,t,n,r,i,a,o,s,c){const processed=__claudexUseInputReceipt(n??r?.id,e);t=t&&!processed;let $=J9(73),`,
    ],
    [
      'k=J2($,6,e,y)?K2($,6,e,y,xU(e,y)):$[8],',
      'k=!processed&&(J2($,6,e,y)?K2($,6,e,y,xU(e,y)):$[8]),',
    ],
  ],

  // 21. Code queue store subscription & helpers
  [officialWebAccountTargets.codeQueueStore]: [
    [
      "function Y(e,t){K.has(e)&&b_(e,t)}",
      `function Y(e,t){K.has(e)&&b_(e,t)}const claudexQueueLocked=row=>row.claudexQueueState==="sending"||row.claudexQueueState==="unknown";export function __claudexLockedCodeQueueIds(id){return(J(id)?.queuedDeferred??[]).filter(claudexQueueLocked).map(N)}export function __claudexHasActionableCodeQueueEntry(id,uuid){return(J(id)?.queuedDeferred??[]).some(row=>(row.claudexQueueState==="queued"||row.claudexQueueState==="held")&&(uuid===void 0||N(row)===uuid))}typeof window<"u"&&window.__claudexOfficialAccountContext?.subscribeCodeQueue?.((id,rows)=>{b_(id,state=>{const previous=[...state.queuedDeferred,...state.queuedSteered].filter(row=>row.claudexQueueState!==void 0).map(N);if(!previous.length&&!rows.length)return state;const projected=new Set(rows.map(N));const keep=row=>row.claudexQueueState===void 0&&!projected.has(N(row));const held=[...(state.heldAfterError??[]).filter(uuid=>!previous.includes(uuid)),...rows.filter(row=>row.claudexQueueState==="held"||row.claudexQueueState==="unknown").map(N)];return{...state,queuedDeferred:[...rows,...state.queuedDeferred.filter(keep)],queuedSteered:state.queuedSteered.filter(keep),heldAfterError:held.length?[...new Set(held)]:null}})});`,
    ],
  ],

  [officialWebAccountTargets.codeQueueBar]: [
    [
      '}from"./c06cf64bb-DitpWflo.js";',
      ',__claudexHasActionableCodeQueueEntry,__claudexLockedCodeQueueIds}from"./c06cf64bb-DitpWflo.js";',
    ],
    [
      'let[kg,Ag]=Og,jg=J===null||ra,Mg=J===null||(ha||aa)&&!Yi,',
      'let[kg,Ag]=Og,runnerQueue=J?.type==="remote"&&__claudexHasActionableCodeQueueEntry(J.id),jg=J===null||ra||runnerQueue,Mg=J===null||!runnerQueue&&(ha||aa)&&!Yi,',
    ],
    [
      'Fg=J!==null&&!Mg&&!ir&&!Yi,',
      'Fg=!runnerQueue&&J!==null&&!Mg&&!ir&&!Yi,',
    ],
    [
      'Hg=Ng?Lg:Fg?Ig:void 0,',
      'Hg=Ng?Lg:Fg||runnerQueue&&!ir?Ig:void 0,',
    ],
    [
      'let qg=',
      'let runnerLocked=J?.type==="remote"?__claudexLockedCodeQueueIds(J.id):[],qg=runnerLocked.length?new Set([...Kg??[],...runnerLocked]):',
    ],
    [
      'if(lN(J.id)){let t=rG(J.id);',
      'if(J.type==="remote"&&__claudexHasActionableCodeQueueEntry(J.id,e)){yd(J,{claudexQueuedNowUuid:e});return!0}if(lN(J.id)){let t=rG(J.id);',
    ],
  ],

  // 22. Code stop hook forwards Runner turn target & starting input
  [officialWebAccountTargets.codeStopHook]: [
    [
      "await c.stop(n.id,{cancelQueued:m,...h&&{onReceipt:b},...n.sparesBackgroundTasks&&{sparesBackgroundTasks:!0},...n.beforeClear&&{beforeClear:!0},...g&&{sparesAgentsAtStartUp:g}})",
      'const runner=n.type==="remote"&&/^(?:session|cse)_[a-f0-9]{32}$/.test(n.id)?window.__claudexOfficialAccountContext:void 0,turnTarget=runner?.codeStopTarget(n.id,d?.sendUuid??d?.promptUuid),cancelledStart=await c.stop(n.id,{cancelQueued:!runner&&m,...h&&{onReceipt:b},...n.sparesBackgroundTasks&&{sparesBackgroundTasks:!0},...n.beforeClear&&{beforeClear:!0},...g&&{sparesAgentsAtStartUp:g},...n.claudexQueuedNowUuid&&{queuedMessageUuid:n.claudexQueuedNowUuid},...runner&&{runner:!0,turnTarget,startingInputUuid:!turnTarget&&!n.claudexQueuedNowUuid?d?.sendUuid:void 0}});if(runner){if(cancelledStart&&cancelledStart===d?.sendUuid&&f!==void 0)i(n.id,f,cancelledStart,{cancelled:[cancelledStart]});else if(f!==void 0)X.getState().clearInterrupting(n.id,f);else if(n.claudexQueuedNowUuid)X.getState().beginPendingTurn(n.id,{sendUuid:n.claudexQueuedNowUuid})}',
    ],
  ],

  // 23. Code composer MCP connector toggle for Runner sessions (UUID-keyed + optimistic rollback)
  [officialWebAccountTargets.codeComposer]: [
    [
      "{data:i}=Ue(e??\"\",r),{mutate:a}=lr(),",
      '{data:i}=Ue(e??"",r),connectorMutation=lr(),runner=typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(e??""),a=runner?connectorMutation.mutateAsync:connectorMutation.mutate,',
    ],
    [
      "if(!e||!n||l===void 0||!t.url||r&&Ne(t))return;let i={...l};",
      'if(!e||!n||l===void 0||!t.url||r&&Ne(t))return;if(runner){const key=d("sessions_api_get_session",{orgUuid:o?.uuid,sessionId:e}),previous=s.getQueryData(key);if(!previous||Je(previous))return;const mcpServers={...previous.session_context.mcp_config?.mcpServers};if(r)mcpServers[t.uuid]={type:"http",url:t.url,headers:{"X-MCP-Server-ID":t.uuid}};else delete mcpServers[t.uuid];const mcpConfig={mcpServers},optimistic=s.setQueryData(key,{...previous,session_context:{...previous.session_context,mcp_config:mcpConfig}});void a({sessionId:e,mcpConfig}).catch(()=>{s.setQueryData(key,current=>current===optimistic?previous:current)}).finally(()=>s.invalidateQueries({queryKey:key,exact:!0})).catch(()=>{});return}let i={...l};',
    ],
  ],

  // 24. Code terminal PTY stop hook
  [officialWebAccountTargets.codeTerminal]: [
    [
      "function ol(e,t){nl?.stopShellPty(t),il.get(e)?.stopShellPty(t)}",
      'function ol(e,t){nl?.stopShellPty(t),il.get(e)?.stopShellPty(t);if(typeof window<"u")window.__claudexOfficialAccountContext?.codeTerminal?.stop(e,t)}',
    ],
  ],

  // 25. Hosted Code elicitation schema validator admits claudex_workflow
  [officialWebAccountTargets.codeElicitationSchema]: [
    [
      "function K(e){let t=e.requestedSchema;if(e.mode!==void 0&&e.mode!==\"form\"||typeof e.serverName!=\"string\"||d(_(e.serverName))===\"\"||u(_(e.serverName))||!v(t)||",
      'function K(e,hostedWorkflow){let t=e.requestedSchema;if(e.mode!==void 0&&e.mode!=="form"||typeof e.serverName!="string"||d(_(e.serverName))===""||(!hostedWorkflow&&u(_(e.serverName)))||!v(t)||',
    ],
  ],

  // 26. Core Code controls, SSE resume cursor, context usage, terminal, stop, hosted workspace & elicitation
  [officialWebAccountTargets.codeControls]: [
    accountHookImport,
    [
      '}from"./shared-3-BSvr9NdN.js";',
      ',__claudexWebCodeNavigation}from"./shared-3-BSvr9NdN.js";',
    ],
    [
      '}from"./c06cf64bb-DitpWflo.js";',
      ',__claudexHasActionableCodeQueueEntry}from"./c06cf64bb-DitpWflo.js";',
    ],
    [
      "let o=r?.drawsForms?.()===!0?wm(t):void 0;",
      'let o=r?.drawsForms?.()===!0?wm(t,__claudexHostedCodeCursor(e)&&t.serverName==="claudex_workflow"):void 0;',
    ],
    [
      "var aH=new Map;function oH(e,t,n=1/0){t>n||t>(aH.get(e)??0)&&aH.set(e,t)}",
      `var aH=new Map;function __claudexHostedCodeCursor(e){return typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(e)}function __claudexCodeResumeHeaders(e,cursor){if(!__claudexHostedCodeCursor(e)||!cursor)return{};if(cursor.sequence===0)return{"Last-Event-ID":"0"};if(cursor.eventId)return{"Last-Event-ID":cursor.sequence+":"+cursor.eventId};return{}}function oH(e,t,n=1/0,eventId){if(t>n||t<=(aH.get(e)?.sequence??0))return;if(__claudexHostedCodeCursor(e)&&(typeof eventId!="string"||!/^evt_[a-f0-9]{64}$/.test(eventId)))return;aH.set(e,{sequence:t,eventId})}`,
    ],
    [
      "let n=sH.get(e)??new Map,r=new Set,i=aH.get(e)??0;",
      "let n=sH.get(e)??new Map,r=new Set,i=aH.get(e)?.sequence??0;",
    ],
    [
      "a>0&&oH(e,Math.min(a,lH(e,t)-1));",
      "if(a>0&&__claudexHostedCodeCursor(e)){const cap=Math.min(a,lH(e,t)-1);for(const row of t){const sequence=Pd(row);if(sequence!==void 0)oH(e,sequence,cap,row.ccr_event?.event_id)}}else if(a>0)oH(e,Math.min(a,lH(e,t)-1));",
    ],
    [
      "IH(e,t,aH.get(e)??0)",
      "IH(e,t,aH.get(e)?.sequence??0)",
    ],
    [
      "onCatchUpTruncated(){n.aborted||t({kind:\"tail_stale\"},\"sse_catch_up_truncated_emit\")}",
      'onCatchUpTruncated(claudexReset){if(n.aborted)return;if(claudexReset===!0&&__claudexHostedCodeCursor(e)){aH.set(e,{sequence:0});fH.delete(e);sH.delete(e);a.clear();o.clear();s.clear();c.length=0;clearTimeout(u);l=!1;t({kind:"cleared"},"sse_host_transcript_reset");return}t({kind:"tail_stale"},"sse_catch_up_truncated_emit")}',
    ],
    [
      "oH(e,s.sequence_num,o),",
      "oH(e,s.sequence_num,o,s.event_id),",
    ],
    [
      "return E(e,bq(r).data,await ee(e)),aH.get(e)??0}",
      "return E(e,bq(r).data,await ee(e)),aH.get(e)??{sequence:0}}",
    ],
    [
      "let H=P?aH.get(e)??await Xe(e):void 0,",
      "const resume=P?aH.get(e)??await Xe(e):void 0;let H=resume?.sequence,",
    ],
    [
      "onCatchUpTruncated(){we.inOrder(()=>ft.onCatchUpTruncated())}",
      "onCatchUpTruncated(claudexReset){we.inOrder(()=>ft.onCatchUpTruncated(claudexReset))}",
    ],
    [
      "headers:Object.assign(nH(),te,mt?bj():void 0),",
      "headers:Object.assign(nH(),te,mt?bj():void 0,__claudexCodeResumeHeaders(e,resume)),",
    ],
    [
      "async getContextUsage(e,t){let n=await pn(e);",
      'async getContextUsage(e,t){if(window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(e)){const response=await O("/v1/code/sessions/"+e,{headers:te});if(!response.ok)return null;return(await response.json()).session?.claudex_context_usage??null}let n=await pn(e);',
    ],
    [
      "{rows:o.data.slice().reverse(),next:c,hasWorkerReset:s}",
      '{rows:[...o.data.slice().reverse(),...(t===void 0&&window.__claudexOfficialAccountContext&&Array.isArray(i.claudex_task_updates)?i.claudex_task_updates:[])],next:c,hasWorkerReset:s}',
    ],
    [
      "function j6(e){return{kindKnown:!!e,remoteKind:e?.remote?.kind,isOwnedRemote:!!e&&!e.isShared,isCloudRun:e?.isCloudRun}}",
      "function j6(e){return{kindKnown:!!e,remoteKind:e?.remote?.kind,isOwnedRemote:!!e&&!e.isShared,isCloudRun:e?.isCloudRun,isArchived:e?.isArchived===!0}}",
    ],
    [
      '{kindKnown:o,remoteKind:s,isOwnedRemote:c}=I6(J1($,0,e)?K1($,0,e,h_(e)):$[1],t),l=nt("ccr_cardboard_truck"),',
      '{kindKnown:o,remoteKind:s,isOwnedRemote:c,isArchived:archived}=I6(J1($,0,e)?K1($,0,e,h_(e)):$[1],t),l=nt("ccr_cardboard_truck"),auth=__claudexUseAccount(),hosted=__claudexWebCodeNavigation(auth),',
    ],
    [
      'if(u!=="remote"||!d||!l||p){m=void 0;break bb0}if(!c){m=void 0;break bb0}m=J1($,2,d)?K1($,2,d,Rk(d)):$[3]',
      'if(u!=="remote"||!d||(!l&&!hosted)||p){m=void 0;break bb0}if(!c){m=void 0;break bb0}m=hosted?!archived&&auth.account.claudex_web_code.terminal_available===!0?window.__claudexOfficialAccountContext.codeTerminal?.forSession(d):void 0:J1($,2,d)?K1($,2,d,Rk(d)):$[3]',
    ],
    [
      "async cancelQueued(e,t){if(!VZ(e))return!1;",
      'async cancelQueued(e,t){const hostedQueue=__claudexHasActionableCodeQueueEntry(e,t);if(hostedQueue){const answer=await Qt(e,[{type:"control_request",request_id:"cancel_async_message-"+crypto.randomUUID(),request:{subtype:"cancel_async_message",message_uuid:t}}]);const cancelled=answer.ok&&(await answer.json()).cancelled===!0;if(cancelled)lp(e);return cancelled}if(!VZ(e))return!1;',
    ],
    [
      'request:{subtype:"interrupt",...i&&{cancel_queued:!0},...l&&{spare_background_tasks:!0}}}',
      'request:{subtype:"interrupt",...i&&{cancel_queued:!0},...l&&{spare_background_tasks:!0},...t?.queuedMessageUuid&&{queued_message_uuid:t.queuedMessageUuid},...t?.turnTarget&&{turn_target:t.turnTarget},...t?.startingInputUuid&&{starting_input_uuid:t.startingInputUuid}}}',
    ],
    [
      'await $t(e,n,s?{...u,request:{...u.request,spare_background_tasks:!0}}:u,"stop",c,s?u:void 0),Bj(e,"acted")',
      'const hostedStop=t?.runner===!0;if(hostedStop){const stopRes=await Qt(e,[u],{replayable:!1});if(!stopRes.ok)throw new X("stop",stopRes.status);Bj(e,"acted");return u.request.starting_input_uuid?(await stopRes.json()).cancelled_start:void 0}await $t(e,n,s?{...u,request:{...u.request,spare_background_tasks:!0}}:u,"stop",c,s?u:void 0),Bj(e,"acted")',
    ],
    [
      "function WX(e){return Sk()&&UX(e)}function GX(e){return Gj()&&UX(e)}",
      `function __claudexHostedCodeWorkspace(session){const bridge=typeof window<"u"&&window.__claudexCodeWorkspace;return bridge?.matches(session)?bridge:null}async function __claudexHostedWorkspaceChanges(session){try{const result=await __claudexHostedCodeWorkspace(session)?.changes(session);return result?.status==="ok"?{status:"ok",diff:result.diff}:result?.status==="no_repo"?result:{status:"unavailable"}}catch{return{status:"unavailable"}}}export{__claudexHostedCodeWorkspace,__claudexHostedWorkspaceChanges};function __claudexRunnerElicitation(e){return typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(e)&&zY.has(e)&&BX(e)&&!IY.has(e)&&!pq.has(e)}function WX(e){return Sk()&&UX(e)||__claudexRunnerElicitation(e)}function GX(e){return Gj()&&UX(e)||__claudexRunnerElicitation(e)}`,
    ],
    [
      'async function Hn(e,t,n){if(!aY(e)||dZ(e)||MJ.has(e))return{status:"unsupported"};',
      'async function Hn(e,t,n){const hosted=__claudexHostedCodeWorkspace(e);if(hosted){if(!ZW(t))return{status:"denied",code:"invalid_path"};try{const entries=await hosted.list(e,t,{signal:n?.signal});return Array.isArray(entries)?{status:"ok",root:"/workspace",entries}:{status:"denied",code:entries?.status??"invalid_path"}}catch{return{status:"unavailable"}}}if(!aY(e)||dZ(e)||MJ.has(e))return{status:"unsupported"};',
    ],
    [
      "async function Jn(e,t,n){let r=(e,t,r)=>(r?n?.onNullReason?.(e,t,r):t?n?.onNullReason?.(e,t):n?.onNullReason?.(e),null);",
      'async function Jn(e,t,n){let r=(e,t,r)=>(r?n?.onNullReason?.(e,t,r):t?n?.onNullReason?.(e,t):n?.onNullReason?.(e),null);const hosted=__claudexHostedCodeWorkspace(e);if(hosted&&!n?.taskOutput){try{if(n?.encoding==="base64"){const result=await hosted.download(e,t);const size=Math.floor(result.content.length*3/4)-(result.content.endsWith("==")?2:result.content.endsWith("=")?1:0);return n.maxBytes!==void 0&&size>n.maxBytes?r("truncated"):{contents:result.content,encoding:"base64",fileSize:size}}const result=await hosted.read(e,t);if(result.status==="ok")return result.file;const reason={notFound:"cli_not_found",tooLarge:"truncated",outsideSessionFolders:"client_outside_roots"};return r(reason[result.status]??"cli_error")}catch{return r("cli_error")}}',
    ],
    [
      "async getFileSuggestions(e,t){if(dZ(e))return[];",
      "async getFileSuggestions(e,t){const hosted=__claudexHostedCodeWorkspace(e);if(hosted)return hosted.suggestions(e,t).catch(()=>[]);if(dZ(e))return[];",
    ],
    [
      "getWorkspaceRoot(e){let t=wn(e);",
      'getWorkspaceRoot(e){if(__claudexHostedCodeWorkspace(e))return Promise.resolve("/workspace");let t=wn(e);',
    ],
    [
      'let u=()=>{c.resolve({decision:"deny"}),Z.getState().detachPromiseResolvers(e,t,c),Uj(e)};',
      'let u=()=>{if(__claudexRunnerElicitation(e)){c.resolve({decision:"deny",respondedOutOfBand:!0});Z.getState().removeRequest(e,t);Uj(e);return}c.resolve({decision:"deny"}),Z.getState().detachPromiseResolvers(e,t,c),Uj(e)};',
    ],
  ],

  // 27. Workspace panel enables hosted remote Code sessions
  [officialWebAccountTargets.codeWorkspacePanel]: [
    [
      '}from"./c5da7eb42-DzKBD6rO.js";',
      ',__claudexHostedCodeWorkspace}from"./c5da7eb42-DzKBD6rO.js";',
    ],
    [
      "return H&&(n&&t||i||a!==null&&!o)}",
      'return(e?.type==="remote"&&!!__claudexHostedCodeWorkspace(e.id))||H&&(n&&t||i||a!==null&&!o)}',
    ],
  ],

  // 28. File panel enables hosted remote workspace root & tree
  [officialWebAccountTargets.codeFilePanel]: [
    [
      '}from"./c5da7eb42-DzKBD6rO.js";',
      ',__claudexHostedCodeWorkspace}from"./c5da7eb42-DzKBD6rO.js";',
    ],
    [
      't=e?.type==="remote"?e.id:null,{data:n,isPending:r}=qr(e),i=n?.isRunning===!0||n?.isConnected===!0,a=Ts(t,i),',
      't=e?.type==="remote"?e.id:null,hosted=!!__claudexHostedCodeWorkspace(t),{data:n,isPending:r}=qr(e),i=n?.isRunning===!0||n?.isConnected===!0,a=Ts(hosted?null:t,i),',
    ],
    [
      "p=t!==null&&n!==void 0,",
      "p=t!==null&&(hosted||n!==void 0),",
    ],
  ],

  // 29. Code file search uses hosted workspace search
  [officialWebAccountTargets.codeSearch]: [
    [
      '}from"./c5da7eb42-DzKBD6rO.js";',
      ',__claudexHostedCodeWorkspace}from"./c5da7eb42-DzKBD6rO.js";',
    ],
    [
      "async function vL(e,t,n){if(Y?.searchContents)",
      "async function vL(e,t,n){const workspace=n&&__claudexHostedCodeWorkspace(n);if(workspace)return workspace.search(n,{query:e,options:t,maxResults:241});if(Y?.searchContents)",
    ],
  ],

  // 30. Code diff pane mode enables pane view for hosted Code workspace
  [officialWebAccountTargets.codeFilePaneMode]: [
    [
      '}from"./c5da7eb42-DzKBD6rO.js";',
      ',__claudexHostedCodeWorkspace}from"./c5da7eb42-DzKBD6rO.js";',
    ],
    [
      "se=bi(e?.type,A,g,oe,C.overridden),",
      'se=e?.type==="remote"&&__claudexHostedCodeWorkspace(e.id)?"pane":bi(e?.type,A,g,oe,C.overridden),',
    ],
  ],

  // 31. Cowork history read/write capability gate
  [officialWebAccountTargets.coworkHistory]: [
    accountHookImport,
    [
      "function Yi(e){",
      `function __claudexCoworkHistory(session,account){const host=window.__claudexOfficialAccountContext;const capability=account?.claudex_web_cowork_history;return L(session)==="ccr"&&!!host&&account?.uuid===host.accountUuid&&capability?.account_uuid===host.accountUuid&&capability?.organization_uuid===host.orgUuid}function Yi(e){`,
    ],
    [
      "p=pn(c,u,d.served),",
      "runnerAccount=__claudexUseAccount().account,runnerCowork=__claudexCoworkHistory(t,runnerAccount),p=runnerCowork?runnerAccount.claudex_web_cowork_history.followup_available===!0:pn(c,u,d.served),",
    ],
    [
      "_=tn(g.flagServed),",
      "_=tn(g.flagServed)&&!runnerCowork,",
    ],
    [
      "let j=v&&k&&!E,M=!j&&(D||!!w||v&&x&&!E),",
      "let j=!runnerCowork&&v&&k&&!E,M=runnerCowork?!p:!j&&(D||!!w||v&&x&&!E),",
    ],
  ],

  // 32. Generated files multi-download batch bridge
  [officialWebAccountTargets.generatedFileBatch]: [
    [
      "return r&&U?.writeFileDownload?i:null}",
      'return(typeof window<"u"&&window.__claudexGeneratedFileBatch?async files=>{if(files.length>1&&files.every(f=>f.fileUuid&&!f.isShared)){try{await window.__claudexGeneratedFileBatch(files)}catch(err){if(err?.name!=="AbortError")t(dn)}return}return i(files)}:r&&U?.writeFileDownload?i:null)}',
    ],
  ],

  // 33. Compact project instructions rail honors claudex_can_edit_instructions
  [officialWebAccountTargets.compactInstructions]: [
    [
      "e.canEditKnowledgeBase?d(vg,{...e}):null",
      "(e.project?.claudex_can_edit_instructions??e.canEditKnowledgeBase)?d(vg,{...e}):null",
    ],
  ],

  // 34. Sidebar Code feed decision (spa:sidebarNoCodePlan) & opensNewestRun Cowork alias
  [officialWebAccountTargets.codeChrome]: [
    [
      '}from"./shared-3-BSvr9NdN.js";',
      ',__claudexWebCodeNavigation}from"./shared-3-BSvr9NdN.js";',
    ],
    [
      'function bhn(e){return e.source.kind==="scheduled-task"&&e.source.data.opensNewestRun',
      'function bhn(e){const sessionId=e.source.kind==="chat"&&e.source.data.claudex_cowork_session;if(window.__claudexOfficialAccountContext&&sessionId&&/^session_[a-f0-9]{32}$/.test(sessionId))return{kind:"cowork",id:sessionId};return e.source.kind==="scheduled-task"&&e.source.data.opensNewestRun',
    ],
    [
      "function Jun(e){let{activeOrganization:t}=vl(),n=Pre(),",
      "function Jun(e){let auth=vl(),{activeOrganization:t}=auth,original=Pre(),n=original||__claudexWebCodeNavigation(auth),",
    ],
  ],

  // 35. BrowserSSETransport resume cursor & transcript reset
  [officialWebAccountTargets.sseTransport]: [
    [
      "deliveredSequenceNum=0;expectedControlResponseIds=new Set;",
      "deliveredSequenceNum=0;claudexResumeId;expectedControlResponseIds=new Set;",
    ],
    [
      'this.lastSequenceNum>0&&(t["Last-Event-ID"]=String(this.lastSequenceNum));',
      'if(this.claudexResumeId!==void 0)t["Last-Event-ID"]=this.claudexResumeId;else this.lastSequenceNum>0&&(t["Last-Event-ID"]=String(this.lastSequenceNum));',
    ],
    [
      'this.logDrop("catch_up_truncated","[BrowserSSETransport] catch_up_truncated \\u2014 events after the resume cursor were not all replayed","warn");try{this.options.onCatchUpTruncated?.()}',
      'const claudexReset=typeof window<"u"&&!!window.__claudexOfficialAccountContext&&e.id==="0"&&e.data===\'{"claudex_transcript_reset":true}\';if(claudexReset){this.lastSequenceNum=0;this.deliveredSequenceNum=0;this.claudexResumeId="0"}else{this.logDrop("catch_up_truncated","[BrowserSSETransport] catch_up_truncated \\u2014 events after the resume cursor were not all replayed","warn")}try{this.options.onCatchUpTruncated?.(claudexReset)}',
    ],
    [
      'e.event==="client_event"&&t===void 0&&(t=rM(n.sequence_num),this.advanceCursor(t));',
      'e.event==="client_event"&&t===void 0&&(t=rM(n.sequence_num),this.advanceCursor(t));if(e.event==="client_event"&&t===this.lastSequenceNum&&typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(this.options.sessionId)&&typeof n.event_id=="string"&&/^evt_[a-f0-9]{64}$/.test(n.event_id))this.claudexResumeId=t+":"+n.event_id;',
    ],
  ],

  // 36. Live Cowork approvals are unsequenced client events, separate from history.
  [officialWebAccountTargets.sseParser]: [
    [
      'e.event==="catch_up_truncated"){i?.onCatchUpTruncated?.();return}',
      'e.event==="catch_up_truncated"){i?.onCatchUpTruncated?.(e.data===\'{"claudex_transcript_reset":true}\');return}',
    ],
    [
      'S as xe,fi as Se}from"./shared-22-C1otpUHd.js";',
      'S as xe,fi as Se,__claudexRunnerCowork}from"./shared-22-C1otpUHd.js";',
    ],
    [
      'a=G(e.rawFetch,e.orgUuid,t,t=>{if(i)return;Se(e,t);let a=xe(t,"ccr_v2");',
      'const hosted=__claudexRunnerCowork(t);a=G(e.rawFetch,e.orgUuid,t,t=>{if(i)return;Se(e,t);if(hosted&&t.source==="worker"&&t.payload?.type==="claudex_cowork_approvals"&&Array.isArray(t.payload.controls)){n({kind:"claudex_cowork_approvals",requests:t.payload.controls.flatMap(payload=>{const event=xe({source:"worker",payload},"ccr_v2");return event?.kind==="permission_request"||event?.kind==="connect_request"?[{...event,request:{...event.request,claudexCoworkApproval:!0}}]:[]})});return}let a=xe(t,"ccr_v2");',
    ],
  ],

  // 37. Cowork set-project PATCH conflict mapping
  [officialWebAccountTargets.coworkProjectPatch]: [
    [
      'new T("setRemoteCoworkSessionProject",i.status)',
      '(typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(n)&&i.status===409?Error("setRemoteCoworkSessionProject: unconfirmed"):new T("setRemoteCoworkSessionProject",i.status))',
    ],
  ],

  // 38. Cowork session project move hook & project_uuid preference
  [officialWebAccountTargets.coworkProjectHook]: [
    [
      "function Hx(e){",
      `export function __claudexCoworkProjectMove(account,organization){const host=typeof window<"u"?window.__claudexOfficialAccountContext:void 0;if(!host)return void 0;const capability=account?.claudex_web_cowork_history;return account?.uuid===host.accountUuid&&organization===host.orgUuid&&capability?.account_uuid===host.accountUuid&&capability.organization_uuid===host.orgUuid&&capability.project_move===!0}function __claudexIsRunnerCowork(session){return typeof window<"u"&&!!window.__claudexOfficialAccountContext&&/^(?:session|cse)_[a-f0-9]{32}$/.test(session)}function Hx(e){`,
    ],
    [
      'o=Yc("claude_proj",e.chat_project_id),',
      'o=(__claudexIsRunnerCowork(e.id)?e.project?.uuid:void 0)??Yc("claude_proj",e.chat_project_id),',
    ],
    [
      "...Bi().sessions.names_desktop_project?{hostSpaceId:o}:{projectUuid:o},",
      "...(Bi().sessions.names_desktop_project&&!__claudexIsRunnerCowork(e.id))?{hostSpaceId:o}:{projectUuid:o},",
    ],
    [
      "function lW(){let $=J9(72),",
      "function lW(){let $=J9(72),{account:__claudexAccount}=on(),",
    ],
    [
      "let A=N2($,48,!1,!1,e=>(Pt(e),!1)),j;bb4:{j=void 0;break bb4}",
      'const __claudexProjectMoveOk=__claudexCoworkProjectMove(__claudexAccount,o);let A=N2($,48,__claudexProjectMoveOk,o,e=>Pt(e)==="ccr"&&__claudexProjectMoveOk===!0&&__claudexIsRunnerCowork(e)&&!!o),j;bb4:{j=__claudexProjectMoveOk===!0&&o?async(sessionId,projectUuid)=>{if(!__claudexIsRunnerCowork(sessionId))throw Error("Session set-project unavailable");const res=await n(`/api/organizations/${o}/cowork/sessions/${encodeURIComponent(sessionId)}/project`,{method:"PATCH",body:JSON.stringify({project_uuid:projectUuid})});if(!res.ok)throw res.status===409?Error("setRemoteCoworkSessionProject: unconfirmed"):Error("setRemoteCoworkSessionProject: "+res.status);return!0}:void 0;break bb4}',
    ],
  ],

  // 40. Cowork pending permission filters (3 route chunks in 18.35363.2)
  [officialWebAccountTargets.coworkPermissionsA]: coworkPermissionRules("p", "t", "d"),
  [officialWebAccountTargets.coworkPermissionsB]: [
    [
      'if(d.kind==="permission_request"||d.kind==="connect_request"&&t){',
      'if(d.kind==="permission_request"||d.kind==="connect_request"&&(t||d.request.claudexCoworkApproval===!0)){',
    ],
  ],
  [officialWebAccountTargets.coworkPermissionsC]: coworkPermissionRules("d", "t", "l"),

  // 41. Cowork HTTPS URL approval card for hosted Runner requests
  [officialWebAccountTargets.coworkPermissionCards]: [
    [
      "if(e.connectAsk!==void 0)return d(Fm,",
      'if(e._rawRemoteRequest?.claudexCoworkApproval===!0&&e.connectAsk&&e.respond){let url;try{url=new URL(e.connectAsk.url)}catch{}if(url?.protocol==="https:"&&!url.username&&!url.password){const ask={href:url.href,host:url.host,message:e.connectAsk.message??""};const decide=(decision,_input,details)=>Promise.resolve().then(()=>e.respond(decision,e.input)).then(()=>details?.onAnswered?.(!0),()=>details?.onAnswered?.(!1));return d(__claudexSuspense,{fallback:null,children:d(claudexElicitationLink,{armKey:e.toolUseId,serverName:e.connectAsk.serverName??e.toolName,ask,decide})},e.toolUseId)}}if(e.connectAsk!==void 0)return d(Fm,',
    ],
  ],

  // 42. Sidebar & header keep full Web layout inside authenticated host iframe
  [officialWebAccountTargets.layout]: [
    [
      "function oC(e){return e.isInIframe}",
      'function oC(e){return e.isInIframe&&!(typeof window<"u"&&window.__claudexOfficialAccountContext)}',
    ],
  ],
  [officialWebAccountTargets.desktopFrameLayout]: [
    [
      "function Jl(e){return e.isInIframe}",
      'function Jl(e){return e.isInIframe&&!(typeof window<"u"&&window.__claudexOfficialAccountContext)}',
    ],
  ],

  [officialWebAccountTargets.sidebarRecents]: [
    [
      "for(let e of D)!l&&e.isArchived||r.push(qD(e,re,void 0,ae,oe,W,se));let i=Object.values(V);",
      'for(let e of D)!l&&e.isArchived||r.push(qD(e,re,void 0,ae,oe,W,se));if(typeof window<"u"&&window.__claudexOfficialAccountContext){const __claudexNorm=id=>typeof id=="string"?id.replace(/^(?:session_|cse_)/,""):"";const __claudexCoworkIds=new Set(r.filter(row=>row.source.kind==="cowork").map(row=>__claudexNorm(row.ref.id)).filter(Boolean));r=r.filter(row=>row.source.kind!=="chat"||!__claudexCoworkIds.has(__claudexNorm(row.source.data.claudex_cowork_session)))}let i=Object.values(V);',
    ],
  ],

  [officialWebAccountTargets.chorusChatEngine]: [
    [
      'var vP={cowork:{engine:"cowork",session:"new"},chat:{engine:"cowork",session:"new"},code:{engine:"code",session:"new"}},yP=vP.chat.engine==="cowork";',
      'var __claudexWebChatOnly=typeof window<"u"&&!!window.__claudexOfficialAccountContext,vP={cowork:{engine:"cowork",session:"new"},chat:__claudexWebChatOnly?{engine:"chat",session:"none"}:{engine:"cowork",session:"new"},code:{engine:"code",session:"new"}},yP=vP.chat.engine==="cowork";',
    ],
  ],

  // 43. Chat move menu accepts claudex_can_move_conversation targets
  [officialWebAccountTargets.chatActionsMenu]: [
    [
      'e=>!e.is_harmony_project&&(e.uuid===t||(a==="task"?h(e):l(e)))',
      'e=>!e.is_harmony_project&&(e.uuid===t||e.claudex_can_move_conversation===!0||(a==="task"?h(e):l(e)))',
    ],
  ],

  // 44. Move dialog accepts claudex_can_move_conversation targets
  [officialWebAccountTargets.moveDialog]: [
    [
      "e=>!e.is_harmony_project&&e.uuid!==h&&re(e)",
      "e=>!e.is_harmony_project&&e.uuid!==h&&(e.claudex_can_move_conversation===!0||re(e))",
    ],
  ],
};

function normalizeAssetKey(assetPath) {
  const normalized = String(assetPath).replace(/\\/g, "/");
  return normalized.startsWith("assets/v1/")
    ? normalized
    : normalized.includes("/")
      ? normalized
      : `assets/v1/${normalized}`;
}

/** Applies the authenticated Web document's context to already verified module bytes. */
export function deriveOfficialWebAccountModule(assetPath, bytes) {
  const key = normalizeAssetKey(assetPath);
  if (!Object.hasOwn(officialWebAccountRules, key)) return undefined;
  let source = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : String(bytes);
  for (const [before, after] of officialWebAccountRules[key]) {
    const start = source.indexOf(before);
    if (start === -1 || source.indexOf(before, start + before.length) !== -1) {
      throw Error("Official Web account context anchor mismatch: " + key);
    }
    source = source.slice(0, start) + after + source.slice(start + before.length);
  }
  return Buffer.from(source);
}

/** Applies all Web account-context transforms to a ChunkIndex or assets/v1 directory. */
export function applyOfficialWebAccountContext(dirOrIndex) {
  const isDir = typeof dirOrIndex === "string";
  const directory = isDir ? fs.realpathSync(dirOrIndex) : null;
  const applied = [];
  for (const key of Object.keys(officialWebAccountRules)) {
    const fileName = path.basename(key);
    const input = isDir
      ? fs.readFileSync(path.join(directory, fileName))
      : Buffer.from(dirOrIndex.get(fileName) ?? "", "utf8");
    const output = deriveOfficialWebAccountModule(key, input);
    if (!output) continue;
    const text = output.toString("utf8");
    if (isDir) fs.writeFileSync(path.join(directory, fileName), text);
    else dirOrIndex.set(fileName, text);
    applied.push(fileName);
  }
  return { files: applied };
}

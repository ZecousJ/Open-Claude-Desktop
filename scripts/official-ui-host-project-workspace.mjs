import fs from "node:fs";
import path from "node:path";

export const hostProjectWorkspaceRevision = "claudex-project-workspace-v5";
export const hostProjectWorkspaceAsset = {
  file: "assets/v1/claudex-host-project-workspace.js",
  source: "scripts/official-host/project-workspace.mjs",
};

const scopeImport = 'from "./claudex-host-project-workspace.js";';
const defaultFileViewerChunk = "ca12e49f2-CTHhEeDS.js";
const visibilityTitle = 'a(M,{defaultMessage:"Create a personal project",id:"6/5xihDbh3"})';

const chunkSpecs = [
  {
    role: "composer-upsell",
    defaultFile: "shared-34-9ixXn1w2.js",
    match: (s) =>
      s.includes("a=wo(),o=Pt(),s=Gn(),c=Dn(),l=Uh(),u=dw(),") &&
      s.includes('H=Cc("work_across_apps")') &&
      s.includes("q=J2($,11,s,H)?K2($,11,s,H,!s||!HS(H.status)):$[13],"),
    rules: () => [
      [
        "a=wo(),o=Pt(),s=Gn(),c=Dn(),l=Uh(),u=dw(),",
        "a=wo(),o=Pt(),s=Gn(),c=Dn(),l=Uh(),u=dw(),{claudexProjectWorkspace}=Fn(),",
      ],
      [
        "q=J2($,11,s,H)?K2($,11,s,H,!s||!HS(H.status)):$[13],",
        "q=!claudexProjectWorkspace&&(J2($,11,s,H)?K2($,11,s,H,!s||!HS(H.status)):$[13]),",
      ],
    ],
  },
  {
    role: "file-card-preview",
    defaultFile: "c52b32660-BxE8rv47.js",
    match: (s) =>
      s.includes("function tt(e){let $=J9(17),") &&
      s.includes('downloadSource:"files-api"'),
    rules: (ctx) => [
      [
        /import\{\$o as t,Eo as n,Jo as r,Ko as i,Ms as a,Ns as o,Qo as s,Xo as c,Yo as l,Zo as u,gs as d,ws as f\}from"(\.\/vendor-frame-[^"]+\.js)"/,
        'import{$o as t,Eo as n,Jo as r,Jo as __claudexWrap,Ko as i,Ko as __claudexFragment,Ms as a,Ns as o,Qo as s,Xo as c,Yo as l,Zo as u,Zo as __claudexChildren,gs as d,ws as f}from"$1"',
      ],
      [
        /import\{Cy as P,WC as te\}from"(\.\/shared-12-[^"]+\.js)"/,
        'import{Cy as P,VC as __claudexSuspense,WC as te}from"$1"',
      ],
      [
        "function tt(e){let $=J9(17),",
        `const ClaudexProjectFilesDialog=te({entry:{id:"claudex_project_files_dialog",tier:"T2",load:()=>import("./${ctx.fileViewerChunk}")},pick:e=>e.ProjectFilesDialog,options:{ssr:!1,suspense:!0}}).Component;` +
          `function tt(e){const{claudexProjectWorkspace}=O();const[previewOpen,setPreviewOpen]=o(!1);let $=J9(17),`,
      ],
      [
        'return N4($,12,t,d,l,i,0)||($[16]=s(H,{...i,file:t,handleRemove:d,isLoading:l,downloadSource:"files-api"}))',
        'if(claudexProjectWorkspace&&t.preview_url)return __claudexWrap(__claudexFragment,__claudexChildren(s(H,{...i,file:t,handleRemove:d,isLoading:l,downloadSource:"files-api",handleClick:()=>setPreviewOpen(!0)}),previewOpen&&s(__claudexSuspense,{fallback:null,children:s(ClaudexProjectFilesDialog,{project:{uuid:r},open:previewOpen,onOpenChange:setPreviewOpen,canEditKnowledgeBase:e.canEditKnowledgeBase,pendingAttachments:[],selectRequest:{key:t.file_uuid,seq:1}})})));return N4($,12,t,d,l,i,0)||($[16]=s(H,{...i,file:t,handleRemove:d,isLoading:l,downloadSource:"files-api"}))',
      ],
    ],
  },
  {
    role: "project-detail",
    defaultFile: "c71dee58b-YJuZfrlt.js",
    match: (s) =>
      s.includes("function T_(e){let $=J9(17),") &&
      s.includes("function rE(e){let $=J9(50),") &&
      s.includes("function tE(e){let $=J9(11),") &&
      s.includes("function oE(e){let $=J9(27),"),
    rules: (ctx) => [
      [
        "function T_(e){let $=J9(17),",
        `const ClaudexProjectFileContent=kr({entry:{id:"claudex_project_file_content",tier:"T2",load:()=>import("./${ctx.fileViewerChunk}")},pick:e=>e.ClaudexProjectFileContent,options:{ssr:!1,suspense:!0}}).Component;` +
          `function T_(e){const{claudexProjectWorkspace}=Qe();let $=J9(17),`,
      ],
      [
        "C=N4($,11,o,_,f,m,0)||(",
        "C=claudexProjectWorkspace&&t.preview_url?d(Or,{fallback:null,children:d(ClaudexProjectFileContent,{file:t,scrollFade:!0})}):N4($,11,o,_,f,m,0)||(",
      ],
      [
        'u=r==="cowork"&&(!s||l)?"chat":r,f=u!==r,p=N1($,0,f,e=>d(Gn,{shows:f?us.chat:"address",children:e})),',
        "",
      ],
      [
        "dataUpdatedAt:S}=Va(t,!0,m),C=h!==void 0,",
        'dataUpdatedAt:S}=Va(t,!0,m),u=r==="cowork"&&s&&!l&&h?.claudex_local_cowork===true?"cowork":"chat",f=u==="chat",p=N1($,0,f,e=>d(Gn,{shows:f?us.chat:"address",children:e})),C=h!==void 0,',
      ],
      [
        "function tE(e){",
        'export function ClaudexProjectReadError(e){return d(tE,{uuid:e.uuid??"",focusOwedRef:e.focusOwedRef??{current:null},onRetry:e.onRetry})}function tE(e){',
      ],
      [
        "function ub(e){let $=J9(1),{project:t,isProjectShared:n,memoryShown:r}=e,{account:i}=Qe(),a=rt(),",
        "function ub(e){let $=J9(1),{project:t,isProjectShared:n,memoryShown:r}=e,{account:i,claudexProjectWorkspace:workspace}=Qe(),a=rt()||!!workspace,",
      ],
      [
        "function mb(e){let $=J9(17),t=Z(),n=rt(),r=Qe().activeOrganization?.name,",
        "function mb(e){let $=J9(17),t=Z(),{activeOrganization:__claudexOrg,claudexProjectWorkspace:workspace}=Qe(),n=rt()||!!workspace,r=__claudexOrg?.name,",
      ],
      [
        "N=rt(),P=tt(),F=r?.type===Ja.Haystack,",
        "{claudexProjectWorkspace:workspace}=Qe(),N=rt()||!!workspace,P=tt(),F=r?.type===Ja.Haystack,",
      ],
      [
        'ge=rt(),[_e,ve]=Ew(v,"chats"),',
        '{claudexProjectWorkspace:workspace}=Qe(),ge=rt()||!!workspace,[_e,ve]=Ew(v,"chats"),',
      ],
      [
        "y instanceof Be&&y.statusCode===403&&_.push(Rn(t,y.statusCode))",
        "QT(y)&&_.push(Rn(t,y.statusCode))",
      ],
    ],
  },
  {
    role: "root-layout-selection",
    defaultFile: "shared-52-Bvj06GqV.js",
    // Note: in 18.35363.2 ion-dist, chatTab and the standalone /_withSidebar/chat/$uuid route
    // were removed upstream, so only the root router layout selection wrapper is needed here.
    match: (s) =>
      s.includes("function _l(){let $=J9(1);return N0($,0,0)||($[0]=i(Ir,u(gl,{})))}"),
    prepend: `import { us as __claudexCreateContext, Ns as __claudexUseState, Qo as __claudexJsx } from "./vendor-frame-Dj8s_jIO.js";\nfunction ClaudexProjectSelection({ children }) { const Ctx = (globalThis.__claudexProjectSelectionCtx ??= __claudexCreateContext(null)); const [selection, select] = __claudexUseState(null); return __claudexJsx(Ctx.Provider, { value: { selection, select }, children }); }\n`,
    rules: () => [
      [
        "function _l(){let $=J9(1);return N0($,0,0)||($[0]=i(Ir,u(gl,{})))}",
        "function _l(){let $=J9(1);return N0($,0,0)||($[0]=u(ClaudexProjectSelection,{children:i(Ir,u(gl,{}))}))}",
      ],
    ],
  },
  {
    role: "account-context",
    defaultFile: "shared-0-Bs78JH-j.js",
    match: (s) =>
      s.includes("Must call inside CurrentAccountProvider") &&
      s.includes("eO=()=>w(zD),") &&
      s.includes("function T2(){let $=J9(7),e=J().activeOrganization,"),
    rules: () => [
      [
        'nO="__qk_hint_account_uuid";function rO(){',
        'nO="__qk_hint_account_uuid";' +
          'export function ClaudexProjectAccount({workspace,children}){const accountContext=J();return workspace?y(zD.Provider,{...accountContext,claudexProjectWorkspace:workspace,claudexProjectPersonalOrganizationUuid:accountContext.activeOrganization?.uuid,activeOrganization:{uuid:workspace.uuid,name:workspace.name,capabilities:["chat"]}},children):children;}' +
          "function rO(){",
      ],
      [
        'function T2(){let $=J9(7),e=J().activeOrganization,t=W0(),n=T(w2),r=N1($,0,e?.capabilities,0)||($[1]=e?.capabilities??[]);return J2($,2,r,t)||J2($,4,e?.uuid,n)?I2($,4,Z2($,2,!!e?.uuid&&!t&&(n||r.includes("api")||r.includes("raven")),r,t),e?.uuid,n):$[6]}',
        'function T2(){let $=J9(7),{activeOrganization:e,claudexProjectWorkspace:workspace}=J(),t=W0(),n=T(w2),r=N1($,0,e?.capabilities,0)||($[1]=e?.capabilities??[]);return!!e?.uuid&&!t&&(!!workspace||(J2($,2,r,t)||J2($,4,e?.uuid,n)?I2($,4,Z2($,2,!!e?.uuid&&!t&&(n||r.includes("api")||r.includes("raven")),r,t),e?.uuid,n):$[6]))}',
      ],
    ],
  },
  {
    role: "hub-and-sharing-gates",
    defaultFile: "shared-3-BSvr9NdN.js",
    match: (s) =>
      s.includes('function LF(e,t){"use no memo";') &&
      s.includes("function Hm(e){return Vm[e].useAvailable()}") &&
      s.includes('public_projects:G({feature:"public_projects"'),
    prepend: `const isClaudexProjectChat = (a, c) => !!a && globalThis.__claudexProjectChats?.get(c) === a;\n`,
    rules: () => [
      [
        'function LF(e,t){"use no memo";',
        'function LF(e,t){"use no memo";const __claudexAcc=Nn();',
      ],
      [
        'return gP.now?.()?{mode:"c3",hubEligible:!0,hubLook:!1,verdictLatched:!0}:',
        'if(__claudexAcc?.claudexProjectWorkspace||isClaudexProjectChat(__claudexAcc?.account?.uuid,e))return{mode:"c1",hubEligible:!1,hubLook:!1,verdictLatched:!1};return gP.now?.()?{mode:"c3",hubEligible:!0,hubLook:!1,verdictLatched:!0}:',
      ],
      [
        "function Hm(e){return Vm[e].useAvailable()}",
        'function Hm(e){const workspace=Nn()?.claudexProjectWorkspace;const original=Vm[e].useAvailable();if(!workspace||(e!=="project_sharing"&&e!=="public_projects"))return original;const allowed=workspace.project_sharing_enabled&&(e==="project_sharing"||workspace.public_projects_enabled);return allowed?Kp:{status:"blocked_by_org_admin",isAvailable:!1,isPolicyBlocked:!0,isUpsellEligible:!1}}',
      ],
    ],
  },
  {
    role: "chat-create-project-routing",
    defaultFile: "shared-26-X6pccS4w.js",
    match: (s) =>
      s.includes("function mj(e){let $=J9(24),") &&
      s.includes("let o=ql(),s=ru(),c=L(kb),") &&
      s.includes("let t=c?{...e,chatStartedFrom:c}:e,"),
    prepend: `const rememberClaudexProjectChat = (a, c) => (globalThis.__claudexProjectChats ??= new Map()).set(c, a);\n`,
    rules: () => [
      [
        "let o=ql(),s=ru(),c=L(kb),",
        "const{account:__claudexAcc,claudexProjectWorkspace}=Cn(),__claudexHubComposer=ql(),__claudexWsRef=g(null);__claudexWsRef.current={accountUuid:__claudexAcc?.uuid,ws:claudexProjectWorkspace,projectUuid:i};let o=i||claudexProjectWorkspace?null:__claudexHubComposer,s=ru(),c=L(kb),",
      ],
      [
        "h=N1($,12,m,(e,t)=>{p.current!==void 0&&t.chatStartedFrom!==void 0&&!t.is_temporary&&Go(e,p.current),m?.(e,t)}),",
        "h=N1($,12,m,(e,t)=>{if(__claudexWsRef.current.projectUuid||__claudexWsRef.current.ws)rememberClaudexProjectChat(__claudexWsRef.current.accountUuid,e);p.current!==void 0&&t.chatStartedFrom!==void 0&&!t.is_temporary&&Go(e,p.current),m?.(e,t)}),",
      ],
      [
        "let t=c?{...e,chatStartedFrom:c}:e,",
        "let __claudexWs=__claudexWsRef.current.ws,t=c||e.project_uuid||__claudexWs?{...e,...c&&{chatStartedFrom:c},...(e.project_uuid||__claudexWs)&&{tool_search_mode:null}}:e,",
      ],
    ],
  },
  {
    role: "tool-search-gate",
    defaultFile: "c15d0fe8c-Czb7T0Bn.js",
    match: (s) =>
      s.includes("function Iw(e,t,n){") &&
      s.includes("o=lt()?.account?.settings?.enabled_mcp_tools,s=Tl(t),"),
    rules: () => [
      [
        "o=lt()?.account?.settings?.enabled_mcp_tools,s=Tl(t),",
        '__claudexAcc=lt(),o=__claudexAcc?.account?.settings?.enabled_mcp_tools,s=Tl(t)&&!__claudexAcc?.claudexProjectWorkspace&&!(typeof __claudexTextChatProtocol==="function"&&__claudexTextChatProtocol(__claudexAcc)),',
      ],
    ],
    optionalRules: [
      [
        "function __claudexTextChatProtocol(state) {\n  const account = state?.account, org = state?.activeOrganization;",
        "function __claudexTextChatProtocol(state) {\n  const account = state?.account;\n  const org = state?.claudexProjectWorkspace ? { uuid: state.claudexProjectPersonalOrganizationUuid } : state?.activeOrganization;",
      ],
      [
        "function __claudexKnownChatPath(pathname, state) {\n  return ",
        "function __claudexKnownChatPath(pathname, state) {\n  return /^\\/(?:cowork\\/)?project\\/[^/]+\\/?$/.test(pathname) || ",
      ],
    ],
  },
  {
    role: "project-create-route",
    defaultFile: "c9641d4ba-B6Iau7HY.js",
    match: (s) =>
      s.includes("export{Q as ProjectsCreateRoute}") &&
      s.includes(visibilityTitle),
    prepend: `import { ClaudexProjectScope } ${scopeImport}\n`,
    rules: () => [
      [
        /import\{Am as h,Gt as g,Il as _,Om as v\}from"(\.\/shared-0-[^"]+\.js)"/,
        'import{Am as h,Eh as useProjectAccount,Gt as g,Il as _,Om as v}from"$1"',
      ],
      [
        "function X(){let $=J9(31),",
        "function X(){const projectWorkspace=useProjectAccount().claudexProjectWorkspace;let $=J9(31),",
      ],
      [
        "{0:A,1:j}=i(ae),",
        '{0:A,1:j}=i(()=>projectWorkspace?"classic":ae()),',
      ],
      [
        "function he(e){let $=J9(11),",
        "function he(e){const workspace=useProjectAccount().claudexProjectWorkspace;let $=J9(11),",
      ],
      [
        "function ve(n){let $=J9(24),",
        "function ve(n){const workspace=useProjectAccount().claudexProjectWorkspace;let $=J9(24),",
      ],
      [
        visibilityTitle,
        `(workspace?a(M,{defaultMessage:"Create project",id:"1dkWFB"}):${visibilityTitle})`,
        2,
      ],
      [
        "var Q=X;export{Q as ProjectsCreateRoute};",
        "var Q=()=>a(ClaudexProjectScope,{children:a(X,{})});export{Q as ProjectsCreateRoute};",
      ],
    ],
  },
  {
    role: "projects-list",
    defaultFile: "c1b9abf13-BdtvDXNM.js",
    match: (s) =>
      s.includes("function Wi(e){let $=J9(226),") &&
      s.includes("export{ca as ProjectsListInCode,aa as ProjectsListRoute,ua as ProjectsNoPermissionRoute}"),
    prepend: `import { ClaudexProjectScope, useClaudexProjectMenu } ${scopeImport}\n`,
    rules: () => [
      [
        "function Wi(e){let $=J9(226),",
        "function Wi(e){const workspace=k().claudexProjectWorkspace;let $=J9(226),",
      ],
      [
        "C=ge(),w=Mi();",
        "C=ge()||!!workspace,w=Mi();",
      ],
      [
        "tt=lt(),nt=tt&&",
        "tt=lt()&&!workspace,nt=tt&&",
      ],
      [
        'K=ki(N==="team"&&!F&&!R),',
        'K=ki(!workspace&&N==="team"&&!F&&!R),',
      ],
      [
        "Fr=R?void 0:mr,",
        "workspaceMenu=useClaudexProjectMenu(S,Me),Fr=workspaceMenu?R?[workspaceMenu]:[workspaceMenu,...mr]:R?void 0:mr,",
      ],
      [
        "function ta(e){let $=J9(47),",
        "function ta(e){const workspace=k().claudexProjectWorkspace;let $=J9(47),",
      ],
      [
        '{routing:E,settled:ie}=re,ae=n?"browse_header":"projects_page_new",oe=E!=="classic",D=E==="classic_with_new",se=E==="new_with_classic"||D,',
        '{routing:E,settled:vendorSettled}=re,ie=!!workspace||vendorSettled,ae=n?"browse_header":"projects_page_new",oe=!workspace&&E!=="classic",D=!workspace&&E==="classic_with_new",se=!workspace&&(E==="new_with_classic"||D),',
      ],
      [
        "function aa(){let $=J9(1);return y(sa,[]),y(oa,[]),N0($,0,0)||($[0]=l(ra,{}))}",
        "function aa(){let $=J9(1);return y(sa,[]),y(oa,[]),N0($,0,0)||($[0]=l(ClaudexProjectScope,{children:l(ra,{})}))}",
      ],
    ],
  },
  {
    role: "project-create-form",
    defaultFile: "c4a0274e5-CGjxsNm_.js",
    match: (s) =>
      s.includes("function St(i){let $=J9(143),") &&
      s.includes("let n={...N,type:j??N.type,"),
    rules: () => [
      [
        "function St(i){let $=J9(143),",
        "function St(i){const workspace=S().claudexProjectWorkspace;let $=J9(143),",
      ],
      [
        "Oe=ae(),Ae=ie(),",
        "Oe=ae()||!!workspace,Ae=ie(),",
      ],
      [
        "let n={...N,type:j??N.type,",
        'let n={...N,...workspace&&!N.is_private?{organization_role:"view"}:{},type:j??N.type,',
      ],
    ],
  },
  {
    role: "project-routes",
    defaultFile: "cce610d10-n7I74Qib.js",
    match: (s) =>
      s.includes("export{k as CoworkProjectRoute,O as ProjectDetailRoute,A as ProjectSetupRoute}"),
    rules: () => [
      [
        /import\{a as y,i as b,n as x\}from"(\.\/c71dee58b-[^"]+\.js)";/,
        `import{a as y,i as b,n as x,ClaudexProjectReadError}from"$1";import{ClaudexProjectScope}${scopeImport}function ProjectScope({uuid,children}){return t(ClaudexProjectScope,{projectUuid:uuid,pending:t(l,{}),renderError:onRetry=>t(ClaudexProjectReadError,{onRetry}),children});}`,
      ],
      [
        "t(x,{uuid:e.uuid})",
        "t(ProjectScope,{uuid:e.uuid,children:t(x,{uuid:e.uuid})})",
      ],
      [
        't(x,{uuid:e.uuid,composer:"cowork"})',
        't(ProjectScope,{uuid:e.uuid,children:t(x,{uuid:e.uuid,composer:"cowork"})})',
      ],
      [
        "t(E,{uuid:e.uuid})",
        "t(ProjectScope,{uuid:e.uuid,children:t(E,{uuid:e.uuid})})",
      ],
    ],
  },
  {
    role: "project-queries",
    defaultFile: "shared-18-Bt3NXvw5.js",
    match: (s) =>
      s.includes("function mq(){let{account:e,activeOrganization:t}=Y(),n=DK(),r=fl().isAvailable;") &&
      s.includes("function G4(){let e=te(Li);return or()||e}") &&
      s.includes("function q4(e,t=!0,n){let{activeOrganization:r}=Y(),i=r?.uuid;"),
    rules: () => [
      [
        "function mq(){let{account:e,activeOrganization:t}=Y(),n=DK(),r=fl().isAvailable;return!!t&&e?.is_verified!==!1&&n&&r}",
        "function mq(){let{account:e,activeOrganization:t,claudexProjectWorkspace:workspace}=Y(),n=DK(),r=fl().isAvailable;return!!t&&(!!workspace||e?.is_verified!==!1&&n&&r)}",
      ],
      [
        "function G4(){let e=te(Li);return or()||e}",
        "function G4(){const workspace=Y().claudexProjectWorkspace;let e=te(Li);return!workspace&&(or()||e)}",
      ],
      [
        'function q4(e,t=!0,n){let{activeOrganization:r}=Y(),i=r?.uuid;return W(Pp(i,e),{queryKey:n?.quiet===!0?[...Vp(e),"quiet"]:Vp(e),',
        'function ClaudexProjectAccounts(e,account,workspace){return workspace?[...Vp(e),{orgUuid:workspace.uuid,accountUuid:account?.uuid}]:Vp(e)}function q4(e,t=!0,n){let{activeOrganization:r,account,claudexProjectWorkspace:workspace}=Y(),i=r?.uuid,__key=ClaudexProjectAccounts(e,account,workspace);return W(Pp(i,e),{queryKey:n?.quiet===!0?[...__key,"quiet"]:__key,',
      ],
    ],
  },
  {
    role: "project-share-modal",
    defaultFile: "c8d15a635-DY5axcvM.js",
    match: (s) =>
      s.includes('c=Ge("project member mutation failed"),l=Ce(e);') &&
      s.includes('queryKey:["project_accounts_list",{projectUuid:e}]') &&
      s.includes("{activeOrganization:Be,account:Ve}=ne(),"),
    rules: () => [
      [
        'function ot(e,t){let{account:n,activeOrganization:r}=ne(),i=t===n?.uuid,a=r?.uuid,o=ge(),s=C(),c=Ge("project member mutation failed"),l=Ce(e);',
        'function ClaudexProjectAccountsKey(e,account,workspace){return workspace?[...Ce(e),{orgUuid:workspace.uuid,accountUuid:account?.uuid}]:Ce(e)}function ot(e,t){let{account:n,activeOrganization:r,claudexProjectWorkspace:workspace}=ne(),i=t===n?.uuid,a=r?.uuid,o=ge(),s=C(),c=Ge("project member mutation failed"),l=ClaudexProjectAccountsKey(e,n,workspace);',
      ],
      [
        'function st(e,t="",n){let r=y(),i=ge();return h(()=>`/api/organizations/${r}/projects/${e}/accounts_bulk${t}`,"POST",{networkMode:"always",meta:{noToast:n},onMutate:()=>w(r,e),onSuccess(){i.invalidateQueries({queryKey:["project_accounts_list",{projectUuid:e}]})}})}',
        'function st(e,t="",n){let{activeOrganization:__org,account:__acc,claudexProjectWorkspace:workspace}=ne(),r=__org?.uuid,i=ge();return h(()=>`/api/organizations/${r}/projects/${e}/accounts_bulk${t}`,"POST",{networkMode:"always",meta:{noToast:n},onMutate:()=>w(r,e),onSuccess(){i.invalidateQueries({queryKey:ClaudexProjectAccountsKey(e,__acc,workspace)})}})}',
      ],
      [
        "{activeOrganization:Be,account:Ve}=ne(),",
        "{activeOrganization:Be,account:Ve,claudexProjectWorkspace:workspace}=ne(),",
      ],
      [
        "_n=N1($,40,c,0)||($[41]={enabled:c}),vn=qe(_n),{data:R}=Je(c?d.uuid:void 0),",
        "_n={enabled:c&&!workspace},vn=qe(_n)&&!workspace,{data:R}=Je(c&&!workspace?d.uuid:void 0),",
      ],
      [
        "sr=J1($,111,d.uuid)?I1($,111,new URL(`/project/${d.uuid}`,window.location.origin).toString(),d.uuid):$[112],",
        "sr=new URL(`/project/${d.uuid}`,(workspace?Ve?.claudex_project_share_origin:void 0)??window.location.origin).toString(),",
      ],
    ],
  },
];

export const hostProjectWorkspaceFiles = chunkSpecs.map((spec) => spec.defaultFile);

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
    const target = path.join(dir, file);
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      throw Error(`Project workspace output requires an unlinked regular file: ${file}`);
    }
    fs.writeFileSync(target, content);
  }
}

function applyRule(source, before, after, count, file) {
  if (typeof before === "string") {
    const sections = source.split(before);
    if (sections.length !== count + 1) {
      throw Error(`Invalid project workspace source anchor in ${file}: ${before}`);
    }
    return sections.join(after);
  }
  const flags = before.flags.includes("g") ? before.flags : `${before.flags}g`;
  const matches = [...source.matchAll(new RegExp(before.source, flags))];
  if (matches.length !== count) {
    throw Error(`Invalid project workspace source regex anchor in ${file}: ${before.source} (matches=${matches.length})`);
  }
  return source.replace(before, after);
}

function deriveWithContext(file, source, ctx) {
  if (typeof source !== "string") return source;
  const matched = chunkSpecs.filter((spec) => spec.match(source));
  if (matched.length === 0) return source;
  let output = source;
  for (const spec of matched) {
    for (const [before, after, count = 1] of spec.rules(ctx)) {
      output = applyRule(output, before, after, count, file);
    }
    if (spec.optionalRules) {
      for (const [before, after, count = 1] of spec.optionalRules) {
        if (typeof before === "string" && output.includes(before)) {
          output = applyRule(output, before, after, count, file);
        }
      }
    }
    if (spec.prepend) {
      output = spec.prepend + output;
    }
  }
  return output;
}

export function deriveOfficialUiHostProjectWorkspaceModule(file, source) {
  return deriveWithContext(file, source, { fileViewerChunk: defaultFileViewerChunk });
}

function findFileViewerChunk(index) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (
      source.includes("function En(t){") &&
      source.includes('"project-file-contents"') &&
      source.includes("ProjectFilesDialog")
    ) {
      hits.push(file);
    }
  }
  if (hits.length !== 1) {
    throw Error(`Semantic project file viewer chunk resolution failed: expected 1 match, got ${hits.length}`);
  }
  return hits[0];
}

export function applyOfficialUiHostProjectWorkspace(dirOrIndex) {
  const index = toIndex(dirOrIndex);
  const fileViewerChunk = findFileViewerChunk(index);
  const ctx = { fileViewerChunk };
  const resolved = chunkSpecs.map((spec) => {
    const hits = [];
    for (const [file, source] of index.entries()) {
      if (spec.match(source)) hits.push({ file, source });
    }
    if (hits.length !== 1) {
      throw Error(
        `Semantic project workspace chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
      );
    }
    return { spec, ...hits[0] };
  });
  const outputs = resolved.map(({ file, source }) => [file, deriveWithContext(file, source, ctx)]);
  for (const [file, output] of outputs) {
    writeChunkIfBacked(index, file, output);
  }
  return hostProjectWorkspaceRevision;
}

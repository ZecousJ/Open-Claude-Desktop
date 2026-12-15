/** Host-owned API management, Service Status, Announcements, Dispatch, Balance Menu, Design & Greeting transforms for 18.35363.2. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

const boundHost = (account) =>
  hostAuthenticatedExpression.replace(/\be\b/g, account);

const routes = "index-D4cbgaZ8.js";
const sidebar = "shared-47-C_RIhYCN.js";
const sidebarNavDefaults = "shared-32-E3MluA75.js";
const card = "cf8745532-BC0LEaJY.js";
const accountMenu = "shared-46-COUEDbjK.js";
const heatmap = "c469ccfa5-D5cNkSOQ.js";
const cellChart = "c933346b3-BJ_42GSD.js";
const healthMetricHost = "c00ee8fcb-DF9AS8Sx.js";
const designGallery = "cfb8ee335-DpKTzKqO.js";
const designOpener = "c638542af-B5OFLaaj.js";
const browserBackdrop = "c6ca400ba-DRQPOs_x.js";
const chatListQueries = "shared-8-D3Hz4OMv.js";
const sidebarRecents = "shared-38--NyDmH_f.js";
const codeAutoDefaultModels = "c67936098-YlIqlfte.js";
const timeLimitsPage = "c71860c77-B-MpskOm.js";
const reflectPage = "c71860c77-BhWOzIOG.js";
const chunkRecovery = "shared-19-Cl57LTk8.js";
const composerDisclaimer = "ca2ef848d-DB7vm2Fo.js";
const composerChin = "shared-36-Ca-J0nGa.js";
const hubRuntimeState = "shared-3-BSvr9NdN.js";
const officePreviewFallback = "cf947c24d-CUFapjde.js";
const composerPlusMenuState = "shared-35-pVyqMFDc.js";
const composerPendingSettings = "shared-18-Bt3NXvw5.js";
const composerSubmit = "shared-31-CKsaN19w.js";
const unifiedSessionDispatch = "shared-45-kbnHPesJ.js";
const coworkSessionDispatch = "cb1e253a0-TeMXr2JL.js";
const chatSurfaceGates = "shared-25-BAC41CMj.js";
const markdownLinks = "ca10a5576-PIEzeD_O.js";
const timelineRenderPlan = "c15d0fe8c-Czb7T0Bn.js";
const timelineTurnStatus = "c3e2391e3-DtHt1vTr.js";
const surfaceGates = "c09a4f97e-CoM5QrLi.js";

export const hostApiRevision =
  "claudex-api-management-v3+service-status-v3+announcements-v4+dispatch-v3+design-gallery-v2+timed-greeting-v4+browser-backdrop-v2+account-menu-balance-v3+chat-recents-enablement-v1+code-auto-default-v1+wellbeing-reflect-v1+no-cowork-upsell-v1+no-composer-cowork-v2+in-chin-disclaimer-v2+standalone-chat-route-v1+iframe-reload-v1+office-preview-v1+unified-sidebar-hover-v1+unified-plus-research-search-v2+local-reply-research-v1+recorded-web-search-v1+cowork-output-links-v5+streaming-running-indicator-v1+narration-tail-early-v1+windows-single-row-titlebar-v1+claudex-downloads-route-v1";

export const hostApiAssets = [
  ["assets/v1/claudex-host-home-greeting.js", "scripts/official-host/home-greeting.mjs"],
  ["assets/v1/claudex-host-api.js", "scripts/official-host/api-panel.mjs"],
  ["assets/v1/claudex-host-api.css", "scripts/official-host/api-panel.css"],
  ...["openai", "xai", "anthropic", "gemini", "qwen", "deepseek"].map((id) => [
    `assets/v1/claudex-api-vendor-${id}.svg`,
    `mobile/ios/Claudex/Resources/Assets.xcassets/Vendor-${id}.imageset/mark.svg`,
  ]),
  ["assets/v1/claudex-host-service-status.js", "scripts/official-host/service-status-panel.mjs"],
  ["assets/v1/claudex-host-announcements.js", "scripts/official-host/announcement-panel.mjs"],
  ["assets/v1/claudex-host-dispatch.js", "scripts/official-host/dispatch-panel.mjs"],
  ["assets/v1/claudex-host-wellbeing.js", "scripts/official-host/wellbeing-panel.mjs"],
  ["official-status-preview.html", "scripts/official-host/status-preview.html"],
];

export const hostApiOriginalHashes = {
  [browserBackdrop]: "6aa0d026b070b04f699e17c8dc619a7e38a8ee87b20c74dfda700d3ad0c87ecc",
  [routes]: "996b1dc867eaf4c0ee00c5dcf1dd26fdc727f95e36ddfd42949140e100484c21",
  [accountMenu]: "527ab3ba957c03af4afe8395e49b094758100e046904ca9cac42173f15c81153",
  [sidebar]: "ea50a0ada147497449cb663699aab62ed730c7a912a40baae0a47abf17635a57",
  [sidebarNavDefaults]: "fba845a13c111a83d072dfcf695ab6668b9aa8d5db3a5bb91e005b5a6bc4bea3",
  [cellChart]: "27435e9e75a20b9c2fdeb75800e54a4cb462388fbe4e1c1307af5072c2ec6a76",
  [heatmap]: "bb5ca72c71d3454ff270ed6784ed5ec7777c920953e06d1a7ff40aa0db6b9bf2",
  [healthMetricHost]: "3edb3070a40524a3fd855f4b00b19a168bcc49594388eb2f6ead078e5cbe750d",
  [card]: "5fe45b305fe5314ae7573cfbbae4cf66a127b2e0b7af8e9e77948c3a64b7fdfb",
  [designOpener]: "336d82713d2755749dae3863507b71367bb997b1bd9e0073a6adef3d19d33dfc",
  [designGallery]: "452ca2876f7d4dc15447f284ecf8cb508283d87e9734ead1cc2e74c155573efa",
  [chatListQueries]: "66420d67eae39454e422d50ecde2e035803d85eec3b562654131ff1b00b894e1",
  [sidebarRecents]: "0fe8e6d4cd67d4421e4f6f5c00fb4d67aed416814831b07132e6ab111e45391a",
  [codeAutoDefaultModels]: "62decae488eaddc8c56d852a86e57c9cd7fee56609218d2fe0c992fc22a4b0e5",
  [timeLimitsPage]: "98b78a39f6e20eb73d33c886ba262fe645bb71a83b9c6964cfb2a72d07b56e24",
  [reflectPage]: "22cf41bd1ff65a24ca99762ac9280601dc0dce218424589cefec1582a7bcb56b",
  [chunkRecovery]: "5f4e69b7a1b2b82ddadca54fc0185136a366f498df310c288305254a548f7425",
  [composerDisclaimer]: "d9efe8dd7baf3b40d41f04f59bc65dffeba82c7381d25ed9e050625b69f542fe",
  [composerChin]: "93e6d90255fce91a4cb59d8feb73f3c09d46f705812a0bef51cd606ae4beef36",
  [hubRuntimeState]: "0e54e63a38be1bf7b1eadb40a675cce6e2db50d5b185edd161449cc1e9bfcee0",
  [officePreviewFallback]: "560972b9d55e6bd55ba427e33a010e61d4c19f5fcc0f8a16e68c751245861aed",
  [composerPlusMenuState]: "ffe954f86d3fa91f7fa3eecc341c502d6504c78e329cb9de11889096bc54befe",
  [composerPendingSettings]: "3f69c2e267b8a64becdd20e1bb59a66b43171fb32d4dde1125fa6508aba92ece",
  [composerSubmit]: "2b7762d0c66d83ab3e7b942d95265f989b4100c5a78cf4b68d4f91802477bfce",
  [unifiedSessionDispatch]: "65e69ca1ad6deb3c41a2cc86da365ec8f6fe1ce32f39e7780ab21f7a6b54d349",
  [coworkSessionDispatch]: "55101df5d0f593dc0c4ff853d3efc6a0607ea7d334cd4beba4dac33aa03c4b87",
  [chatSurfaceGates]: "84ea1f1d70f705950b64d65369d9e11c5a6a078e6ccb64ed3c62ee0ff2c4c6a3",
  [markdownLinks]: "73552d97d38ec015ee6a654f491b0ec5c63f666a1967b110f14853d5fd989557",
  [timelineRenderPlan]: "c1e2b085c04f8d15c6957fad5f30d6e043c299e044d4601e340a5a5da9ce8500",
  [timelineTurnStatus]: "8390bab5f5741bf02d2b5c771c3fe48d852585cbd394d5a488c25f694dfe3480",
  [surfaceGates]: "160b49200e45242b9cb106cbfff8248010e10927b4a7e8e9c450b385f5a75dcd",
};

export const hostApiInputHashes = { ...hostApiOriginalHashes };

export const hostApiRules = [
  {
    file: browserBackdrop,
    name: "theme-the-browser-owned-backdrop",
    before:
      'e.pageBackgroundColor?e.pageBackgroundColor:e.isHtmlPreview||e.activeTabUsesBrowserDefaults?"#ffffff":e.scheme==="dark"?"#131312":"#ffffff"',
    after: 'e.pageBackgroundColor||"var(--cds-surface-1)"',
  },
  {
    file: designOpener,
    name: "open-claudex-design-gallery",
    before:
      'function d(e){let $=J9(6),n=t(),{openBehavior:i,designWindowSupported:a,designAvailable:s}=u();return N5($,0,s,a,e,i,n,t=>{let l=e??(e=>n.push(e)),u=o();if(u==="closed"){l(c(t));return}if(!s||u==="list"){window.open(r(t),"_blank","noopener");return}if(i==="embed"){l(`/desktop-design?${new URLSearchParams({path:t}).toString()}`);return}if(i==="new_window"&&a){window.open(t,"_blank","noopener");return}window.open(r(t),"_blank","noopener")})}',
    after:
      'function d(e){let $=J9(6),n=t();return N5($,0,e,n,0,0,0,t=>{let l=e??(e=>n.push(e));l(c(t))})}',
  },
  {
    file: designGallery,
    name: "remove-standalone-design-promotion",
    before:
      'function lS(){let $=J9(3),e=De(),t=gs();return N2($,0,e,t,()=>{let n=so("design_artifacts_banner",{noRedirect:!0});if(e){t(n);return}window.location.assign(n)})}',
    after: "",
  },
  {
    file: designGallery,
    name: "remove-standalone-design-promotion-action",
    before: "Tr=lS(),Er=me?void 0:Tr,",
    after: "Er=void 0,",
  },
  {
    file: routes,
    name: "import-host-home-greeting-and-lazy",
    before: 'zt as nje}from"./shared-46-COUEDbjK.js";',
    after:
      'zt as nje,ClaudexAnnouncementsHost,ClaudexAnnouncementDot}from"./shared-46-COUEDbjK.js";import {homeGreetingForAccount as claudexHomeGreeting} from "./claudex-host-home-greeting.js";import {hs as __claudexLazy,ss as __claudexSuspense,ws as __claudexUseEffect} from "./vendor-frame-Dj8s_jIO.js";',
  },
  {
    file: routes,
    name: "translate-current-home-time-period",
    before:
      'let v=J1($,0,e)?K1($,0,e,e.formatMessage({defaultMessage:"You’re here!",id:"y1XRP1BJQF"})):$[1],',
    after:
      'let {0:claudexGreetingRoll}=A(Math.random),{0:claudexGreeting}=A(()=>({})),v=n!==null&&(!t?.locale||t.locale===e.locale)?claudexHomeGreeting(claudexGreeting,e.locale,n.getHours(),t?.account,claudexGreetingRoll):"",',
  },
  {
    file: routes,
    name: "wait-for-the-home-account-and-locale",
    before: 'if(n===null){k="";break bb0}',
    after:
      'if(n===null||(!c&&(!t?.account||(t.locale&&t.locale!==e.locale)))){k="";break bb0}',
  },
  {
    file: routes,
    name: "replace-retained-static-home-greeting",
    before: "if(u!==null&&!(l&&!O)){k=u;break bb0}",
    after: "if(u!==null&&!(l&&!O)){k=v;break bb0}",
  },
  {
    file: routes,
    name: "use-timed-greeting-without-a-personalized-feed",
    before: 'n!==null&&t?ymt(t.personalized_greeting,"chat",n)||v:""',
    after: 'n!==null&&t?v:""',
  },
  {
    file: routes,
    name: "keep-announcements-mounted-across-app-routes",
    before: "let y=G1($,8,q(FBe,_,Ozt));",
    after: "let y=G1($,8,N(ClaudexAnnouncementsHost,{children:q(FBe,_,Ozt)}));",
  },
  {
    file: routes,
    name: "show-unread-dot-in-original-frame-account-trigger",
    before:
      '"data-testid":"experiment-frame-user-menu","aria-label":t,className:"draggable-none flex items-center justify-center rounded-full outline-none transition-colors duration-fast hover:opacity-80 focus-visible:shadow-focus",children:n',
    after:
      '"data-testid":"experiment-frame-user-menu","aria-label":t,className:"draggable-none flex items-center justify-center rounded-full outline-none transition-colors duration-fast hover:opacity-80 focus-visible:shadow-focus",children:z(n,N(ClaudexAnnouncementDot,{}))',
  },
  {
    file: routes,
    name: "account-gated-host-routes",
    before: "function uKt(e){",
    after: `const __claudexLazyExport=(load,name)=>{const Inner=__claudexLazy(()=>load().then(m=>({default:m[name]})));return function ClaudexLazyHost(props){return N(__claudexSuspense,{fallback:null,children:N(Inner,props)})}};
const __claudexApiPanel=__claudexLazyExport(()=>import("./claudex-host-api.js"),"HostApiPanel");
function __claudexApiRoute(){const{account,isLoading,refetch}=vl();if(isLoading&&!account)return null;return account?.claudex_api_management===!0?N(__claudexApiPanel,{refreshBootstrap:refetch},account.uuid):N(Sp,{to:"/new",replace:!0})}
const __claudexServiceStatusPanel=__claudexLazyExport(()=>import("./claudex-host-service-status.js"),"HostServiceStatusPanel");
function __claudexServiceStatusRoute(){const{account,isLoading}=vl();if(isLoading&&!account)return null;return account?.claudex_service_status===!0?N(__claudexServiceStatusPanel,{},account.uuid):N(Sp,{to:"/new",replace:!0})}
const __claudexDispatchPanel=__claudexLazyExport(()=>import("./claudex-host-dispatch.js"),"HostDispatchPanel");
function __claudexDispatchRoute(){const{account,isLoading}=vl();if(isLoading&&!account)return null;return account?.claudex_dispatch===!0?N(__claudexDispatchPanel,{accountId:account.uuid,native:account.claudex_dispatch_receiving===!0},account.uuid):N(Sp,{to:hVe(),replace:!0})}
const __claudexChatPage=__claudexLazyExport(()=>s(()=>import("./c65edf914-BDaTTqVv.js"),__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10])),"t");
const __claudexProjectChatRoute=__claudexLazyExport(()=>import("./claudex-host-project-workspace.js"),"ClaudexProjectChatRoute");
const __claudexChatEmbedConfig={hideHeader:!1,chatPageHost:!0,offersOutline:!0};
function __claudexChatRoute(){const{uuid}=hl(),nav=il();if(!uuid)return N(Sp,{to:"/new",replace:!0});const onNavigateAway=(href,replace)=>replace?nav.replace(href):nav.push(href);const unavailable=N(Sp,{to:"/new",replace:!0});return N(__claudexProjectChatRoute,{conversationUuid:uuid,pending:null,children:N(__claudexChatPage,{conversationUuid:uuid,drawer:"here",embedConfig:__claudexChatEmbedConfig,onNavigateAway,unavailable,chatPageOrPopout:!0,servesAppViews:!0,toolSignInMayFinishInApp:!0,pageClientTools:"inherit"})})}
function __claudexDownloadsRoute(){__claudexUseEffect(()=>{if(window.parent!==window){try{window.top.location.assign("/downloads");return}catch{}}window.open("/downloads","_blank","noopener,noreferrer")},[]);return N(Sp,{to:"/new",replace:!0})}
function uKt(e){`,
  },
  {
    file: routes,
    name: "register-host-routes-in-sidebar-route-tree",
    before: 't("chat/$uuid"),t("cowork/agent"),',
    after:
      'Z({getParentRoute:()=>bQ,path:"chat/$uuid",component:__claudexChatRoute,staticData:{titleCarriesUserContent:!0,appNameIsPageH1:!0}}),Z({getParentRoute:()=>bQ,path:"cowork/agent",component:__claudexDispatchRoute}),Z({getParentRoute:()=>bQ,path:"service-api",component:__claudexApiRoute,head:()=>tX({title:"API"}),staticData:{scrollsInPane:!0}}),Z({getParentRoute:()=>bQ,path:"service-status",component:__claudexServiceStatusRoute,head:()=>tX({title:"Service status"}),staticData:{scrollsInPane:!0}}),',
  },
  {
    file: accountMenu,
    name: "account-scoped-announcements-controller-and-entries",
    before: "function sG(e){",
    after: `import {ns as __claudexComponent,us as __claudexCreateContext,hs as __claudexLazy,ss as __claudexSuspense,xs as __claudexUseContext,ws as __claudexUseEffect,Ns as __claudexUseState,Qo as __claudexJsx,$o as __claudexJsxs,Ko as __claudexFragment} from "./vendor-frame-Dj8s_jIO.js";import {Ec as __claudexBadge,dc as __claudexSkeleton,gs as __claudexMenu} from "./shared-frame-Dx_BMxXU.js";
const ClaudexAnnouncementContext=__claudexCreateContext(null);
const ClaudexAnnouncementPanel=__claudexLazy(()=>import("./claudex-host-announcements.js").then(m=>({default:m.HostAnnouncements})));
const ClaudexAnnouncementNotice=__claudexLazy(()=>import("./claudex-host-announcements.js").then(m=>({default:m.HostAnnouncementNotice})));
class ClaudexAnnouncementBoundary extends __claudexComponent{
  constructor(props){super(props);this.state={failed:false};}
  static getDerivedStateFromError(){return{failed:true};}
  componentDidCatch(){}
  componentDidUpdate(prev){if(this.state.failed&&prev.resetKey!==this.props.resetKey)this.setState({failed:false});}
  render(){return this.state.failed?null:this.props.children;}
}
export function ClaudexAnnouncementsHost({children}){
  const{account}=Mn();
  const owner=account?.uuid;
  __claudexUseEffect(()=>{
    if(!owner){
      __claudexBalanceCache={owner:null,value:null};
      globalThis.__claudexBalanceCache=__claudexBalanceCache;
      return;
    }
    if(__claudexBalanceCache.owner!==owner){
      __claudexBalanceCache={owner,value:null};
      globalThis.__claudexBalanceCache=__claudexBalanceCache;
    }
    if(globalThis.__claudexInlineBilling!==true&&typeof globalThis.__claudexReadBalance!=="function")return;
    const controller=new AbortController();
    const prefetch=()=>void __claudexFetchBalance(owner,controller.signal).catch(()=>{});
    prefetch();
    if(typeof window!=="undefined")window.addEventListener("focus",prefetch);
    return()=>{
      controller.abort();
      if(typeof window!=="undefined")window.removeEventListener("focus",prefetch);
    };
  },[owner]);
  return account?.claudex_service_announcements===true
    ?__claudexJsx(ClaudexAnnouncementAccount,{accountId:account.uuid,children},account.uuid)
    :children;
}
function ClaudexAnnouncementAccount({accountId,children}){
  const{locale}=Z();
  const[open,setOpen]=__claudexUseState(false);
  const[unread,setUnread]=__claudexUseState(false);
  const[notice,setNotice]=__claudexUseState(null);
  const zh=locale.toLowerCase().startsWith("zh");
  return __claudexJsxs(ClaudexAnnouncementContext.Provider,{
    value:{setOpen,unread,notice,title:zh?"服务公告":"Service announcements",unreadLabel:zh?"未读公告":"Unread announcements"},
    children:[children,__claudexJsx(ClaudexAnnouncementBoundary,{
      resetKey:accountId,
      children:__claudexJsx(__claudexSuspense,{
        fallback:null,
        children:__claudexJsx(ClaudexAnnouncementPanel,{accountId,open,onOpenChange:setOpen,onUnreadChange:setUnread,onNoticeChange:setNotice}),
      }),
    })],
  });
}
export function ClaudexComposerAnnouncement({className}){
  const{notice}=__claudexUseContext(ClaudexAnnouncementContext)??{};
  return notice?__claudexJsx("div",{
    className,
    children:__claudexJsx(ClaudexAnnouncementBoundary,{
      resetKey:notice.notice?.id,
      children:__claudexJsx(__claudexSuspense,{fallback:null,children:__claudexJsx(ClaudexAnnouncementNotice,notice)}),
    }),
  }):null;
}
export function ClaudexAnnouncementDot(){
  const state=__claudexUseContext(ClaudexAnnouncementContext);
  return state?.unread?__claudexJsxs("span",{
    "data-testid":"service-announcements-unread",
    className:"shrink-0",
    children:[__claudexJsx(__claudexBadge,{dot:true}),__claudexJsx("span",{className:"sr-only",children:state.unreadLabel})],
  }):null;
}
function ClaudexAnnouncementMenuItem(){
  const state=__claudexUseContext(ClaudexAnnouncementContext);
  if(!state)return null;
  return __claudexJsx(__claudexMenu.Item,{
    "data-testid":"user-menu-service-announcements",
    icon:"Scroll",
    onClick:()=>state.setOpen(true),
    trailing:__claudexJsx(ClaudexAnnouncementDot,{}),
    children:state.title,
  });
}
function __claudexDispatchMenuItem(){
  const{account}=Mn();
  const zh=Z().locale.toLowerCase().startsWith("zh");
  return account?.claudex_dispatch===true
    ?__claudexJsx(__claudexMenu.Item,{
        "data-testid":"user-menu-dispatch",
        href:"/cowork/agent",
        icon:"Dispatch",
        children:zh?"远程调度":"Dispatch",
      })
    :null;
}
function sG(e){`,
  },
  {
    file: accountMenu,
    name: "account-menu-balance-item",
    before: "function sG(e){",
    after: `var __claudexBalanceCache={owner:null,value:null};
async function __claudexFetchBalance(owner,signal){
  let value=null;
  if(typeof globalThis.__claudexReadBalance==="function"){
    value=await globalThis.__claudexReadBalance();
  }else if(globalThis.__claudexInlineBilling===true){
    const response=await fetch("/api/__claudex/billing-panel/balance",{
      signal,
      credentials:"same-origin",
      headers:{Accept:"application/json"},
    });
    if(!response.ok)return null;
    const data=await response.json();
    value=data?.balance;
  }
  if(!signal?.aborted&&typeof value==="number"&&Number.isFinite(value)){
    if(__claudexBalanceCache.owner===null||__claudexBalanceCache.owner===owner){
      __claudexBalanceCache={owner,value};
      globalThis.__claudexBalanceCache=__claudexBalanceCache;
    }
    return value;
  }
  return null;
}
function __claudexFormatMenuBalance(value,locale){
  const magnitude=Math.abs(value);
  const tiny=magnitude>0&&magnitude<0.0001;
  const digits=magnitude>=1||value===0?2:tiny?8:4;
  const formatter=new Intl.NumberFormat(locale,{
    style:"currency",
    currency:"USD",
    currencyDisplay:"narrowSymbol",
    minimumFractionDigits:tiny?0:digits,
    maximumFractionDigits:digits,
  });
  if(magnitude>0&&magnitude<1e-8)
    return(value>0?"<":">")+formatter.format(value>0?1e-8:-1e-8);
  return formatter.format(value);
}
function __claudexBalanceMenuItem(){
  const{account}=Mn();
  const{locale}=Z();
  const modal=xl();
  const linkProps=eb("billing",void 0,!0);
  const owner=account?.uuid;
  const supported=Boolean(
    owner&&(globalThis.__claudexInlineBilling===true||typeof globalThis.__claudexReadBalance==="function"),
  );
  const cached=supported&&__claudexBalanceCache.owner===owner?__claudexBalanceCache.value:null;
  const[state,setState]=__claudexUseState(()=>({
    owner,
    status:cached!==null?"ready":supported?"loading":"unavailable",
    value:cached,
  }));
  __claudexUseEffect(()=>{
    if(!supported){
      setState({owner,status:"unavailable",value:null});
      return;
    }
    const warm=__claudexBalanceCache.owner===owner?__claudexBalanceCache.value:null;
    setState({owner,status:warm!==null?"ready":"loading",value:warm});
    const controller=new AbortController();
    const refresh=async()=>{
      try{
        const value=await __claudexFetchBalance(owner,controller.signal);
        if(controller.signal.aborted)return;
        if(value!==null){
          setState({owner,status:"ready",value});
        }else{
          setState((prev)=>prev.owner===owner&&prev.status==="ready"?prev:{owner,status:"unavailable",value:null});
        }
      }catch{
        if(controller.signal.aborted)return;
        setState((prev)=>prev.owner===owner&&prev.status==="ready"?prev:{owner,status:"unavailable",value:null});
      }
    };
    void refresh();
    if(typeof window!=="undefined")window.addEventListener("focus",refresh);
    return()=>{
      controller.abort();
      if(typeof window!=="undefined")window.removeEventListener("focus",refresh);
    };
  },[owner,supported]);
  if(!supported)return null;
  const current=state.owner===owner?state:{owner,status:cached!==null?"ready":"loading",value:cached};
  if(current.status==="unavailable")return null;
  const zh=locale.toLowerCase().startsWith("zh");
  return __claudexJsx(__claudexMenu.Item,{
    "data-testid":"user-menu-balance",
    icon:"CreditCard",
    href:modal?void 0:"/settings/billing",
    ...(modal?linkProps:{}),
    onClick:(event)=>{
      if(modal)jy("user_menu_billing","billing",event);
    },
    trailing:current.status==="ready"&&current.value!==null
      ?__claudexJsx("span",{
          className:"text-footnote text-primary font-medium tabular-nums",
          children:__claudexFormatMenuBalance(current.value,locale),
        })
      :__claudexJsx(__claudexSkeleton,{
          as:"span",
          width:52,
          height:14,
          className:"inline-block align-middle",
        }),
    children:zh?"余额":"Balance",
  });
}
function sG(e){`,
  },
  {
    file: accountMenu,
    name: "place-account-menu-balance-item",
    before: "($[249]=y(b,[Et,Mt,Nt,Pt,",
    after: "($[249]=y(b,[Et,__claudexJsx(__claudexBalanceMenuItem,{}),Mt,Nt,Pt,",
  },
  {
    file: accountMenu,
    name: "show-original-email-header-for-single-account",
    before: 'D=c!==void 0&&c?.list!=="failed",',
    after:
      'D=c!==void 0&&c?.list!=="failed"&&(!__claudexNoVendorSubscription(l)||(c?.accountCount??0)>1),',
  },
  {
    file: accountMenu,
    name: "show-announcements-and-dispatch-in-original-learn-more-menu",
    before: "children:k(Ye,yt,Xe,bt,xt,!1,St)",
    after:
      "children:k(Ye,yt,Xe,bt,xt,!1,St,__claudexJsx(ClaudexAnnouncementMenuItem,{}),__claudexJsx(__claudexDispatchMenuItem,{}))",
  },
  {
    file: accountMenu,
    name: "show-original-unread-dot-in-account-trigger",
    before: "children:k(H,re,ie,ae,oe)",
    after: "children:k(H,re,ie,ae,oe,__claudexJsx(ClaudexAnnouncementDot,{}))",
  },
  {
    file: accountMenu,
    name: "place-service-announcement-in-original-composer-notice-slot",
    before: 'w(OD,{placement:"above-composer",className:Je})',
    after:
      '__claudexJsxs(__claudexFragment,{children:[__claudexJsx(ClaudexComposerAnnouncement,{className:Je?"mb-4 "+Je:"mb-4"}),w(OD,{placement:"above-composer",className:Je})]})',
  },
  {
    file: accountMenu,
    name: "show-original-api-keys-menu-for-claudex-api",
    before: "{consoleAbsoluteUrl:r}=Wt();if(!KW())return null;",
    after:
      "{consoleAbsoluteUrl:r}=Wt(),{account:__claudexApiAccount}=Mn(),__claudexHostApi=__claudexApiAccount?.claudex_api_management===!0;if(!__claudexHostApi&&!KW())return null;",
  },
  {
    file: accountMenu,
    name: "link-original-api-keys-menu-to-claudex-api",
    before:
      'o=`${r}/settings/keys?${J0($,4)?K0($,4,rG("user_menu","api_console")):$[4]}`,',
    after:
      'o=__claudexHostApi?"/service-api":`${r}/settings/keys?${J0($,4)?K0($,4,rG("user_menu","api_console")):$[4]}`,',
  },
  {
    file: accountMenu,
    name: "open-claudex-api-keys-in-the-current-app",
    before:
      '"data-testid":"user-menu-console",icon:"Key",trailing:aG,href:o,target:"_blank",rel:"noopener",',
    after:
      '"data-testid":"user-menu-console",icon:"Key",trailing:o==="/service-api"?void 0:aG,href:o,target:o==="/service-api"?void 0:"_blank",rel:o==="/service-api"?void 0:"noopener",',
  },
  {
    file: cellChart,
    name: "use-explicit-status-colors-in-cell-chart",
    before:
      "classes:x,range:v,noData:l,classOf:e=>S.findLastIndex((t,n)=>p&&n>0?e>t:e>=t),",
    after:
      "classes:e.value?.categories??x,range:v,noData:l,classOf:e.value?.categories?v=>v:e=>S.findLastIndex((t,n)=>p&&n>0?e>t:e>=t),",
  },
  {
    file: cellChart,
    name: "show-metric-text-in-status-cell-tooltips",
    before: "u=G(r.details(),(t,n)=>e.formatValue(n),n);",
    after:
      '__claudexDetails=r.details(),u=__claudexDetails.length&&typeof __claudexDetails[0].text==="string"?{rows:__claudexDetails,tail:" ("+__claudexDetails.map(({label,text})=>[label,text].filter(Boolean).join(" ")).join(", ")+")"}:G(__claudexDetails,(t,n)=>e.formatValue(n),n);',
  },
  {
    file: heatmap,
    name: "expose-original-cell-chart-and-heatmap",
    before: "export{h as ActivityHeatmap};",
    after: "export{h as ActivityHeatmap,c as CellChartContainer,l as Heatmap};",
  },
  {
    file: healthMetricHost,
    name: "expose-original-health-metric",
    before: "export{OO as ManagePortalPageBody}",
    after: "export{OO as ManagePortalPageBody,Mw as HealthMetric}",
  },
  {
    file: sidebar,
    name: "original-service-sidebar-items",
    before: '{id:"flask",href:"/epitaxy/flask",',
    after:
      '{id:"claudex-api",href:"/service-api",icon:"Key",label:"API",ariaLabel:"API",gate:"claudex-api",modes:["chat","cowork","code"]},{id:"claudex-service-status",href:"/service-status",icon:"Activity",label:"Service status",gate:"claudex-service-status",modes:["chat","cowork","code"]},{id:"flask",href:"/epitaxy/flask",',
  },
  {
    file: sidebar,
    name: "translate-service-status-sidebar-label",
    before: "function WR(e,t){",
    after:
      'function WR(e,t){if(e.id==="claudex-service-status"&&t.locale.toLowerCase().startsWith("zh"))return"服务状态";',
  },
  {
    file: sidebar,
    name: "track-service-sidebar-capabilities",
    before: "let $=J9(130),t=Ld(),",
    after:
      "let $=J9(132),t=Ld(),{account:__account}=Tn(),__apiEnabled=__account?.claudex_api_management===!0,__serviceStatusEnabled=__account?.claudex_service_status===!0,",
  },
  {
    file: sidebar,
    name: "invalidate-sidebar-on-service-capabilities-change",
    before: "J4($,8,se,I,A,b)||J1($,12,U.upsellEligible)||",
    after:
      "J1($,130,__apiEnabled)||J1($,131,__serviceStatusEnabled)||J4($,8,se,I,A,b)||J1($,12,U.upsellEligible)||",
  },
  {
    file: sidebar,
    name: "gate-service-sidebar-items",
    before: 'X=new Set(se),_&&X.add("scheduled"),',
    after:
      'X=new Set(se),__apiEnabled&&X.add("claudex-api"),__serviceStatusEnabled&&X.add("claudex-service-status"),_&&X.add("scheduled"),',
  },
  {
    file: sidebar,
    name: "use-claudex-account-for-design-availability",
    before: 're!==null&&X.add("design"),',
    after:
      '(__account?.uuid||globalThis.__claudexOfficialAccountContext?.accountUuid)&&X.add("design"),',
  },
  {
    file: sidebar,
    name: "cache-current-service-sidebar-capabilities",
    before: "K3($,8,se,I,A,b),",
    after: "$[130]=__apiEnabled,$[131]=__serviceStatusEnabled,K3($,8,se,I,A,b),",
  },
  {
    file: sidebar,
    name: "keep-design-sidebar-in-claudex",
    before:
      'if(n.id==="design"&&re!==null&&(r=re.href,g=re.hardNav,_=re.external,v=G.clicked,b=G.shownInline,re.openBehavior==="new_window"?x=t.formatMessage(KR.designNewWindow):re.openBehavior==="browser"&&(x=t.formatMessage(KR.designBrowser))),',
    after: 'if(n.id==="design"&&(v=G.clicked,b=G.shownInline),',
  },
  {
    file: sidebar,
    name: "exclude-design-from-sidebar-promotions",
    before: "O!==null&&n.gate===O&&k!==null&&",
    after: 'n.id!=="design"&&O!==null&&n.gate===O&&k!==null&&',
  },
  {
    file: sidebar,
    name: "show-service-rows-in-sidebar",
    before: 'E=n.hideFromSidebar||n.id===B||W&&i!=="code"&&!w,',
    after:
      'E=n.id!=="claudex-api"&&n.id!=="claudex-service-status"&&(n.hideFromSidebar||n.id===B||W&&i!=="code"&&!w),',
  },
  {
    file: sidebarNavDefaults,
    name: "pin-service-rows-in-default-sidebar-sets",
    before:
      'var vN=["projects","scheduled","cowork-artifacts","artifacts","dispatch","teachers","routines-chorus","code-projects-chorus","code-upsell-chorus","customize"],yN=new Set(vN),bN=[...vN,"artifacts-chorus"],xN=new Set(bN),SN=new Set(["security"]),CN=new Set(["epitaxy-projects","scheduled","epitaxy-apps","customize","site-test","oncall","tidy-pumpkin"]),wN=new Set(["projects","cowork-artifacts","artifacts-chorus","artifacts","scheduled","customize"]),',
    after:
      'var vN=["projects","scheduled","cowork-artifacts","artifacts","claudex-api","claudex-service-status","dispatch","teachers","routines-chorus","code-projects-chorus","code-upsell-chorus","customize"],yN=new Set(vN),bN=[...vN,"artifacts-chorus"],xN=new Set(bN),SN=new Set(["security"]),CN=new Set(["epitaxy-projects","scheduled","epitaxy-apps","claudex-api","claudex-service-status","customize","site-test","oncall","tidy-pumpkin"]),wN=new Set(["projects","cowork-artifacts","artifacts-chorus","artifacts","scheduled","claudex-api","claudex-service-status","customize"]),',
  },
  {
    file: accountMenu,
    name: "show-host-account-name-in-trigger",
    before:
      "g=J3($,2,i?.display_name,f,h)?I3($,2,f,i?.display_name,f,h):$[5],",
    after:
      "g=J3($,2,i?.display_name,f,h)?I3($,2,f||i?.display_name||h,i?.display_name,f,h):$[5],",
  },
  {
    file: accountMenu,
    name: "show-host-account-initials-avatar-in-trigger",
    before: "function eW(){let $=J9(2),e=gy();",
    after:
      'function eW(){let $=J9(2),{account:__acc}=Mn(),e=gy()||__acc?.display_name||__acc?.full_name||__acc?.email_address||"";',
  },
  {
    file: card,
    name: "original-card-title-without-navigation",
    before:
      'F=N4($,7,u,j,M,P,0)||($[11]=n(c.Link,{dir:j,href:u,"aria-current":M,"data-primary":!0,className:N,children:P})),',
    after:
      'F=N4($,7,u,j,M,P,0)||($[11]=u===void 0?n("span",{dir:j,className:"min-w-0 truncate text-body font-medium text-primary",children:P}):n(c.Link,{dir:j,href:u,"aria-current":M,"data-primary":!0,className:N,children:P})),',
  },
  {
    file: chatListQueries,
    name: "restore-infinite-chat-list-query-availability",
    before:
      "let $=J9(39),{limit:t,enabled:n,starred:r,archived:i,searchQuery:a,select:o,notifyOnChangeProps:s,refetchOnMount:c,refetchOnReconnect:l,quiet:u,withBlocked:d}=e,f=u!==void 0&&u,p=d!==void 0&&d,{account:m,activeOrganization:h}=P();vc();",
    after: `let $=J9(39),{limit:t,enabled:n,starred:r,archived:i,searchQuery:a,select:o,notifyOnChangeProps:s,refetchOnMount:c,refetchOnReconnect:l,quiet:u,withBlocked:d}=e,f=u!==void 0&&u,p=d!==void 0&&d,{account:m,activeOrganization:h}=P();let __claudexVc=vc(),__claudexChatListEnabled=!!h&&(!!m?.is_verified||(${boundHost("m")}))&&(n===void 0||n)&&__claudexVc.isAvailable;`,
  },
  {
    file: chatListQueries,
    name: "restore-infinite-chat-list-query-enablement",
    before:
      "O=N5($,28,ee,E,D,te,ne,S,C,w,T,!1,0)||($[38]={queryKey:S,queryFn:C,retry:Ih,initialPageParam:0,getNextPageParam:w,staleTime:T,structuralSharing:dh,enabled:!1,...ee,...E,...D,...te,...ne});return zc(O)",
    after:
      "O=N5($,28,ee,E,D,te,ne,S,C,w,T,__claudexChatListEnabled,0)||($[38]={queryKey:S,queryFn:C,retry:Ih,initialPageParam:0,getNextPageParam:w,staleTime:T,structuralSharing:dh,enabled:__claudexChatListEnabled,...ee,...E,...D,...te,...ne});return zc(O)",
  },
  {
    file: sidebarRecents,
    name: "restore-sidebar-recents-query-enablement",
    before:
      "Rc(),oo();let ee=N2($,0,D,m,0)||($[2]={...Mo,limit:m,archived:D}),j=S&&!E,M=N3($,3,!1,ee,j,0)||($[6]={...ee,enabled:!1,withBlocked:j}),",
    after:
      "Rc(),oo();let __claudexChatEnabled=a!==!1,__claudexStarredEnabled=__claudexChatEnabled&&h&&!D,ee=N2($,0,D,m,0)||($[2]={...Mo,limit:m,archived:D}),j=S&&!E,M=N3($,3,__claudexChatEnabled,ee,j,0)||($[6]={...ee,enabled:__claudexChatEnabled,withBlocked:j}),",
  },
  {
    file: sidebarRecents,
    name: "restore-sidebar-search-query-enablement",
    before: 'let ae=i??"",oe=k&&!1,{data:W,isFetching:se,',
    after: 'let ae=i??"",oe=k&&__claudexChatEnabled,{data:W,isFetching:se,',
  },
  {
    file: sidebarRecents,
    name: "restore-sidebar-starred-query-enablement",
    before:
      "ve=N1($,22,!1,0)||($[23]={...Ro,enabled:!1}),{data:be,isPending:xe,isError:Se,refetch:Ce,isEnabled:we}=Io(ve),{chats:Te,loading:Ee,reread:De}=rO(!1,be),",
    after:
      "ve=N1($,22,__claudexStarredEnabled,0)||($[23]={...Ro,enabled:__claudexStarredEnabled}),{data:be,isPending:xe,isError:Se,refetch:Ce,isEnabled:we}=Io(ve),{chats:Te,loading:Ee,reread:De}=rO(__claudexStarredEnabled,be),",
  },
  {
    file: sidebarRecents,
    name: "restore-sidebar-recents-status-flags",
    before:
      "Bt=N5($,128,!1,F,!1,I,!1,P,!1,h,zt,Ee,K?.hasMore,K?.laterPageIds,xe,k,ue,se,ce,le,W,0)||($[147]=k?{chatHasMore:!1,chatLaterPageIds:null,isChatLoading:se&&!W,isChatFirstPagePending:!1,isChatLoadError:!1,hasChatLoadFailed:!1,chatListEncryptionKeyOff:!1,isStarredChatLoading:!1,isChatSearchPlaceholderData:!1,isChatSearchError:!1}:{chatHasMore:K?.hasMore??!1,chatLaterPageIds:K?.laterPageIds??null,isChatLoading:!1,isChatFirstPagePending:!1,isChatLoadError:!1,hasChatLoadFailed:!1,chatListEncryptionKeyOff:!1,isStarredChatLoading:!1,isChatSearchPlaceholderData:!1,isChatSearchError:!1}),",
    after:
      "Bt=N5($,128,__claudexChatEnabled,F,N,I,z,P,__claudexStarredEnabled,h,zt,Ee,K?.hasMore,K?.laterPageIds,xe,k,ue,se,ce,le,W,0)||($[147]=k?{chatHasMore:!1,chatLaterPageIds:null,isChatLoading:se&&!W,isChatFirstPagePending:!1,isChatLoadError:!1,hasChatLoadFailed:!1,chatListEncryptionKeyOff:!1,isStarredChatLoading:!1,isChatSearchPlaceholderData:le,isChatSearchError:ue&&!ce}:{chatHasMore:K?.hasMore??!1,chatLaterPageIds:K?.laterPageIds??null,isChatLoading:__claudexChatEnabled&&N&&!P,isChatFirstPagePending:__claudexChatEnabled&&N&&!P&&!I,isChatLoadError:__claudexChatEnabled&&I,hasChatLoadFailed:__claudexChatEnabled&&(I||F>0),chatListEncryptionKeyOff:!1,isStarredChatLoading:__claudexStarredEnabled&&(xe||Ee),isChatSearchPlaceholderData:!1,isChatSearchError:!1}),",
  },
  {
    file: routes,
    name: "restore-sidebar-list-warmup-queries",
    before:
      "var vSn=H(function(){let $=J9(9),e=N0($,0,0)||($[0]={...cw,enabled:!1}),t=fw(e),n=N0($,1,0)||($[1]={...gBe,enabled:!1}),r=dBe(n),",
    after:
      "var vSn=H(function(){let $=J9(9),e=N0($,0,0)||($[0]={...cw,enabled:!0}),t=fw(e),n=N0($,1,0)||($[1]={...gBe,enabled:!0}),r=dBe(n),",
  },
  {
    file: codeAutoDefaultModels,
    name: "allow-auto-default-for-all-compatible-code-models",
    before:
      "function i(e){if(!e)return!1;let t=n(e);return!r(e)||/opus-4-6(?!\\d)/.test(t)||/sonnet-4-6(?!\\d)/.test(t)}",
    after: "function i(e){return e?!r(e):!1}",
  },
  {
    file: timeLimitsPage,
    name: "mount-host-wellbeing-time-limits-panel",
    before:
      'import{iy as a}from"./shared-32-E3MluA75.js";var o=a.__built("cai_delightful_candy");function s(){let $=J9(3),a=i(),s=r("cai_delightful_candy");if(a)return N0($,0,0)||($[0]=e(t,{to:"/settings"}));let c=N0($,1,0)||($[1]=e(n,{section:"time-limits"}));return s==="pending"?c:N0($,2,0)||($[2]=e(o,{variant:"time-limits",pending:c,gatedFallback:c}))}',
    after:
      'import{HostTimeLimitsPanel as o}from"./claudex-host-wellbeing.js";function s(){let $=J9(2),a=i();if(a)return N0($,0,0)||($[0]=e(t,{to:"/settings"}));return N0($,1,0)||($[1]=e(o,{}))}',
  },
  {
    file: reflectPage,
    name: "mount-host-wellbeing-reflect-panel",
    before:
      'import{iy as _}from"./shared-32-E3MluA75.js";import{t as v}from"./cbef3b9e7-C6zWS7aU.js";',
    after:
      'import{HostReflectPanel as __claudexHostReflect}from"./claudex-host-wellbeing.js";import{iy as _}from"./shared-32-E3MluA75.js";import{t as v}from"./cbef3b9e7-C6zWS7aU.js";',
  },
  {
    file: reflectPage,
    name: "render-host-wellbeing-reflect-panel",
    before:
      'function w(){let $=J9(5),e=h(),t=g("cardinal"),i=f("cai_delightful_candy"),a=u(l),{isError:o,fetchStatus:c,bootstrapNetworkSettledForOrg:m}=p(),_=G1($,0,r(C,{secretStrings:t===!0}));if(e)return N0($,1,0)||($[1]=r(s,{to:"/settings"}));let v=N0($,2,0)||($[2]=r(d,{section:"reflect"})),y=i==="mountable"&&t===!1;if(i==="unavailable"||y){if(a&&m!==void 0?t===void 0:!o&&c!=="idle")return v;if(y)return N0($,3,0)||($[3]=r(n,{}))}return i==="pending"?v:G1($,4,r(x,{gatedErrorFallback:_,gatedFallback:v,pending:v}))}',
    after:
      'function w(){let $=J9(2),e=h();if(e)return N0($,0,0)||($[0]=r(s,{to:"/settings"}));return N0($,1,0)||($[1]=r(__claudexHostReflect,{}))}',
  },
  {
    file: accountMenu,
    name: "suppress-vendor-cowork-upsell-surface-switcher",
    before:
      'T=ar(),E=lr("claude_cowork_activations","chorus_free_cowork_upsell","modal",Xr)==="redirect"?"redirect":"modal",D=Cv(),O=!C&&!g.loading&&!x&&!D&&!T&&E,k=m||p.status==="blocked_by_entitlement",A=!C&&(x||!!O||!!_||w==="blocked_by_entitlement"),',
    after: `T=ar(),E=lr("claude_cowork_activations","chorus_free_cowork_upsell","modal",Xr)==="redirect"?"redirect":"modal",D=Cv(),__claudexHostAcct=Mn().account,__claudexHostBound=(${boundHost("__claudexHostAcct")}),O=!__claudexHostBound&&!C&&!g.loading&&!x&&!D&&!T&&E,k=m||p.status==="blocked_by_entitlement",A=!C&&(x||!!O||!!_||(!__claudexHostBound&&w==="blocked_by_entitlement")),`,
  },
  {
    file: sidebarNavDefaults,
    name: "suppress-composer-chat-cowork-segmented-switcher",
    before: 'function n3(e,t,n,r){if(t)return{control:"none"};',
    after: 'function n3(e,t,n,r){return{control:"none"};if(t)return{control:"none"};',
  },
  {
    file: sidebarNavDefaults,
    name: "disable-sticky-composer-surface-kind",
    before:
      'function w2(){let e=pn().getItem(y2);return v2(e)?e:null}function T2(e){if(w2()!==e){Gi();try{pn().setItem(y2,e)}catch{return}C2()}}function E2(e){return e==="chat"||e==="cowork"}function D2(e){return`${y2}:project:${e}`}function O2(e){let t=pn().getItem(D2(e));return E2(t)?t:null}function k2(e,t){if(O2(e)!==t){try{pn().setItem(D2(e),t)}catch{return}C2()}}',
    after:
      'function w2(){return null}function T2(e){}function E2(e){return e==="chat"||e==="cowork"}function D2(e){return`${y2}:project:${e}`}function O2(e){return null}function k2(e,t){}',
  },
  {
    file: routes,
    name: "guard-local-session-last-reply-hover-fetch",
    before: 'O=ll("__gb__2945830222",b.node!==null)&&m,j=O&&!v?n:void 0,',
    after: 'O=ll("__gb__2945830222",b.node!==null)&&m,j=O&&!v&&!String(n??"").startsWith("local_")?n:void 0,',
  },
  {
    file: routes,
    name: "use-host-latest-output-file-in-sidebar-hover-card",
    before: "let s=o?n.get(e):void 0,c=(s??void 0)===void 0&&o?a.serverOutput:void 0,",
    after: "let s=o?(n.get(e)??a.claudexFile):void 0,c=(s??void 0)===void 0&&o?a.serverOutput:void 0,",
  },
  {
    file: routes,
    name: "pass-host-latest-output-file-from-chat-row",
    before: "...c===null?{}:{serverOutput:{kind:c,at:a.latest_assistant_output_at??null}},openChat:i,",
    after: "...c===null?{}:{serverOutput:{kind:c,at:a.latest_assistant_output_at??null}},...a.claudex_latest_output?{claudexFile:a.claudex_latest_output}:{},openChat:i,",
  },
  {
    file: routes,
    name: "extract-card-wrapper-in-unified-sidebar-row",
    before:
      'var uhn=H(e=>{let $=J9(168),{session:t,data:n,selected:r,onOpen:i,pinReorder:a,href:o,intentHref:s}=e,c=il(),{Item:l,Dots:u,Menu:d}=oe(nb),f=l===void 0?PM:l,p=u===void 0?UM:u,m=d===void 0?"div":d,',
    after:
      'var uhn=H(e=>{let $=J9(168),{session:t,data:n,selected:r,onOpen:i,pinReorder:a,href:o,intentHref:s}=e,c=il(),{Item:l,Dots:u,Menu:d,Card:__claudexCard}=oe(nb),f=l===void 0?PM:l,p=u===void 0?UM:u,m=d===void 0?"div":d,__claudexCardEl=__claudexCard===void 0?"div":__claudexCard,',
  },
  {
    file: routes,
    name: "read-document-hover-context-in-unified-sidebar-row",
    before: "K=QC(),te=Eb(a!==void 0),q=Vb()?.things,",
    after: "K=QC(),te=Eb(a!==void 0),__claudexDocs=Vb(),q=__claudexDocs?.things,",
  },
  {
    file: routes,
    name: "suppress-inner-error-tooltip-when-no-error",
    before:
      "hasError:!!n.error,errorCategory:n.errorCategory,isArchived:ye,questionWaits:Ce},errorCardTitle:Xe,titleGhosted:U,",
    after:
      "hasError:!!n.error,errorCategory:n.errorCategory,isArchived:ye,questionWaits:Ce},errorCardTitle:Je?Xe:void 0,titleGhosted:U,",
  },
  {
    file: routes,
    name: "unify-sidebar-hover-card-across-all-conversations",
    before:
      'if(Oe){let e=G1($,160,N(m,{"data-task-row":M,children:at})),t=N4($,161,Xe,B,Oe,e,0)||($[165]=N(Iet,{...Oe,shownName:Xe,contextMenuTrigger:e,onOpenChange:B}));return G2($,166,D(O,z(ie,t)))}return G2($,167,D(O,z(ie,at)))}),dhn=Date.now();',
    after:
      'let __claudexHoverRow=__claudexDocs?.documentHoverCard?.(n.sessionId,D(__claudexCardEl,at),F||I||!!n.error,{title:Xe,updatedAt:t.updatedAtMs?new Date(t.updatedAtMs).toISOString():void 0,...n.claudex_latest_output?{claudexFile:n.claudex_latest_output}:{},openChat:e=>{o&&c.push(o),i?.(e)}})??at;if(Oe){let e=N(m,{"data-task-row":M,children:__claudexHoverRow}),t=N(Iet,{...Oe,shownName:Xe,contextMenuTrigger:e,onOpenChange:B});return D(O,z(ie,t))}return D(O,z(ie,__claudexHoverRow))}),dhn=Date.now();',
  },
  {
    file: routes,
    name: "enable-research-in-unified-plus-menu",
    before:
      "function Dbt(){let $=J9(4),{inChat:e}=aF(),t=Xat(),{researchInNewSession:n}=X(zw),r=KT(!t&&e&&n===!0),i=N0($,0,0)||($[0]=N(wbt,{})),a=YP(t&&e,i);",
    after:
      "function Dbt(){let $=J9(4),{inChat:e}=aF(),t=Xat(),{researchInNewSession:n}=X(zw),r=KT(!t&&e&&n===!0),i=N0($,0,0)||($[0]=N(wbt,{})),a=YP(t,i);",
  },
  {
    file: routes,
    name: "enable-web-search-in-unified-plus-menu",
    before:
      "function dxt(){let $=J9(1),{inChat:e}=aF(),t=N0($,0,0)||($[0]=N(uxt,{}));return YP(Uat()&&e,t)}",
    after:
      "function dxt(){let $=J9(1),t=N0($,0,0)||($[0]=N(uxt,{}));return YP(Uat(),t)}",
  },
  {
    file: composerPendingSettings,
    name: "read-native-cowork-search-from-account-preference",
    // Native Cowork writes this account preference and reads it on each send.
    before: 'let s=n?.settings?.enabled_web_search!==!1;return e?!!e?.conversationSettings?.enabled_web_search:',
    after: 'let s=n?.settings?.enabled_web_search!==!1;if(e?.id?.startsWith("local_"))return s;return e?!!e?.conversationSettings?.enabled_web_search:',
  },
  {
    file: composerPlusMenuState,
    name: "allow-research-toggle-in-unified-composer",
    before: "m||p||i?_=!0:a?!g&&!f&&!d?_=!0:!l&&!h&&(v=!0):_=!0;",
    after: "m||i?_=!0:a?!g&&!f&&!d?_=!0:!l&&!h&&(v=!0):_=!0;",
  },
  {
    file: composerPendingSettings,
    name: "read-local-session-research-from-the-composer",
    before: 't=>t.conversation?.conversationSettings?.[e]',
    after: 't=>e==="compass_mode"&&t.conversation?.id?.startsWith("local_")?t.pendingConversationSettings?.compass_mode:t.conversation?.conversationSettings?.[e]',
  },
  {
    file: composerPendingSettings,
    name: "write-local-session-research-to-the-composer",
    before: "let I={...D},L={};if(Object.keys(I)",
    after: 'let I={...D},L={};if(x?.startsWith("local_")&&"compass_mode"in I){r({compass_mode:I.compass_mode});delete I.compass_mode}if(Object.keys(I)',
  },
  {
    file: composerPendingSettings,
    name: "export-composer-store-research-reader",
    before: 'function YS(e){let{conversationId:t="default",',
    after:
      'var __claudexComposerStores=new Map;export function __claudexComposerResearch(e){let t=__claudexComposerStores.get(e)??(typeof e=="string"&&e.startsWith("local_")?__claudexComposerStores.get(e.slice(6)):void 0)??[...__claudexComposerStores.values()].find(t=>t?.getState?.().conversation?.id===e||(typeof e=="string"&&e.startsWith("local_")&&t?.getState?.().conversation?.id===e.slice(6)));return t?.getState?.().pendingConversationSettings?.compass_mode==="advanced"}function YS(e){let{conversationId:t="default",',
  },
  {
    file: composerPendingSettings,
    name: "track-mounted-composer-store-on-register",
    before: "At=()=>{ue=!0,",
    after: "At=()=>{__claudexComposerStores.set(t,U),ue=!0,",
  },
  {
    file: composerPendingSettings,
    name: "untrack-mounted-composer-store-on-unregister",
    before: "Pt=()=>{Ot?.(),",
    after: "Pt=()=>{__claudexComposerStores.get(t)===U&&__claudexComposerStores.delete(t),Ot?.(),",
  },
  {
    file: composerPendingSettings,
    name: "track-persisted-composer-store-instance",
    before: "an=Ge?qe:void 0;return{store:tx(U,",
    after: "an=Ge?qe:void 0;return __claudexComposerStores.set(t,U),{store:tx(U,",
  },
  {
    file: composerPendingSettings,
    name: "track-ephemeral-composer-store-instance",
    before: "let C=Ku()(FS(S)),w=ng(C);return{store:tx(C),",
    after: "let C=Ku()(FS(S)),w=ng(C);return __claudexComposerStores.set(t,C),{store:tx(C),",
  },
  {
    file: composerSubmit,
    name: "read-composer-research-on-reply",
    before: "modelOverride:r.resolvedModel,...a.isAllDictated?",
    after:
      'modelOverride:r.resolvedModel,research:e.store.getState().pendingConversationSettings?.compass_mode==="advanced",...a.isAllDictated?',
  },
  {
    file: composerSubmit,
    name: "read-composer-research-on-new-session",
    before:
      "programUseCaseId:e.store.getState().pendingConversationSettings.program_use_case_id,extendedThinkingEnabled:r.coworkExtendedThinkingEnabled,",
    after:
      'programUseCaseId:e.store.getState().pendingConversationSettings.program_use_case_id,research:e.store.getState().pendingConversationSettings?.compass_mode==="advanced",extendedThinkingEnabled:r.coworkExtendedThinkingEnabled,',
  },
  {
    file: unifiedSessionDispatch,
    name: "import-composer-research-reader-in-session-dispatch",
    before: 'zu as Ih}from"./shared-18-Bt3NXvw5.js"',
    after: 'zu as Ih,__claudexComposerResearch}from"./shared-18-Bt3NXvw5.js"',
  },
  {
    file: unifiedSessionDispatch,
    name: "destructure-composer-research-on-session-create",
    before: "extendedThinkingEnabled:S,programUseCaseId:C,startedFrom:w,files:T,",
    after:
      "extendedThinkingEnabled:S,programUseCaseId:C,research:__claudexResearch,startedFrom:w,files:T,",
  },
  {
    file: unifiedSessionDispatch,
    name: "pass-composer-research-into-session-start",
    before: "extendedThinkingEnabled:S,programUseCaseId:C,startedFrom:w,memoryMode:Ot,",
    after:
      'extendedThinkingEnabled:S,programUseCaseId:C,...(typeof __claudexResearch=="boolean"?{research:__claudexResearch}:{}),startedFrom:w,memoryMode:Ot,',
  },
  {
    file: unifiedSessionDispatch,
    name: "forward-unified-research-into-local-start-ipc",
    before:
      "permissionMode:e.permissionMode,extendedThinkingEnabled:e.extendedThinkingEnabled,systemPrompt:TA(G),",
    after:
      'permissionMode:e.permissionMode,extendedThinkingEnabled:e.extendedThinkingEnabled,...(!e.startAhead&&!e.scheduledTaskId&&!V&&(typeof e.research=="boolean"?e.research:__claudexComposerResearch("chorus-unified-composer"))?{research:!0}:{}),systemPrompt:TA(G),',
  },
  {
    file: coworkSessionDispatch,
    name: "update-recorded-search-and-file-links-in-place",
    before: "if(r.uuid){if(ei.current.has(r.uuid))return;ei.current.add(r.uuid)}",
    after:
      'if(r.uuid){if(ei.current.has(r.uuid)){if(r.claudexOutputLinks===!0||r.claudexSourceItem?.type==="webSearch"||Array.isArray(r.toolUseResult?.queries))E(()=>ce(rows=>rows.map(row=>row.uuid===r.uuid?{...row,...r}:row)));return}ei.current.add(r.uuid)}',
  },
  {
    file: coworkSessionDispatch,
    name: "import-composer-research-reader-in-cowork-followup",
    before: 'zu as ec}from"./shared-18-Bt3NXvw5.js"',
    after: 'zu as ec,__claudexComposerResearch}from"./shared-18-Bt3NXvw5.js"',
  },
  {
    file: officePreviewFallback,
    name: "enable-local-usercontent-office-preview",
    before: "function t(){return e(),!1}",
    after: "function t(){return!e()}",
  },
  {
    file: composerDisclaimer,
    name: "restore-in-chin-composer-disclaimer-slot",
    before: "modePickerHoldable:Fa,children:X===null&&!1}):void 0}",
    after:
      "modePickerHoldable:Fa,children:X===null&&g(H8,{inline:!0,conversationUuid:t,isTemporary:Re,incognitoString:Bt,concealed:Do})}):void 0}",
  },
  {
    file: composerDisclaimer,
    name: "guard-outside-chin-disclaimer-row",
    before:
      'wn===void 0&&!ve&&X===null&&b("div",ss?c("@container pointer-events-auto flex justify-center pb-2 text-caption",!zt&&"bg-page"):"contents",g(H8,{inline:ss,',
    after:
      'wn===void 0&&!ss&&!ve&&X===null&&b("div","contents",g(H8,{inline:!1,',
  },
  {
    file: composerDisclaimer,
    name: "center-concise-inline-disclaimer",
    before:
      'G=f?D==="all"?HL.centred:w?HL.cowork:O&&!k?HL.besideControls:HL.centred:',
    after: "G=f?HL.centred:",
  },
  {
    file: composerDisclaimer,
    name: "omit-inline-disclaimer-second-sentence-and-feedback-button",
    before:
      'u(d,x(g($l,{defaultMessage:"Claudex is AI and can make mistakes.",id:"GjG77Kioid"}),!k&&b("span",c("hidden @[38rem]:inline","group-data-[disclaimer-tight]/chin-trail:!hidden @max-[60rem]:group-data-[short-line]/chin-trail:!hidden"),x(" ",g($l,{defaultMessage:"Please double-check responses.",id:"IRGx9oinXu"})))))}),C&&T&&u(d,x(" ",g(we,{className:"text-inherit",onClick:ee,children:g($l,{defaultMessage:"Give us feedback",id:"aQPexOUJ+Y"})}))))',
    after:
      'g($l,{defaultMessage:"Claudex is AI and can make mistakes.",id:"GjG77Kioid"})}))',
  },
  {
    file: composerChin,
    name: "center-cowork-chin-disclaimer-slot",
    before: "centred:w,lineLeads:O&&C,",
    after: "centred:!0,lineLeads:!1,",
  },
  {
    file: hubRuntimeState,
    name: "mark-omitted-hub-runtime-absent-immediately",
    before: 'var FM=z(()=>({status:"unknown",failureSource:null,bootstrapGaveUp:!1,restarts:0}));',
    after: 'var FM=z(()=>({status:"absent",failureSource:null,bootstrapGaveUp:!1,restarts:0}));',
  },
  {
    file: chunkRecovery,
    name: "allow-claudex-api-queries-in-desktop-bundle",
    before: 'function G0(e){return nn(e)||cs().some(t=>ct(e.replace(/\\?.*/s,""),t))}function q0(){return!1}',
    after: "function G0(){return!0}function q0(){return!0}",
  },
  {
    file: chunkRecovery,
    name: "reload-parent-window-when-framed-chunk-recovery-fires",
    before: 'Vs("recovery"),t===void 0?window.location.reload():',
    after:
      'Vs("recovery"),t===void 0?(()=>{try{window.parent!==window?window.parent.location.reload():window.location.reload()}catch{window.location.reload()}})():',
  },
  {
    file: timelineRenderPlan,
    name: "keep-awaiting-step-after-stopped-streaming-text",
    before:
      'if(!tD(c[l-1]))return c;let u=c[l-1],d=u?.kind==="content"&&u.runAboveWouldCarry?i:{...i,belowCard:!0};return $E([...c.slice(0,l).map(e=>e.kind==="timeline"?{...e,isLastTimeline:!1}:e),d,...c.slice(l)])',
    after:
      'let u=c[l-1],__claudexTailBlocks=u?.kind==="content"?u.segment.blocks:u?.kind==="timeline"?u.contentAfter?.blocks:void 0,__claudexStoppedText=__claudexTailBlocks?.at(-1)?.type==="text"&&__claudexTailBlocks.at(-1)?.stopped===!0;if(!tD(u)&&!__claudexStoppedText)return c;let d=__claudexStoppedText||u?.kind==="content"&&u.runAboveWouldCarry?i:{...i,belowCard:!0};return $E([...c.slice(0,l).map(e=>e.kind==="timeline"?{...e,isLastTimeline:!1}:e),d,...c.slice(l)])',
  },
  {
    file: markdownLinks,
    name: "render-recorded-cowork-deliveries-as-downloads",
    before: "var Fr=e=>{let $=J9(9),",
    after: `import{f_ as deliveryFiles}from"./shared-160-FX4Old8v.js";
    import{wT as useDeliveryToast}from"./shared-1-qLGsD3NA.js";
    import{jd as DeliveryButton}from"./shared-frame-Dx_BMxXU.js";
    function CoworkDeliveryLink({href,title,children}){
      const intl=me(),{addSuccess,addError}=useDeliveryToast();
      async function save(event){
        event.preventDefault();
        try {
          const [,sessionId,,,name]=href.slice("/__claudex/cowork-delivery/".length).split("/").map(decodeURIComponent);
          if(!deliveryFiles?.writeFileDownload||decodeURIComponent(location.pathname.split("/").filter(Boolean).at(-1))!==sessionId)
            throw Error("Invalid Cowork file download.");
          const saved=await deliveryFiles.writeFileDownload(name,href);
          if(!saved)throw Error("The file could not be downloaded.");
          addSuccess(intl.formatMessage({defaultMessage:"Downloaded {filename}",id:"1b9yRcGkrQ"},{filename:saved.split(/[\\\\/]/).pop()}),{
            uniqueKey:"cowork-downloaded:"+saved,
            action:f(DeliveryButton,{size:"sm",onClick:()=>deliveryFiles.showInFolder(saved).catch(error=>addError(error.message,{error})),
              children:intl.formatMessage({defaultMessage:"Show in Folder",id:"qJzHPN7NHs"})})
          });
          return saved;
        } catch(error) {
          const reason=String(error);
          const message=reason.includes("[DELIVERY_TOO_LARGE]")?{defaultMessage:"This file is too large to download.",id:"tf2+y36o6z"}:
            reason.includes("[DELIVERY_UNAVAILABLE]")?{defaultMessage:"This file is no longer available",id:"/pksIeBjv3"}:
            {defaultMessage:"Couldn’t start the download",id:"zaNZ2vE4fg"};
          addError(intl.formatMessage(message),{error,errorContext:{tags:{source:"cowork_reply_file_download"}}});
        }
      }
      return f("a",{className:"cursor-pointer rounded-sm underline underline-offset-2 decoration-current/40 hover:bg-fill-ghost-hover hover:text-primary hover:decoration-current focus-visible:text-primary focus-visible:shadow-focus",href,title,onClick:save,children});
    }
    var Fr=e=>{let $=J9(9),`,
  },
  {
    file: markdownLinks,
    name: "dispatch-cowork-deliveries-before-markdown-navigation",
    before: 'if(n.href!==void 0&&x?.(n.href)){let e=l&&n.href!==""',
    after: 'if(n.href?.startsWith("/__claudex/cowork-delivery/"))return f(CoworkDeliveryLink,{href:n.href,title:n.title,children:T});if(n.href!==void 0&&x?.(n.href)){let e=l&&n.href!==""',
  },
  {
    file: timelineTurnStatus,
    name: "show-completed-file-cards-without-repeating-share-status",
    before: 'return N5($,470,c,ja,Tt,pt,oo,tt,yo,Ce,Ta,Ve,oi,',
    after: `if(To&&!wo&&!Eo&&Gr&&Kr?.length&&oo.length&&
      oo.every(block=>block.type==="tool_use"&&block.name==="SendUserFile"&&
        Kr.some(file=>file.path===block.input?.path)))return oi;
      return N5($,470,c,ja,Tt,pt,oo,tt,yo,Ce,Ta,Ve,oi,`,
  },
  {
    file: timelineTurnStatus,
    name: "keep-turn-status-working-while-awaiting-step",
    before: "working:!U&&!!co||Le||_t||ft,",
    after: "working:!U&&(!!co||pt)||Le||_t||ft,",
  },
  {
    file: timelineTurnStatus,
    name: "settle-turn-status-when-prose-streams-below",
    before: "narrating:!!qa,answering:!Ka&&Qa&&!U,",
    after: "narrating:!1,answering:(!Ka||!!qa)&&Qa&&!U,",
  },
  {
    file: chatSurfaceGates,
    name: "enable-chat-surface-gates-parity",
    before:
      "lC=Object.freeze({cdsAssistantMessageRoot:!0,turnStatusTreatment:!0,turnStatusOwnsSpark:!0,turnContinuesBelowCards:!0,turnStatusShellNoteLabels:!0,webSearchRowsCollapsed:!0,uniformBlockSpacing:!0,compactionBoundaryNotes:!0})",
    after:
      "lC=Object.freeze({cdsAssistantMessageRoot:!0,turnStatusTreatment:!0,turnStatusOwnsSpark:!0,turnContinuesBelowCards:!0,turnStatusShellNoteLabels:!0,narrationTailShownEarly:!0,humanizedToolParams:!0,turnStatusSoleToolCaption:!0,turnStatusActivityMarks:!0,earlierRunKeepsFileCards:!0,textStepsOpenInPlace:!0,stepScreenshotRows:!0,failedSendFooterActions:!0,webSearchRowsCollapsed:!0,uniformBlockSpacing:!0,compactionBoundaryNotes:!0})",
  },
  {
    file: surfaceGates,
    name: "keep-empty-completed-searches-collapsed",
    before: "cellSuppressed:!Vt&&tn,label:De?",
    after:
      'cellSuppressed:!Vt&&tn||c.name==="WebSearch"&&G==="done"&&Array.isArray(A?.content)&&A.content.every(part=>part.type==="text"&&!part.text),label:De?',
  },
  {
    file: surfaceGates,
    name: "enable-narration-tail-shown-early-for-desktop-sessions",
    before:
      "var Yf=Object.freeze({turnStatusTreatment:!0,turnStatusPlanLine:!0,turnStatusShellNoteLabels:!0,webSearchRowsCollapsed:!0,sessionToolApprovalDocked:!0}),Xf=Object.freeze({cdsAssistantMessageRoot:!0,turnStatusTreatment:!0,turnStatusOwnsSpark:!0,turnStatusPlanLine:!0,turnStatusPlanLineFlagGated:!0,turnStatusShellNoteLabels:!0,turnStatusActivityMarks:!0,webSearchRowsCollapsed:!0,uniformBlockSpacing:!0,compactionBoundaryNotes:!0,sessionToolApprovalDocked:!0,turnStatusSessionRowMarks:!0,quietSkillProposalCard:!0,failedSendFooterActions:!0});",
    after:
      "var Yf=Object.freeze({turnStatusTreatment:!0,turnStatusPlanLine:!0,turnStatusShellNoteLabels:!0,turnStatusSoleToolCaption:!0,turnStatusAgentCount:!0,humanizedToolParams:!0,stepScreenshotRows:!0,clientToolAppViews:!0,webSearchRowsCollapsed:!0,narrationTailShownEarly:!0,sessionToolApprovalDocked:!0}),Xf=Object.freeze({cdsAssistantMessageRoot:!0,turnStatusTreatment:!0,turnStatusOwnsSpark:!0,turnContinuesBelowCards:!0,turnStatusPlanLine:!0,turnStatusPlanLineFlagGated:!0,turnStatusShellNoteLabels:!0,turnStatusSoleToolCaption:!0,turnStatusActivityMarks:!0,turnStatusAgentCount:!0,humanizedToolParams:!0,earlierRunKeepsFileCards:!0,textStepsOpenInPlace:!0,stepScreenshotRows:!0,clientToolAppViews:!0,clientToolApprovalDocked:!1,suppressCoworkPitchWidgets:!0,webSearchRowsCollapsed:!0,uniformBlockSpacing:!0,compactionBoundaryNotes:!0,narrationTailShownEarly:!0,sessionToolApprovalDocked:!0,turnStatusSessionRowMarks:!0,quietSkillProposalCard:!0,failedSendFooterActions:!0});",
  },
  {
    file: composerDisclaimer,
    name: "windows-single-row-titlebar-for-unified-sessions",
    before: 'ju=Ss.show,Nu=!wt&&n!=="cowork",Pu=S!==void 0,',
    after: "ju=Ss.show,Nu=!wt,Pu=S!==void 0,",
  },
  {
    file: routes,
    name: "redirect-official-downloads-route-to-claudex-downloads",
    before: 'path:"downloads",component:DUt,',
    after: 'path:"downloads",component:__claudexDownloadsRoute,',
  },
  {
    file: routes,
    name: "redirect-official-download-singular-route-to-claudex-downloads",
    before: '{path:"download",component:JZ("DownloadRoute"),',
    after: '{path:"download",component:__claudexDownloadsRoute,',
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

export function deriveOfficialUiHostApiModule(file, source) {
  if (!Object.hasOwn(hostApiOriginalHashes, file)) return source;
  let output = source;
  for (const { name, before, after } of hostApiRules.filter((rule) => rule.file === file)) {
    if (output.split(before).length !== 2) {
      throw Error("Pinned API management anchor mismatch: " + name);
    }
    output = output.replace(before, () => after);
  }
  return output;
}

export function applyOfficialUiHostApi(directory) {
  directory = fs.realpathSync(directory);
  if (
    directory
      .split(path.sep)
      .some((part) => part === ".restore" || part === "claude-frontend-4.4212.0")
  ) {
    throw Error("Recovered sources are immutable");
  }
  const modules = Object.keys(hostApiOriginalHashes).map((file) => {
    const target = path.join(directory, file);
    const input = fs.readFileSync(target, "utf8");
    const output = deriveOfficialUiHostApiModule(file, input);
    return { file, target, input, output };
  });
  for (const { target, output } of modules) fs.writeFileSync(target, output);
  return {
    revision: hostApiRevision,
    modules: modules.map(({ file, input, output }) => ({
      file,
      originalSha256: hostApiOriginalHashes[file],
      inputSha256: sha(input),
      outputSha256: sha(output),
      rules: hostApiRules.filter((rule) => rule.file === file).map((rule) => rule.name),
    })),
  };
}

const codeComposer = "cc3935490-hPg-T1Ht.js";
const codePage = "cd96f2f13-5LkiueD2.js";
const codeSubmission = "c6b8adeaf-BJMzU8Oz.js";
const codeTransport = "c5da7eb42-DzKBD6rO.js";
const codeStartEvents = "shared-3-BSvr9NdN.js";
const coworkDraft = "shared-45-kbnHPesJ.js";
const sharedConv = "ca2ef848d-DB7vm2Fo.js";
const coworkPage = "c21f11e6d-BJLXUfNG.js";
const miniCowork = "c6eb5f8cf-CiBWqmM9.js";
const coworkSession = "cb1e253a0-TeMXr2JL.js";
const remoteCowork = "shared-25-BAC41CMj.js";

export const restoreCodeSkillChips = `
export function claudexRestoreCodeSkillChips(document, text, references, makeChip) {
  const chips = new Map();
  let marker = "\\uE000";
  while (text.includes(marker)) marker += "\\uE001";
  const marked = references.reduceRight((value, ref, index) => {
    const key = marker + index + "\\uE000";
    chips.set(key, makeChip(text.slice(ref.start + 1, ref.end), ref.name));
    return value.slice(0, ref.start) + key + value.slice(ref.end);
  }, text);
  const parsed = document(marked);
  function restore(node) {
    if (node.type === "text") {
      return node.text.split(new RegExp("(" + marker + "[0-9]+\\uE000)", "u")).flatMap(part =>
        chips.has(part) ? [chips.get(part)] : part ? [{ ...node, text: part }] : []);
    }
    return [{ ...node, ...(node.content && { content: node.content.flatMap(restore) }) }];
  }
  return restore(parsed)[0];
}
`;

export const nativeSkillChunkSpecs = [
  {
    key: "codeComposer",
    defaultFile: codeComposer,
    imports: ["claudexRebaseSkillReferences", "claudexSkillReferences"],
    match: (source) =>
      source.includes("a=Ia(BS(Z,i),i),{shellExposed:o,runsAsShell:s,fileMentions:l}=yw(a.raw,") &&
      source.includes("hostCommandForced:p&&!S,cliCommandForced:m||S,") &&
      source.includes("o=i?za(a,{parseLists:!1}):za(t),"),
  },
  {
    key: "codePage",
    defaultFile: codePage,
    imports: ["claudexRebaseSkillReferences"],
    match: (source) =>
      source.includes("O={ref:n,text:b.text,typedText:b.typedText,") &&
      source.includes("Ft=X===\"\"&&ht.length===0?eAe(Pt):X,") &&
      source.includes("or=qn+Xn(Zn),sr=Cz(sn)?u?.visibleText:void 0,cr="),
  },
  {
    key: "codeSubmission",
    defaultFile: codeSubmission,
    imports: [],
    match: (source) =>
      source.includes("function _m(e,t,n,r,i){if(n!==void 0)return o(void 0,void 0,n);") &&
      source.includes("isOptimisticEcho:!0,message:{role:\"user\",content:c},"),
  },
  {
    key: "codeTransport",
    defaultFile: codeTransport,
    imports: ["claudexRebaseSkillReferences"],
    match: (source) =>
      source.includes("function mV(e,t,...r){let[i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,ee,D,O]=r,") &&
      source.includes("...F&&e===\"user\"&&{sessionMentions:F},") &&
      source.includes("async send(e,n,r,i,a,s,c,l,u,d,f,p,h,_,v,y,b,S,C,w,T,E,ee,D,O,k,te){"),
  },
  {
    key: "codeStartEvents",
    defaultFile: codeStartEvents,
    imports: [],
    match: (source) =>
      source.includes("message:e.message,...!e.filesAheadUuid&&e.fileAttachments?.length?") &&
      source.includes("function L1(e){return e.permissionMode===void 0}"),
  },
  {
    key: "coworkDraft",
    defaultFile: coworkDraft,
    imports: ["claudexRebaseSkillReferences"],
    match: (source) =>
      source.includes("rawPrompt:s,humanTypedText:u,") &&
      source.includes("message:Nt+un,...O?{trailingContentBlocks:O}:{},") &&
      source.includes("de={...te,message:T,sessionId:e.sessionId,"),
  },
  {
    key: "sharedConv",
    defaultFile: sharedConv,
    imports: [],
    match: (source) =>
      source.includes("let{prompt:t,rawPrompt:n,humanTypedText:i,artifactViewContext:a,") &&
      source.includes("X={prompt:t,rawPrompt:n,humanTypedText:i,input_mode:h,artifactViewContext:a,"),
  },
  {
    key: "coworkPage",
    defaultFile: coworkPage,
    imports: ["claudexRebaseSkillReferences"],
    match: (source) =>
      source.includes("composerPress:!0,hasRawPrompt:t.rawPrompt!==void 0,entryClickMarkStartTime:i,") &&
      source.includes("typeCommand:Ty(X,t),"),
  },
  {
    key: "miniCowork",
    defaultFile: miniCowork,
    imports: ["claudexRebaseSkillReferences"],
    match: (source) =>
      source.includes("composerPress:!0,hasRawPrompt:e.rawPrompt!==void 0,entryClickMarkStartTime:t,") &&
      source.includes("typeCommand:dr(n,e),"),
  },
  {
    key: "coworkSession",
    defaultFile: coworkSession,
    imports: [],
    match: (source) =>
      source.includes("async function rC(e,n,r,i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y,b,x,S=Date.now(),C){") &&
      source.includes("issued_by_page:r_,head_seq_at_send:"),
  },
  {
    key: "remoteCowork",
    defaultFile: remoteCowork,
    imports: [],
    match: (source) =>
      source.includes("message:{role:\"user\",content:Ip(t,e.images)},...rp(e.seededSummon,") &&
      source.includes("message:{role:\"user\",content:Ip(r.message,r.images,r.recordingFrames)},") &&
      source.includes("message:{role:\"user\",content:Ip(n.message,n.images)},"),
  },
];

const rule = (key, file, name, before, after, extra = {}) => ({
  key,
  file,
  name,
  before,
  after,
  ...extra,
});

export const nativeSkillRules = [
  // 1. Code composer (cc3935490)
  rule(
    "codeComposer",
    codeComposer,
    "read-and-distinguish-code-skill-chips",
    "a=Ia(BS(Z,i),i),{shellExposed:o,runsAsShell:s,fileMentions:l}=yw(a.raw,{bashMode:i,cliCommandForced:a.cliCommandForced},Gt),",
    'a=Ia(BS(Z,i),i),__claudexReferences=i||e?.machineSend?void 0:claudexSkillReferences(a.json,a.serialized),__claudexFirst=__claudexReferences?.[0],__claudexCodeControl=__claudexFirst?.start===0&&__claudexFirst.kind==="local"&&["compact","review"].includes(__claudexFirst.name),__claudexLeadingSkill=__claudexFirst?.start===0&&!__claudexCodeControl,{shellExposed:o,runsAsShell:s,fileMentions:l}=__claudexLeadingSkill?{}:yw(a.raw,{bashMode:i,cliCommandForced:a.cliCommandForced},Gt),',
  ),
  rule(
    "codeComposer",
    codeComposer,
    "rebase-cleaned-code-skill-spans",
    "x=(i?`! ${_}`:_)+b,",
    "x=(i?`! ${_}`:_)+b,__claudexOutgoingReferences=claudexRebaseSkillReferences(__claudexCodeControl?void 0:__claudexReferences,a.serialized,x),",
  ),
  rule(
    "codeComposer",
    codeComposer,
    "submit-code-skill-chips",
    "hostCommandForced:p&&!S,cliCommandForced:m||S,",
    "hostCommandForced:p&&!S,cliCommandForced:m||S,...(__claudexOutgoingReferences?{skillReferences:__claudexOutgoingReferences}:{}),",
  ),
  rule(
    "codeComposer",
    codeComposer,
    "restore-code-skill-chips-in-editor",
    "o=i?za(a,{parseLists:!1}):za(t),",
    'o=i?za(a,{parseLists:!1}):n?.restored?.skillReferences?.length?claudexRestoreCodeSkillChips(za,t,n.restored.skillReferences,(id,name)=>({type:"skillChip",attrs:{skillId:id,skillDisplayName:name,skillDescription:"",skillArgumentHint:""}})):za(t),',
    { append: restoreCodeSkillChips },
  ),

  // 2. Code page (cd96f2f13) — runs after code-takeback
  rule(
    "codePage",
    codePage,
    "preserve-parked-code-skill-chips",
    "O={ref:n,text:b.text,typedText:b.typedText,",
    "O={ref:n,text:b.text,skillReferences:b.skillReferences,typedText:b.typedText,",
  ),
  rule(
    "codePage",
    codePage,
    "rebase-followup-code-skill-chips",
    'Ft=X===""&&ht.length===0?eAe(Pt):X,',
    'Ft=X===""&&ht.length===0?eAe(Pt):X,__claudexFollowupRefs=claudexRebaseSkillReferences(we?.skillReferences,Ee,Ft),',
  ),
  rule(
    "codePage",
    codePage,
    "park-followup-code-skill-chips",
    "KS.getState().park(q.id,{uuid:e,text:Ft,displayText:ct,",
    "KS.getState().park(q.id,{uuid:e,text:Ft,skillReferences:__claudexFollowupRefs,displayText:ct,",
  ),
  rule(
    "codePage",
    codePage,
    "send-followup-code-skill-chips",
    "un=()=>te({ref:q,text:Ft,typedText:we?.typedText,",
    "un=()=>te({ref:q,text:Ft,skillReferences:__claudexFollowupRefs,typedText:we?.typedText,",
  ),
  rule(
    "codePage",
    codePage,
    "rebase-opening-code-skill-chips",
    "cr=sr!==void 0&&!BM.test(or.trim())?sr(or):or,",
    "cr=sr!==void 0&&!BM.test(or.trim())?sr(or):or,__claudexOpeningRefs=claudexRebaseSkillReferences(vt?.skillReferences,yt,cr),",
  ),
  rule(
    "codePage",
    codePage,
    "send-detached-opening-code-skill-chips",
    "firstMessageFromSession:zr,personSent:vt?.personSent,text:cr,typedText:vt?.typedText,",
    "firstMessageFromSession:zr,personSent:vt?.personSent,text:cr,skillReferences:__claudexOpeningRefs,typedText:vt?.typedText,",
  ),
  rule(
    "codePage",
    codePage,
    "send-opening-code-skill-chips",
    "wordsPostedByCaller:vt?.starter?.wordsPostedByCaller,text:cr,typedText:vt?.typedText,",
    "wordsPostedByCaller:vt?.starter?.wordsPostedByCaller,text:cr,skillReferences:__claudexOpeningRefs,typedText:vt?.typedText,",
  ),
  rule(
    "codePage",
    codePage,
    "receive-local-opening-code-skill-chips",
    "text:u,firstMessageFromSession:d,typedText:f,",
    "text:u,skillReferences:__claudexSkillRefs,firstMessageFromSession:d,typedText:f,",
  ),
  rule(
    "codePage",
    codePage,
    "send-local-opening-code-skill-chips",
    "message:u,typedText:f,",
    "message:u,...(__claudexSkillRefs?{skillReferences:__claudexSkillRefs}:{}),typedText:f,",
  ),
  rule(
    "codePage",
    codePage,
    "receive-cloud-opening-code-skill-chips-aqe",
    "async function aqe(e,{warmCloud:n,text:r,",
    "async function aqe(e,{warmCloud:n,text:r,skillReferences:__claudexSkillRefs,",
  ),
  rule(
    "codePage",
    codePage,
    "send-cloud-opening-code-skill-chips-aqe",
    "initialMessage:V,fileAttachments:s,",
    "initialMessage:V,skillReferences:claudexRebaseSkillReferences(__claudexSkillRefs,r,V?.message?.content),fileAttachments:s,",
  ),
  rule(
    "codePage",
    codePage,
    "receive-pool-opening-code-skill-chips-fqe",
    "async function fqe(e,{text:t,",
    "async function fqe(e,{text:t,skillReferences:__claudexSkillRefs,",
  ),
  rule(
    "codePage",
    codePage,
    "send-pool-opening-code-skill-chips-fqe",
    "initialMessage:D,fileAttachments:i,model:e.model,",
    "initialMessage:D,skillReferences:claudexRebaseSkillReferences(__claudexSkillRefs,t,D?.message?.content),fileAttachments:i,model:e.model,",
  ),
  rule(
    "codePage",
    codePage,
    "receive-cloud-opening-code-skill-chips-create",
    "let{initialMessage:i,fileAttachments:o,",
    "let{initialMessage:i,skillReferences:__claudexSkillRefs,fileAttachments:o,",
  ),
  rule(
    "codePage",
    codePage,
    "pass-cloud-opening-code-skill-chips-create",
    "message:wTe(i.message,k.ahead),fileAttachments:o,",
    "message:wTe(i.message,k.ahead),skillReferences:claudexRebaseSkillReferences(__claudexSkillRefs,i.message.content,wTe(i.message,k.ahead).content),fileAttachments:o,",
  ),
  rule(
    "codePage",
    codePage,
    "restore-confirmed-queued-code-skill-chips",
    "if(ma){let t=ai();if(Cs(e.id),Al()===D&&C(),b.length>0&&(Nc(b,D),t&&Uo.current)){let t=!Uo.current.isBlank();Dc(b,D);",
    "if(ma){let t=ai();const __claudexRestored=e.claudexSkillSelection,__claudexRestoredRefs=claudexRebaseSkillReferences(__claudexRestored?.references,__claudexRestored?.text,b);if(Cs(e.id),Al()===D&&C(),b.length>0&&(Nc(b,D),t&&Uo.current)){let t=!Uo.current.isBlank();Dc(b,D);if(__claudexRestoredRefs?.length){const __claudexDraft=Uo.current.getText();Uo.current.setText(__claudexDraft,{restored:{typedText:void 0,skillReferences:claudexRebaseSkillReferences(__claudexRestoredRefs,b,__claudexDraft)}});}",
  ),
  rule(
    "codePage",
    codePage,
    "restore-queued-code-skill-chips",
    "l.setText(m===null?b:__claudexCodeTakebackText(b,m,J?.id,!!c.beforeClear),{restored:{typedText:void 0,bashMode:S,pastes:t}})",
    "l.setText(m===null?b:__claudexCodeTakebackText(b,m,J?.id,!!c.beforeClear),{restored:{typedText:void 0,bashMode:S,pastes:t,skillReferences:claudexRebaseSkillReferences(e.claudexSkillSelection?.references,e.claudexSkillSelection?.text,m===null?b:__claudexCodeTakebackText(b,m,J?.id,!!c.beforeClear))}})",
  ),
  rule(
    "codePage",
    codePage,
    "restore-parked-code-skill-chips",
    "s.setText(f===null?g:__claudexCodeTakebackText(g,f,J?.id),{restored:{typedText:void 0,pastes:_}})",
    "s.setText(f===null?g:__claudexCodeTakebackText(g,f,J?.id),{restored:{typedText:void 0,pastes:_,skillReferences:claudexRebaseSkillReferences(o.skillReferences,o.text,f===null?g:__claudexCodeTakebackText(g,f,J?.id))}})",
  ),

  // 3. Code submission (c6b8adeaf)
  rule(
    "codeSubmission",
    codeSubmission,
    "pass-code-skill-chips-to-transport",
    "..._m((t.composerRetryNudge??(!t.limitContinue&&t.retryNudge))===!0,t.ultrathinkTyped,t.appMessageTurn,t.eagerCookie,t.pluginInstallTyped)",
    "..._m((t.composerRetryNudge??(!t.limitContinue&&t.retryNudge))===!0,t.ultrathinkTyped,t.appMessageTurn,t.eagerCookie,t.pluginInstallTyped,t.skillReferences)",
  ),
  rule(
    "codeSubmission",
    codeSubmission,
    "preserve-positional-skill-chips-in-_m",
    "function _m(e,t,n,r,i){if(n!==void 0)return o(void 0,void 0,n);let a=e?!0:void 0;return i?o(a,t,void 0,r,!0):r?o(a,t,void 0,!0):t?o(a,!0):a?[!0]:[]}",
    "function _m(e,t,n,r,i,claudexRefs){let a=e?!0:void 0;if(claudexRefs)return[a,t,n,r,i,claudexRefs];if(n!==void 0)return o(void 0,void 0,n);return i?o(a,t,void 0,r,!0):r?o(a,t,void 0,!0):t?o(a,!0):a?[!0]:[]}",
  ),
  rule(
    "codeSubmission",
    codeSubmission,
    "preserve-skill-chips-in-optimistic-code-row",
    "t&&!$p()?e.seededSummon&&!0:e.seededSummon)}function rm(e,t,n,r,i,a,o,s){",
    "t&&!$p()?e.seededSummon&&!0:e.seededSummon,e.skillReferences)}function rm(e,t,n,r,i,a,o,s,skillReferences){",
  ),
  rule(
    "codeSubmission",
    codeSubmission,
    "carry-optimistic-code-skill-selection",
    'isOptimisticEcho:!0,message:{role:"user",content:c},',
    'isOptimisticEcho:!0,message:{role:"user",content:c},...(skillReferences?.length?{claudexSkillSelection:{text:t,references:skillReferences}}:{}),',
  ),

  // 4. Code transcript + local/remote transport (c5da7eb42)
  rule(
    "codeTransport",
    codeTransport,
    "attach-queued-code-skill-chips-to-transcript-entry",
    '...F&&e==="user"&&{sessionMentions:F},',
    '...F&&e==="user"&&{sessionMentions:F},...e==="user"&&re?.type==="user"&&re.claudexSkillSelection&&{claudexSkillSelection:re.claudexSkillSelection},',
  ),
  rule(
    "codeTransport",
    codeTransport,
    "receive-local-code-skill-chips",
    "function mV(e,t,...r){let[i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,ee,D,O]=r,",
    "function mV(e,t,...r){let[i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,ee,D,O,__claudexPluginInstall,__claudexReferences]=r,",
  ),
  rule(
    "codeTransport",
    codeTransport,
    "pass-code-skill-chips-to-preload",
    "N=C||S||t||w||E||O||M?[{",
    "N=C||S||t||w||E||O||M||__claudexReferences?[{...(__claudexReferences?{skillReferences:__claudexReferences}:{}),",
  ),
  rule(
    "codeTransport",
    codeTransport,
    "receive-cloud-followup-code-skill-chips",
    "async send(e,n,r,i,a,s,c,l,u,d,f,p,h,_,v,y,b,S,C,w,T,E,ee,D,O,k,te){",
    "async send(e,n,r,i,a,s,c,l,u,d,f,p,h,_,v,y,b,S,C,w,T,E,ee,D,O,k,te,__claudexReferences){",
  ),
  rule(
    "codeTransport",
    codeTransport,
    "send-cloud-followup-code-skill-event",
    'message:{role:"user",content:ae,...d&&d.length>0?{mentions:d}:{}},',
    'message:{role:"user",content:ae,...d&&d.length>0?{mentions:d}:{}},...(__claudexReferences?{skill_references:claudexRebaseSkillReferences(__claudexReferences,n,ne)}:{}),',
  ),

  // 5. Cloud opening event builder (shared-3)
  rule(
    "codeStartEvents",
    codeStartEvents,
    "send-cloud-opening-code-skill-event",
    "message:e.message,...!e.filesAheadUuid",
    "message:e.message,...(e.skillReferences?{skill_references:e.skillReferences}:{}),...!e.filesAheadUuid",
  ),

  // 6. Cowork draft + local & remote opening start (shared-45)
  rule(
    "coworkDraft",
    coworkDraft,
    "receive-opening-cowork-skill-chips",
    "rawPrompt:s,humanTypedText:u,",
    "rawPrompt:s,skillReferences:__claudexReferences,humanTypedText:u,",
  ),
  rule(
    "coworkDraft",
    coworkDraft,
    "pass-opening-cowork-skill-chips",
    "message:Nt+un,...O?{trailingContentBlocks:O}:{},",
    "message:Nt+un,skillReferences:claudexRebaseSkillReferences(__claudexReferences,t,Nt),...O?{trailingContentBlocks:O}:{},",
  ),
  rule(
    "coworkDraft",
    coworkDraft,
    "send-local-opening-cowork-skill-chips",
    "de={...te,message:T,sessionId:e.sessionId,",
    "de={...te,message:T,...(e.skillReferences?{skillReferences:e.skillReferences}:{}),sessionId:e.sessionId,",
  ),
  rule(
    "coworkDraft",
    coworkDraft,
    "send-remote-opening-cowork-skill-chips",
    "let Mt={message:ut,...e.syntheticMessage||e.seededSummon?",
    "let Mt={message:ut,...(e.skillReferences?{skillReferences:e.skillReferences}:{}),...e.syntheticMessage||e.seededSummon?",
  ),

  // 7. Shared conversation submit relay (ca2ef848d)
  rule(
    "sharedConv",
    sharedConv,
    "receive-cowork-refs-in-shared-conversation",
    "let{prompt:t,rawPrompt:n,humanTypedText:i,artifactViewContext:a,",
    "let{prompt:t,rawPrompt:n,humanTypedText:i,skillReferences:__claudexSkillRefs,artifactViewContext:a,",
  ),
  rule(
    "sharedConv",
    sharedConv,
    "pass-cowork-refs-from-shared-conversation",
    "X={prompt:t,rawPrompt:n,humanTypedText:i,input_mode:h,artifactViewContext:a,",
    "X={prompt:t,rawPrompt:n,humanTypedText:i,skillReferences:__claudexSkillRefs,input_mode:h,artifactViewContext:a,",
  ),

  // 8. Cowork page & mini cowork followup rebase (c21f11e6d, c6eb5f8cf)
  rule(
    "coworkPage",
    coworkPage,
    "rebase-cowork-skill-chips-for-followup",
    "composerPress:!0,hasRawPrompt:t.rawPrompt!==void 0,entryClickMarkStartTime:i,",
    "composerPress:!0,skillReferences:claudexRebaseSkillReferences(t.skillReferences,t.prompt,b),hasRawPrompt:t.rawPrompt!==void 0,entryClickMarkStartTime:i,",
  ),
  rule(
    "miniCowork",
    miniCowork,
    "rebase-mini-cowork-skill-chips-for-followup",
    "composerPress:!0,hasRawPrompt:e.rawPrompt!==void 0,entryClickMarkStartTime:t,",
    "composerPress:!0,skillReferences:claudexRebaseSkillReferences(e.skillReferences,e.prompt,l),hasRawPrompt:e.rawPrompt!==void 0,entryClickMarkStartTime:t,",
  ),

  // 9. Cowork session local & cloud followup (cb1e253a0)
  rule(
    "coworkSession",
    coworkSession,
    "send-local-followup-cowork-marks",
    'typeof c?.seededSummon=="string"?c.seededSummon:void 0,i||c?.userDeclaredUrls||_!==void 0?{...i,declaredUrls:c?.userDeclaredUrls,..._!==void 0&&{typeCommand:_}}:void 0,',
    'typeof c?.seededSummon=="string"?c.seededSummon:void 0,{...i,research:typeof c?.research=="boolean"?c.research:__claudexComposerResearch(n),declaredUrls:c?.userDeclaredUrls,..._!==void 0&&{typeCommand:_},...c?.skillReferences&&{skillReferences:c.skillReferences}},',
  ),
  rule(
    "coworkSession",
    coworkSession,
    "preserve-failed-local-cowork-skill-chips",
    "let r={...Ur(e,n,g),...Oc(c?.seededSummon&&(!rn||c.seededSummon),c?.syntheticMessage===!0),",
    "let r={...Ur(e,n,g),...(c?.skillReferences?{skill_references:c.skillReferences}:{}),...Oc(c?.seededSummon&&(!rn||c.seededSummon),c?.syntheticMessage===!0),",
  ),
  rule(
    "coworkSession",
    coworkSession,
    "preserve-failed-cloud-cowork-skill-chips",
    "issued_by_page:r_,head_seq_at_send:",
    "...(s?.skillReferences?{skill_references:s.skillReferences}:{}),issued_by_page:r_,head_seq_at_send:",
  ),
  rule(
    "coworkSession",
    coworkSession,
    "retry-cowork-skill-chips",
    "...e.is_resend&&{isResend:!0}",
    "...e.is_resend&&{isResend:!0},...(e.skill_references?{skillReferences:e.skill_references}:{})",
  ),
  rule(
    "coworkSession",
    coworkSession,
    "send-cloud-followup-cowork-skill-chips",
    "if(await A.current.submitMessage(_,{images:",
    "if(await A.current.submitMessage(_,{skillReferences:s?.skillReferences,images:",
  ),
  rule(
    "coworkSession",
    coworkSession,
    "pass-cloud-followup-cowork-skill-chips",
    "Se,void 0,void 0,i)).catch(e=>({error:e})),",
    "Se,void 0,void 0,i,void 0,n?.skillReferences)).catch(e=>({error:e})),",
  ),
  rule(
    "coworkSession",
    coworkSession,
    "receive-cloud-followup-cowork-skill-chips",
    "async function rC(e,n,r,i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y,b,x,S=Date.now(),C){",
    "async function rC(e,n,r,i,a,o,s,c,l,u,d,f,p,m,h,g,_,v,y,b,x,S=Date.now(),C,__claudexReferences){",
  ),
  rule(
    "coworkSession",
    coworkSession,
    "send-cloud-followup-cowork-skill-event",
    'message:{role:"user",content:l&&l.length>0?l:al(r,o)},',
    'message:{role:"user",content:l&&l.length>0?l:al(r,o)},...(__claudexReferences?{skill_references:__claudexReferences}:{}),',
  ),

  // 10. Remote cowork opening events (shared-25)
  rule(
    "remoteCowork",
    remoteCowork,
    "send-remote-opening-cowork-skill-event-gB",
    'message:{role:"user",content:Ip(t,e.images)},...rp(e.seededSummon,',
    'message:{role:"user",content:Ip(t,e.images)},...(e.skillReferences?{skill_references:e.skillReferences}:{}),...rp(e.seededSummon,',
  ),
  rule(
    "remoteCowork",
    remoteCowork,
    "send-remote-opening-cowork-skill-event-cold",
    'message:{role:"user",content:Ip(r.message,r.images,r.recordingFrames)},',
    'message:{role:"user",content:Ip(r.message,r.images,r.recordingFrames)},...(r.skillReferences?{skill_references:r.skillReferences}:{}),',
  ),
  rule(
    "remoteCowork",
    remoteCowork,
    "send-remote-opening-cowork-skill-event-warm",
    'message:{role:"user",content:Ip(n.message,n.images)},',
    'message:{role:"user",content:Ip(n.message,n.images)},...(n.skillReferences?{skill_references:n.skillReferences}:{}),',
  ),
];

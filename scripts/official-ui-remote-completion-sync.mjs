import fs from "node:fs";
import path from "node:path";

export const remoteCompletionSyncRevision = "claudex-remote-completion-sync-v2-official-18";

const completionChunk = "c1ed6bbed-DRoypHu1.js";

const completionSpec = {
  label: "remote-completion-sync/chat",
  includes: [
    'Qe("claudeai_completion_status_sidebar")',
    "{completionStatus:Ur}=Cg(n,G),",
    "Sg(n,Ur?.is_pending);let li=ai.isStreaming||oi.isStreaming||tr||!!Ur?.is_pending,",
    "let oo=tr||!!Ur?.is_pending||Di||Qi,",
  ],
};

export const remoteCompletionSyncHookSource = `function claudexUseRemoteCompletionSync(conversationUuid, isPending, statusFetching, localStreaming, openLeafId, refetch) {
  const [state, setState] = l(() => ({
    conversationUuid,
    wasPending: isPending === true,
    wasLocal: !!localStreaming,
    recheckToken: 0,
    settledToken: 0,
    checkedLeafId: null,
  }));
  let next = state;
  if (next.conversationUuid !== conversationUuid) {
    next = {
      conversationUuid,
      wasPending: isPending === true,
      wasLocal: !!localStreaming,
      recheckToken: 0,
      settledToken: 0,
      checkedLeafId: null,
    };
  } else {
    const pendingEnded = next.wasPending && isPending === false && !next.wasLocal && !localStreaming;
    const openLeafSettled = !!openLeafId && isPending === false && !statusFetching && !next.wasLocal && !localStreaming && next.checkedLeafId !== openLeafId;
    const nextWasPending = isPending === true ? true : isPending === false ? false : next.wasPending;
    const nextWasLocal = !!localStreaming;
    if (localStreaming || isPending === true) {
      if (next.wasPending !== nextWasPending || next.wasLocal !== nextWasLocal || next.recheckToken !== next.settledToken) {
        next = { ...next, wasPending: nextWasPending, wasLocal: nextWasLocal, settledToken: next.recheckToken };
      }
    } else if (pendingEnded || openLeafSettled) {
      next = {
        ...next,
        wasPending: false,
        wasLocal: false,
        recheckToken: next.recheckToken + 1,
        checkedLeafId: openLeafId ?? next.checkedLeafId,
      };
    } else if (next.wasPending !== nextWasPending || next.wasLocal !== nextWasLocal) {
      next = {
        ...next,
        wasPending: nextWasPending,
        wasLocal: nextWasLocal,
        checkedLeafId: next.wasLocal && openLeafId ? openLeafId : next.checkedLeafId,
      };
    }
  }
  if (next !== state) setState(next);
  const activeToken = next.recheckToken > next.settledToken ? next.recheckToken : 0;
  y(() => {
    if (!activeToken) return;
    let active = true;
    Promise.resolve(refetch({ cancelRefetch: true }))
      .catch(() => {})
      .finally(() => {
        if (active) {
          setState((cur) =>
            cur.conversationUuid === conversationUuid && cur.settledToken < activeToken
              ? { ...cur, settledToken: activeToken }
              : cur
          );
        }
      });
    return () => { active = false; };
  }, [conversationUuid, activeToken, refetch]);
  const holdInitial = !!openLeafId && statusFetching && !localStreaming;
  return isPending === true || holdInitial || activeToken > 0;
}`;

const rules = [
  {
    name: "expose-completion-status-fetching-and-sync-hook",
    before:
      'function Cg(e,t){let $=J9(12),n=t!==void 0&&t,r=J(),i=Qe("claudeai_completion_status_sidebar"),a=Xi(),o=r??"",s=e??"",c=J2($,0,o,s)?K2($,0,o,s,Kn(o,s)):$[2],l=e!==void 0&&r!==void 0&&i&&!n&&!a.claudeai_completion_status_poll,u=N0($,3,0)||($[3]={noToast:!0}),d=N1($,4,l,0)||($[5]={enabled:l,refetchInterval:wg,retry:!1,meta:u}),{data:f}=xe(c,d),p=tr(),m=N2($,6,e,p,t=>{e!==void 0&&p(e,t)});return N2($,9,f,m,0)||($[11]={completionStatus:f,setCompletionStatus:m})}',
    after:
      remoteCompletionSyncHookSource +
      'function Cg(e,t){let $=J9(12),n=t!==void 0&&t,r=J(),i=Qe("claudeai_completion_status_sidebar"),a=Xi(),o=r??"",s=e??"",c=J2($,0,o,s)?K2($,0,o,s,Kn(o,s)):$[2],l=e!==void 0&&r!==void 0&&i&&!n&&!a.claudeai_completion_status_poll,u=N0($,3,0)||($[3]={noToast:!0}),d=N1($,4,l,0)||($[5]={enabled:l,refetchInterval:wg,staleTime:0,retry:!1,meta:u}),{data:f,isFetching:__claudexStatusFetching}=xe(c,d),p=tr(),m=N2($,6,e,p,t=>{e!==void 0&&p(e,t)});return{completionStatus:f,setCompletionStatus:m,isStatusFetching:__claudexStatusFetching}}',
  },
  {
    name: "read-completion-status-fetching",
    before: "{completionStatus:Ur}=Cg(n,G),",
    after: "{completionStatus:Ur,isStatusFetching:__claudexStatusFetching}=Cg(n,G),",
  },
  {
    name: "sync-tree-when-remote-completion-settles",
    before:
      "Sg(n,Ur?.is_pending);let li=ai.isStreaming||oi.isStreaming||tr||!!Ur?.is_pending,",
    after:
      'Sg(n,Ur?.is_pending);let __claudexOpenLeaf=J?.at(-1),__claudexOpenLeafId=__claudexOpenLeaf?.sender==="assistant"&&!__claudexOpenLeaf?.stop_reason?__claudexOpenLeaf.uuid:null,__claudexRemotePending=claudexUseRemoteCompletionSync(n,Ur?.is_pending,__claudexStatusFetching,ai.isStreaming||oi.isStreaming,__claudexOpenLeafId,ct),li=ai.isStreaming||oi.isStreaming||tr||__claudexRemotePending,',
  },
  {
    name: "hold-composer-while-remote-completion-settles",
    before: "let oo=tr||!!Ur?.is_pending||Di||Qi,",
    after: "let oo=tr||__claudexRemotePending||Di||Qi,",
  },
];

function replaceUnique(source, before, after, label) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) !== -1) {
    throw Error(`Remote completion sync anchor mismatch: ${label}`);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function matchesSpec(source) {
  return completionSpec.includes.every((needle) => source.includes(needle));
}

export function deriveOfficialRemoteCompletionSyncModule(name, source) {
  if (typeof source !== "string") return source;
  if (!matchesSpec(source) && path.basename(name) !== completionChunk) return source;
  let output = source;
  for (const rule of rules) {
    output = replaceUnique(output, rule.before, rule.after, `${path.basename(name)}/${rule.name}`);
  }
  return output;
}

export function applyOfficialRemoteCompletionSync(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const hits = files
      .map((file) => ({ file, source: fs.readFileSync(path.join(dir, file), "utf8") }))
      .filter(({ source }) => matchesSpec(source));
    if (hits.length !== 1) {
      throw Error(`Semantic chunk resolution failed for "${completionSpec.label}": expected 1 match, got ${hits.length}`);
    }
    const output = deriveOfficialRemoteCompletionSyncModule(hits[0].file, hits[0].source);
    fs.writeFileSync(path.join(dir, hits[0].file), output);
    return { revision: remoteCompletionSyncRevision, modules: [{ file: hits[0].file }] };
  }
  const hits = [];
  for (const [file, source] of dirOrIndex.entries()) {
    if (matchesSpec(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(`Semantic chunk resolution failed for "${completionSpec.label}": expected 1 match, got ${hits.length}`);
  }
  const output = deriveOfficialRemoteCompletionSyncModule(hits[0].file, hits[0].source);
  dirOrIndex.set(hits[0].file, output);
  return { revision: remoteCompletionSyncRevision, modules: [{ file: hits[0].file }] };
}

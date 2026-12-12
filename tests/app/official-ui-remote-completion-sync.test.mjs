import assert from "node:assert/strict";
import test from "node:test";
import {
  deriveOfficialRemoteCompletionSyncModule,
  remoteCompletionSyncHookSource,
} from "../../scripts/official-ui-remote-completion-sync.mjs";

function mountRemoteSyncHook() {
  let stateValue;
  let stateInitialized = false;
  let lastDeps;
  let cleanup;
  let pendingEffect;

  let renderStateChanged = false;
  const useState = (initial) => {
    if (!stateInitialized) {
      stateValue = typeof initial === "function" ? initial() : initial;
      stateInitialized = true;
    }
    return [stateValue, (next) => {
      const resolved = typeof next === "function" ? next(stateValue) : next;
      if (!Object.is(resolved, stateValue)) {
        stateValue = resolved;
        renderStateChanged = true;
      }
    }];
  };
  let nextDeps;
  const useEffect = (fn, deps) => {
    const changed = !lastDeps || deps.length !== lastDeps.length || deps.some((d, i) => !Object.is(d, lastDeps[i]));
    if (changed) {
      nextDeps = deps;
      pendingEffect = fn;
    }
  };
  const hook = new Function("l", "y", `${remoteCompletionSyncHookSource}; return claudexUseRemoteCompletionSync;`)(
    useState,
    useEffect,
  );
  const runRenderPasses = (args) => {
    let value;
    for (let pass = 0; pass < 8; pass++) {
      renderStateChanged = false;
      pendingEffect = undefined;
      nextDeps = undefined;
      value = hook(...args);
      if (!renderStateChanged) return value;
    }
    throw new Error("Exceeded synchronous render-phase setState retries");
  };
  return {
    render(args) {
      const value = runRenderPasses(args);
      if (pendingEffect) {
        lastDeps = nextDeps;
        cleanup?.();
        cleanup = pendingEffect();
      }
      return value;
    },
    readValue(args) {
      return runRenderPasses(args);
    },
    flushEffect() {
      if (pendingEffect) {
        lastDeps = nextDeps;
        cleanup?.();
        cleanup = pendingEffect();
      }
    },
    cleanupOnly() {
      cleanup?.();
      cleanup = undefined;
      lastDeps = undefined;
    },
  };
}

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

test("remote completion sync holds open leaf during initial load and refetches with cancelRefetch when is_pending settles", async () => {
  const h = mountRemoteSyncHook();
  let resolveRefetch;
  const refetchCalls = [];
  const refetch = (opts) => {
    refetchCalls.push(opts);
    return new Promise((resolve) => { resolveRefetch = resolve; });
  };

  assert.equal(h.render(["conv-1", undefined, true, false, "leaf-1", refetch]), true);
  assert.equal(refetchCalls.length, 0);

  assert.equal(h.render(["conv-1", true, false, false, "leaf-1", refetch]), true);
  assert.equal(refetchCalls.length, 0);

  assert.equal(h.readValue(["conv-1", false, false, false, "leaf-1", refetch]), true);
  h.flushEffect();
  assert.deepEqual(refetchCalls, [{ cancelRefetch: true }]);

  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);

  resolveRefetch();
  await flushMicrotasks();
  assert.equal(h.render(["conv-1", false, false, false, null, refetch]), false);
});

test("open leaf race (undefined -> false) and true -> undefined -> false both refetch once without looping", async () => {
  const h = mountRemoteSyncHook();
  const resolvers = [];
  const refetch = () => new Promise((resolve) => resolvers.push(resolve));

  assert.equal(h.render(["conv-1", undefined, true, false, "leaf-1", refetch]), true);
  assert.equal(resolvers.length, 0);

  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);
  assert.equal(resolvers.length, 1);

  resolvers.shift()();
  await flushMicrotasks();
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), false);
  assert.equal(resolvers.length, 0);

  assert.equal(h.render(["conv-1", true, false, false, "leaf-1", refetch]), true);
  assert.equal(h.render(["conv-1", undefined, true, false, "leaf-1", refetch]), true);
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);
  assert.equal(resolvers.length, 1);
  resolvers.shift()();
  await flushMicrotasks();
  assert.equal(h.render(["conv-1", false, false, false, null, refetch]), false);
});

test("effect cleanup and re-run while refetch is in flight does not leave settling stuck true", async () => {
  const h = mountRemoteSyncHook();
  const resolvers = [];
  const refetch = () => new Promise((resolve) => resolvers.push(resolve));

  assert.equal(h.render(["conv-1", true, false, false, "leaf-1", refetch]), true);
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);
  assert.equal(resolvers.length, 1);

  h.cleanupOnly();
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);
  assert.equal(resolvers.length, 2);

  resolvers[0]();
  await flushMicrotasks();
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);

  resolvers[1]();
  await flushMicrotasks();
  assert.equal(h.render(["conv-1", false, false, false, null, refetch]), false);
});

test("remote completion sync skips settled chats and local streams and resets cleanly across conversations", async () => {
  const h = mountRemoteSyncHook();
  const resolvers = [];
  const refetch = () => new Promise((resolve) => resolvers.push(resolve));

  assert.equal(h.render(["conv-1", false, false, false, null, refetch]), false);
  assert.equal(h.render(["conv-1", true, false, true, "leaf-1", refetch]), true);
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), false);
  assert.equal(resolvers.length, 0);

  assert.equal(h.render(["conv-1", true, false, false, "leaf-1", refetch]), true);
  assert.equal(h.render(["conv-1", false, false, false, "leaf-1", refetch]), true);
  assert.equal(resolvers.length, 1);

  assert.equal(h.render(["conv-2", false, false, false, null, refetch]), false);
  resolvers.shift()();
  await flushMicrotasks();
  assert.equal(h.render(["conv-2", false, false, false, null, refetch]), false);
});

test("remote completion sync transform applies cleanly to c1ed6bbed anchors with staleTime 0 and isFetching", () => {
  const sample = [
    'function Cg(e,t){let $=J9(12),n=t!==void 0&&t,r=J(),i=Qe("claudeai_completion_status_sidebar"),a=Xi(),o=r??"",s=e??"",c=J2($,0,o,s)?K2($,0,o,s,Kn(o,s)):$[2],l=e!==void 0&&r!==void 0&&i&&!n&&!a.claudeai_completion_status_poll,u=N0($,3,0)||($[3]={noToast:!0}),d=N1($,4,l,0)||($[5]={enabled:l,refetchInterval:wg,retry:!1,meta:u}),{data:f}=xe(c,d),p=tr(),m=N2($,6,e,p,t=>{e!==void 0&&p(e,t)});return N2($,9,f,m,0)||($[11]={completionStatus:f,setCompletionStatus:m})}',
    "let {completionStatus:Ur}=Cg(n,G),x=1;",
    "Sg(n,Ur?.is_pending);let li=ai.isStreaming||oi.isStreaming||tr||!!Ur?.is_pending,y=2;",
    "let oo=tr||!!Ur?.is_pending||Di||Qi,z=3;",
  ].join("\n");
  const out = deriveOfficialRemoteCompletionSyncModule("c1ed6bbed-DRoypHu1.js", sample);
  assert.match(out, /function claudexUseRemoteCompletionSync\(/);
  assert.match(out, /staleTime:0/);
  assert.match(out, /isStatusFetching:__claudexStatusFetching/);
  assert.match(out, /let oo=tr\|\|__claudexRemotePending\|\|Di\|\|Qi,/);
});

import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import {
  registerCodeLimitAutoResume,
  codeLimitAutoResumeFor,
} from "../../electron/engine/code-limit-auto-resume";
import { codeSessionState } from "../../electron/official-ui/native/code-session-state";
import { organizationOf } from "../../electron/official-ui/api/bootstrap";
import type { AdapterContext } from "../../electron/official-ui/api/context";
import type { AppContext } from "../../electron/app/app-context";
import type { AppEvent, PublicAccount } from "../../shared/types";
import type { Engine } from "../../electron/engine/engine";
import { recordCodeLimitRefusal } from "../../electron/engine/engine-status";
import { convertCodeTranscript } from "../../electron/official-ui/native/code-transcript";
import type { GatewayRefusal } from "../../server/sub2api-errors";
import type { Conversation, Turn } from "../../shared/types";

test("only an exact five-hour refusal is preserved after the Code turn settles", () => {
  const turn: Turn = {
    id: "turn",
    status: "failed",
    prompt: "Continue",
    createdAt: 1,
    attachments: [],
    items: [],
  };
  const conversation: Conversation = {
    id: "conversation",
    mode: "code",
    threadId: "thread",
    title: "Sample",
    providerId: "provider",
    model: "model",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [turn],
  };
  let updates = 0;
  const engine = {
    store: { conversations: [conversation] },
    changed: () => {
      updates++;
    },
  } as unknown as Engine;
  const refusal: GatewayRefusal = {
    threadId: "thread",
    turnId: "turn",
    code: "CLAUDEX_USAGE_LIMIT_EXCEEDED",
    status: 429,
    exceeded: true,
    reason: "session",
    invalidKey: false,
    message: "Limit reached",
    resetsAt: 1_800_000_000_000,
    claudex: {
      v: 1,
      reason: "RULE_LIMIT",
      kind: "rule_limit",
      ruleKind: "session",
      window: "5h",
      action: "wait",
      reprovision: false,
      message: "Limit reached",
    },
  };

  recordCodeLimitRefusal.call(engine, { ...refusal, turnId: "other" });
  recordCodeLimitRefusal.call(engine, { ...refusal, threadId: undefined });
  recordCodeLimitRefusal.call(engine, { ...refusal, claudex: undefined });
  assert.equal(updates, 0);
  assert.equal(turn.stopReason, undefined);

  recordCodeLimitRefusal.call(engine, refusal);
  assert.equal(updates, 1);
  assert.equal(turn.stopReason, "usage_limit");
  const hold = turn.usageHold;
  assert.ok(hold);
  assert.deepEqual(hold, {
    resetsAt: refusal.resetsAt,
    window: "five_hour",
    providerId: "provider",
    model: "model",
  });
  hold.continuationId = "continued";
  recordCodeLimitRefusal.call(engine, refusal);
  assert.equal(turn.usageHold?.continuationId, "continued");
  const { rows } = convertCodeTranscript(conversation);
  assert.deepEqual(
    rows.find((row) => row.type === "rate_limit_event")?.rate_limit_info,
    {
      status: "rejected",
      rateLimitType: "five_hour",
      resetsAt: 1_800_000_000,
      utilization: 1,
    },
  );
  assert.equal(
    rows.find((row) => row.isApiErrorMessage)?.api_error_status,
    429,
  );
  assert.match(
    JSON.stringify(rows.find((row) => row.isApiErrorMessage)?.message),
    /hit your usage limit/,
  );
});

const id = "66666666-6666-4666-8666-666666666666";
const session = "local_" + id;
const owner = { id: "alice", name: "Alice", email: "a@example.test" };
const message = () => ({
  sessionId: session,
  uuid: randomUUID(),
  text: "Next step",
  images: [{ mimeType: "image/png", base64: "eA==", filename: "x.png" }],
  pageState: JSON.stringify({
    lane: "live",
    parkedAtMs: 42,
    displayText: "Next step",
  }),
});

function profile(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "code-limit-held-"));
  t.mock.timers.enable({ apis: ["setInterval"] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function boot(
  t: TestContext,
  root: string,
  user = owner,
  patch: Partial<Conversation> = {},
) {
  const conversation: Conversation = {
    id,
    mode: "code",
    title: "Code",
    model: "m",
    providerId: "p",
    cwd: root,
    turns: [],
    pinned: false,
    archived: false,
    updatedAt: 1,
    createdAt: 1,
    ...patch,
  };
  const send = t.mock.fn(async () => {});
  let retire!: () => void;
  let emit!: (event: AppEvent) => void;
  const ctx = {
    activeAccount: user,
    store: { root, conversations: [conversation], write() {} },
    engine: { owns: () => true, ownBusy: () => false, approvals: [], send },
    services: {},
    accountActivationIdentity: {},
    onAccountActivated: (activate: (owner: PublicAccount) => void) =>
      activate(user),
    onAccountDeactivating: (stop: () => void) => {
      retire = stop;
    },
    onEvent: (fn: typeof emit) => {
      emit = fn;
    },
  } as unknown as AppContext;
  registerCodeLimitAutoResume(ctx);
  const quota = codeLimitAutoResumeFor(ctx)!;
  const page = {};
  quota.attend(page);
  return { quota, page, conversation, emit, retire, send };
}

test("a saved limit draft survives restart and is claimed by one Code page at a time", (t) => {
  const root = profile(t);
  const start = boot(t, root);
  const draft = message();
  start.quota.setHeldMaySave(true);
  start.quota.setHeldMessages(start.page, session, [draft, draft]);
  const other = boot(t, root, { ...owner, id: "bob" });
  assert.deepEqual(other.quota.takeHeldMessages(other.page), []);

  const restored = boot(t, root);
  const second = {};
  restored.quota.attend(second);
  assert.ok(restored.quota.hasHeldDraft(session));
  assert.deepEqual(restored.quota.takeHeldMessages(restored.page), [draft]);
  assert.deepEqual(restored.quota.takeHeldMessages(second), []);
  restored.quota.release(restored.page);
  assert.ok(restored.quota.hasHeldDraft(session));
  assert.deepEqual(restored.quota.takeHeldMessages(second), [draft]);
  restored.quota.setHeldMaySave(true);
  restored.quota.setHeldMessages(second, session, []);
  restored.quota.hold(second, []);
  assert.equal(restored.quota.hasHeldDraft(session), false);
  const reopened = boot(t, root);
  assert.deepEqual(reopened.quota.takeHeldMessages(reopened.page), []);
});

test("SSH and WSL sessions restore locally held input without a local engine continuation", (t) => {
  const root = profile(t);
  for (const environment of [
    { kind: "ssh", hostId: "box" },
    { kind: "wsl", distro: "Ubuntu" },
  ] as const) {
    const patch: Partial<Conversation> = {
      environment,
      threadId: "remote",
      turns: [
        {
          id: "remote-turn",
          createdAt: 1,
          status: "failed",
          prompt: "start",
          attachments: [],
          items: [],
          stopReason: "usage_limit",
          usageHold: {
            resetsAt: Date.now() - 120_000,
            window: "five_hour",
            providerId: "p",
            model: "m",
          },
        },
      ],
    };
    const start = boot(t, root, owner, patch);
    const draft = message();
    start.quota.setHeldMaySave(true);
    start.quota.setHeldMessages(start.page, session, [draft]);
    const restored = boot(t, root, owner, patch);
    assert.deepEqual(restored.quota.state().windows, []);
    assert.deepEqual(restored.quota.takeHeldMessages(restored.page), [draft]);
    restored.quota.setHeldMessages(restored.page, session, []);
  }
});

test("Code drafts require retention consent and disappear when consent is withdrawn or the account retires", (t) => {
  const root = profile(t);
  const { quota, page, retire } = boot(t, root);
  const draft = message();
  const reopen = () => {
    const next = boot(t, root);
    return next.quota.takeHeldMessages(next.page);
  };
  quota.setHeldMessages(page, session, [draft]);
  assert.deepEqual(reopen(), []);
  quota.setHeldMaySave(true);
  quota.setHeldMessages(page, session, [draft]);
  quota.setHeldMaySave(false);
  assert.deepEqual(reopen(), []);
  quota.setHeldMaySave(true);
  quota.setHeldMessages(page, session, [draft]);
  retire();
  assert.deepEqual(reopen(), []);
  for (const patch of [
    { incognito: true },
    { archived: true },
    { cloudHosted: true },
    { environment: { kind: "space" as const, spaceId: "cloud" } },
    {
      sessionAuthors: {
        ownerAccountUuid: "other",
        viewerAccountUuid: owner.id,
      },
    },
  ]) {
    const denied = boot(t, root, owner, patch);
    denied.quota.setHeldMaySave(true);
    denied.quota.setHeldMessages(denied.page, session, [draft]);
    assert.deepEqual(reopen(), []);
  }
});

test("restoring limit drafts discards delivered and already queued UUIDs and blocks unattended continuation", (t) => {
  const root = profile(t);
  const start = boot(t, root);
  const [sent, queued, alias, held] = Array.from({ length: 4 }, message);
  start.quota.setHeldMaySave(true);
  start.quota.setHeldMessages(start.page, session, [sent, queued, alias, held]);
  codeSessionState({ stateDirectory: () => root, account: () => owner }).write({
    version: 1,
    queues: [
      [
        id,
        [
          {
            uuid: queued.uuid,
            state: "queued",
            message: queued.text,
            createdAt: 1,
          },
        ],
      ],
    ],
    messageIds: [[id, [["turn:user", alias.uuid]]]],
  });
  const restored = boot(t, root, owner, {
    threadId: "thread",
    turns: [
      {
        id: "turn",
        createdAt: 1,
        status: "failed",
        prompt: "start",
        attachments: [],
        items: [],
        officialCodeEventId: sent.uuid,
        stopReason: "usage_limit",
        usageHold: {
          resetsAt: Date.now() - 120_000,
          window: "five_hour",
          providerId: "p",
          model: "m",
        },
      },
    ],
  });
  restored.quota.arm(session, true);
  assert.equal(restored.send.mock.callCount(), 0);
  assert.deepEqual(restored.quota.takeHeldMessages(restored.page), [held]);
  restored.quota.arm(session, true);
  assert.equal(restored.send.mock.callCount(), 0);
  restored.conversation.archived = true;
  restored.emit({ type: "conversation", conversation: restored.conversation });
  const unarchived = boot(t, root);
  assert.deepEqual(unarchived.quota.takeHeldMessages(unarchived.page), []);
});

test("the official retention decision accepts local Code and respects cache opt-out", (t) => {
  const root = profile(t);
  const ctx = {
    codeLimitAutoResume: boot(t, root).quota,
    account: () => owner,
    stateDirectory: () => root,
    isCurrent: () => true,
    localCall: async () => {},
  } as unknown as AdapterContext;
  const source = fs.readFileSync(
    "build/official-ui/ui/assets/v1/cf16cf8e7-CxvETDoM.js",
    "utf8",
  );
  const decide = (off: boolean) =>
    vm.runInNewContext(
      source.slice(source.indexOf("function r("), source.indexOf("export{")) +
        ";i",
      { e: () => off, n: () => ({ unrestricted: [owner.id] }), t: () => false },
    );
  const auth = { account: owner, activeOrganization: organizationOf(ctx) };
  assert.equal(decide(false)(auth, true).may, true);
  assert.equal(decide(true)(auth, true).may, false);
  assert.equal(
    organizationOf({ ...ctx, readOnly: true })?.data_retention,
    undefined,
  );
  assert.equal(
    organizationOf({ ...ctx, codeLimitAutoResume: undefined })?.data_retention,
    undefined,
  );
});

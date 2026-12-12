import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { webErrorCodes } from "../../shared/web-protocol";
import { encodeWireValue } from "../../shared/web-wire";
import { openPolicy } from "../../shared/client-policy";
import { organizationUuid } from "../../electron/official-ui/api/context";
import { selectorPatchSchema } from "../../electron/official-ui/api/model-selection-preferences";
import { fixtureRoute } from "../../electron/official-ui/api/fixtures";
import { memoryWebstore, useElectronShim } from "./runner-core-support.test";

useElectronShim();

const { CloudStore } = await import("../../runner/src/cloud-store");
const { LinkRequestError } = await import("../../runner/src/control-link");
const { Dispatcher } = await import("../../runner/src/dispatcher");
const { LoopQuota } = await import("../../runner/src/sandbox/quota");
const { officialUiRead } = await import("../../runner/src/official-ui-read");
const { createOfficialCoworkSession } = await import("../../runner/src/official-cowork-creation");
const { reserveOfficialCoworkWarm, claimOfficialCoworkWarm } = await import("../../runner/src/official-cowork-warm");
const { createOfficialCodeSession } = await import("../../runner/src/official-code-creation");
const { CloudEnvironments } = await import("../../electron/cloud/environments");

test("CloudStore reconciles quarantined settings and conversations on link reconnect (welcome)", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-reconcile-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const web = memoryWebstore();
  let dropWrites = false;
  const welcomeListeners = new Set<() => void>();
  const transport = {
    request(op: string, userId: number, body?: unknown) {
      if (dropWrites && (op === "store.settings.put" || op === "store.conversations.put" || op === "store.conversations.get")) {
        return Promise.reject(new LinkRequestError({
          message: "The Claudex service is not reachable. Try again.",
          code: webErrorCodes.runnerUnavailable,
        }));
      }
      return web.request(op, userId, body);
    },
    onWelcome(listener: () => void) {
      welcomeListeners.add(listener);
      return () => welcomeListeners.delete(listener);
    },
  };
  const store = await CloudStore.open({ root, userId: 1, log() {}, transport });
  t.after(() => store.close());

  const conv: any = {
    id: "conv-reconcile-1",
    mode: "cowork",
    title: "Before Drop",
    pinned: false,
    archived: false,
    providerId: "p",
    model: "m",
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  store.conversations.push(conv);
  await store.sync("full");

  // Trigger transient link drop on both settings and conversation mutation
  dropWrites = true;
  await assert.rejects(
    store.persistCodeSettings({ codeBranchPrefix: "team/" }, () => true),
  );
  await assert.rejects(
    store.commitOfficialCodeMutation(conv, { title: "During Drop" }, () => true),
  );
  assert.equal(store.hasUncertainWrites, true);
  // Before reconnect, conversation stays quarantined
  assert.throws(() => store.conversation(conv.id), /Reopen the account/);

  // Link reconnects: fire welcome reconciliation
  dropWrites = false;
  const result = await store.reconcileUncertainWrites();
  assert.equal(result.settings, true);
  assert.deepEqual(result.conversations, [conv.id]);
  assert.equal(store.hasUncertainWrites, false);

  // Subsequent writes succeed without reopening the account
  assert.equal(store.conversation(conv.id).title, "Before Drop");
  assert.equal(await store.persistCodeSettings({ codeBranchPrefix: "team/" }, () => true), true);
  assert.equal(await store.commitOfficialCodeMutation(conv, { title: "After Reconnect" }, () => true), true);
  assert.equal(conv.title, "After Reconnect");
});

test("CloudStore.loadConversation clears row.loaded on transient read error so retries recover", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-load-retry-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const web = memoryWebstore();
  const seed = await CloudStore.open({ root: path.join(root, "seed"), userId: 1, log() {}, transport: web });
  seed.conversations.push({
    id: "conv-retry-1",
    mode: "chat",
    title: "Transient",
    pinned: false,
    archived: false,
    providerId: "p",
    model: "m",
    createdAt: 1,
    updatedAt: 2,
    turns: [{ id: "t1", prompt: "hello", status: "completed", createdAt: 2, attachments: [], items: [] }],
  });
  await seed.sync("full");
  await seed.close();

  let failTurnsOnce = true;
  const transport = {
    request(op: string, userId: number, body?: unknown) {
      if (op === "store.turns.list" && failTurnsOnce) {
        failTurnsOnce = false;
        return Promise.reject(new LinkRequestError({
          message: "Link dropped",
          code: webErrorCodes.runnerUnavailable,
        }));
      }
      return web.request(op, userId, body);
    },
  };
  const store = await CloudStore.openAccount({ root: path.join(root, "live"), userId: 1, log() {}, transport });
  t.after(() => store.close());

  await assert.rejects(store.readConversation("conv-retry-1"), /Link dropped/);
  const recovered = await store.readConversation("conv-retry-1");
  assert.equal(recovered?.id, "conv-retry-1");
  assert.equal(recovered?.turns[0]?.prompt, "hello");
  await store.loadHistory();
  assert.equal(store.conversations.length, 1);
});

test("Dispatcher.stop flushes buffered SSE events BEFORE closing contexts and drain completes promptly", async () => {
  const order: string[] = [];
  let busy = true;
  const ctx: any = {
    userId: 1,
    handlers: new Map([["snapshot", () => ({ ok: true })]]),
    lastActive: 1,
    tabs: 1,
    signedOut: false,
    closed: false,
    closedFlag: false,
    artifactPreviews: { document: () => undefined },
    setAccessToken() {},
    officialSessionIdentity: () => ({}),
    busy: () => busy,
    engineRunning: () => false,
    stopEngine: async () => {},
    close: async () => {
      order.push("ctx.close");
      ctx.closed = true;
    },
    focused() {},
  };
  const d = new Dispatcher({
    runtime: {
      serviceUrl: "http://127.0.0.1:1",
      stateDir: "/nonexistent",
      providerServiceScript: "/nonexistent",
      version: "0",
      codexBinary: () => "/bin/false",
    },
    link: { send: () => true, request: async () => ({}) },
    publish: () => {},
    openUrl: () => {},
    flushAll: () => order.push("flushAll"),
    flush: (id) => order.push(`flush:${id}`),
    forget: (id) => order.push(`forget:${id}`),
    openContext: async () => ctx,
    now: () => 1,
    log: () => {},
  });
  await d.call({
    t: "call",
    id: "c1",
    user: { id: 1, accessToken: "t" },
    method: "snapshot",
    args: [],
    deadlineMs: 1000,
  });
  order.length = 0;

  let drainedAt = 0;
  const started = Date.now();
  const done = new Promise<void>((resolve) => {
    d.drain(() => {
      drainedAt = Date.now();
      resolve();
    }, { admitNew: false });
  });
  // While draining with admitNew: false, new user calls are refused
  const frames: any[] = [];
  d.options.link.send = (f) => (frames.push(f), true);
  await d.call({
    t: "call",
    id: "c2",
    user: { id: 2, accessToken: "t2" },
    method: "snapshot",
    args: [],
    deadlineMs: 1000,
  });
  assert.equal(frames.at(-1)?.error?.code, webErrorCodes.runnerUnavailable);

  // Mark active turn done and verify drain finishes promptly (< 2s, not 60s)
  busy = false;
  await done;
  assert.ok(drainedAt - started < 2000, `drain took ${drainedAt - started}ms`);
  assert.ok(order.indexOf("flushAll") >= 0);
  assert.ok(order.indexOf("flushAll") < order.indexOf("ctx.close"), `expected flushAll before ctx.close, got ${order.join(",")}`);
});

test("PATCH /api/account/settings normalizes ?via=bg and never hijacks unknown keys into 409 appearance lease loop", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "account-settings-route-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const identity = {};
  let persistedCodeSettings: unknown;
  const ctx: any = {
    userId: 1,
    activeAccount: { id: "owner" },
    officialSessionIdentity: () => identity,
    setAccessToken() {},
    reclaimCaches() {},
    settingsChanged() {},
    onEvent: () => () => {},
    appVersion: "test",
    log() {},
    policy: () => openPolicy,
    store: {
      root,
      conversations: [],
      settings: { providers: [], activeProviderId: "", chatFont: "serif", mcpServers: {} },
      async persistCodeSettings(patch: unknown) {
        persistedCodeSettings = patch;
        return true;
      },
    },
  };
  const dispatcher: any = {
    methods: [],
    options: {
      officialUiRoot: path.resolve("build/official-ui"),
      officialUiActions: true,
      officialUiAppearanceSettings: true,
    },
    guard: { modes: ["chat", "code"] },
    context: () => ctx,
    contextFor: async () => ctx,
    now: () => 1,
  };
  const run = (request: object, method = "officialUiAction") =>
    officialUiRead(dispatcher, {
      t: "call",
      id: "1",
      user: { id: 1, accessToken: "tok" },
      method,
      args: encodeWireValue([request]),
    } as any) as Promise<any>;

  const cap = JSON.parse(Buffer.from((await run({
    method: "GET",
    path: "/api/claudex/official-capabilities/version1",
  }, "officialUiRead")).body).toString());

  // ?via=bg works for non-uiAccountPrefs parsers (e.g. codeSettings)
  const codeSettingsRes = await run({
    method: "PATCH",
    path: "/api/account/settings?via=bg",
    contentType: "application/json",
    capabilityLease: cap.activationLease,
    body: Buffer.from(JSON.stringify({ ccr_auto_archive_on_pr_close: true })),
  });
  assert.equal(codeSettingsRes.status, 200, Buffer.from(codeSettingsRes.body).toString());
  assert.deepEqual(persistedCodeSettings, { prAutoArchive: true });

  // Unknown key on PATCH /api/account/settings without appearance lease must NOT return 409
  const unknownRes = await run({
    method: "PATCH",
    path: "/api/account/settings?via=bg",
    contentType: "application/json",
    body: Buffer.from(JSON.stringify({ unknown_18_key: true })),
  });
  assert.notEqual(unknownRes.status, 409, Buffer.from(unknownRes.body).toString());
  assert.equal(unknownRes.status, 400);

  // Appearance (chat_font) works on PATCH /api/account/settings?via=bg (not 501)
  ctx.store.persistAppearancePreference = async () => {};
  ctx.settingsListeners = { emit() {} };
  const appCap = JSON.parse(Buffer.from((await run({
    method: "GET",
    path: "/api/claudex/appearance-capabilities/version1",
  }, "officialUiRead")).body).toString());
  const fontRes = await run({
    method: "PATCH",
    path: "/api/account/settings?via=bg",
    contentType: "application/json",
    capabilityLease: appCap.activationLease,
    body: Buffer.from(JSON.stringify({ chat_font: "sans" })),
  });
  assert.equal(fontRes.status, 200, Buffer.from(fontRes.body).toString());
  assert.equal(ctx.store.settings.chatFont, "sans");

  // Oversized PATCH /api/account/settings?via=bg is rejected with 400 before JSON.parse
  const hugeRes = await run({
    method: "PATCH",
    path: "/api/account/settings?via=bg",
    contentType: "application/json",
    body: Buffer.alloc(128 * 1024, 0x20),
  });
  assert.equal(hugeRes.status, 400);
});

test("CloudStore.reconcileUncertainWrites preserves dirty local turns, guards TOCTOU during turns.list, and keeps unsynced turns on saved.doc === null", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-reconcile-dirty-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const web = memoryWebstore();
  let dropWrites = false;
  let onTurnsList: (() => void) | undefined;
  const transport = {
    request(op: string, userId: number, body?: unknown) {
      if (dropWrites && (op === "store.conversations.put" || op === "store.conversations.get")) {
        return Promise.reject(new LinkRequestError({
          message: "Link dropped",
          code: webErrorCodes.runnerUnavailable,
        }));
      }
      if (op === "store.turns.list" && onTurnsList) {
        const hook = onTurnsList;
        onTurnsList = undefined;
        hook();
      }
      return web.request(op, userId, body);
    },
  };
  const store = await CloudStore.open({ root, userId: 1, log() {}, transport });
  t.after(() => store.close());

  // Case A: completed local turn added while quarantined must NOT be wiped
  const convA: any = {
    id: "conv-dirty-a",
    mode: "cowork",
    title: "Synced Title",
    pinned: false,
    archived: false,
    providerId: "p",
    model: "m",
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  // Case B: idle when reconcile starts, but engine adds a turn mid-flight during store.turns.list
  const convB: any = {
    id: "conv-toctou-b",
    mode: "cowork",
    title: "TOCTOU Title",
    pinned: false,
    archived: false,
    providerId: "p",
    model: "m",
    createdAt: 2,
    updatedAt: 2,
    turns: [],
  };
  // Case C: never persisted to webstore (saved.doc === null) but has unsynced local turn
  const convC: any = {
    id: "conv-unsynced-c",
    mode: "cowork",
    title: "Brand New",
    pinned: false,
    archived: false,
    providerId: "p",
    model: "m",
    createdAt: 3,
    updatedAt: 3,
    turns: [],
  };
  store.conversations.push(convA, convB);
  await store.sync("full");
  store.conversations.push(convC);

  dropWrites = true;
  await assert.rejects(store.commitOfficialCodeMutation(convA, { title: "Lost A" }, () => true));
  await assert.rejects(store.commitOfficialCodeMutation(convB, { title: "Lost B" }, () => true));
  await assert.rejects(store.commitOfficialCodeMutation(convC, { title: "Lost C" }, () => true));

  // Local completed turn finishes on convA and convC before reconnect
  convA.turns.push({ id: "t-local-a", prompt: "keep A", status: "completed", createdAt: 10, attachments: [], items: [] });
  convC.turns.push({ id: "t-local-c", prompt: "keep C", status: "completed", createdAt: 30, attachments: [], items: [] });

  // Simulate engine mutating convB while store.turns.list is in flight
  onTurnsList = () => {
    convB.turns.push({ id: "t-toctou-b", prompt: "keep B", status: "completed", createdAt: 20, attachments: [], items: [] });
  };

  dropWrites = false;
  const reconciled = await store.reconcileUncertainWrites();
  assert.deepEqual(reconciled.conversations.sort(), ["conv-dirty-a", "conv-toctou-b", "conv-unsynced-c"]);
  assert.equal(store.hasUncertainWrites, false);
  await store.settled();

  // All 3 local turns survived reconciliation and flushed to webstore!
  assert.equal(convA.turns.length, 1);
  assert.equal(convA.turns[0].id, "t-local-a");
  assert.equal(convB.turns.length, 1);
  assert.equal(convB.turns[0].id, "t-toctou-b");
  assert.equal(convC.turns.length, 1);
  assert.equal(convC.turns[0].id, "t-local-c");

  const reopened = await CloudStore.open({ root: path.join(root, "reopen"), userId: 1, log() {}, transport: web });
  t.after(() => reopened.close());
  assert.equal(reopened.conversation("conv-dirty-a").turns[0]?.prompt, "keep A");
  assert.equal(reopened.conversation("conv-toctou-b").turns[0]?.prompt, "keep B");
  assert.equal(reopened.conversation("conv-unsynced-c").turns[0]?.prompt, "keep C");
});

test("18.35363.2 Cowork create/warm, routed Code models, selectorPatchSchema, fixtures overage_spend_limits, and quota mkfs cleanup", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p1-fixes-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  // 1. selectorPatchSchema accepts fast_mode, extra_option, and ultracode effort
  assert.equal(selectorPatchSchema.safeParse({ fast_mode: false }).success, true);
  assert.equal(selectorPatchSchema.safeParse({ extra_option: "research" }).success, true);
  const ultra = selectorPatchSchema.safeParse({
    thinking: { type: "effort_and_mode", effort: "ultracode", mode: "auto" },
  });
  assert.equal(ultra.success, true);

  // 2. fixtures.ts handles /overage_spend_limits without trailing slash and private mcp_servers/tools
  let status = 0;
  let bodyText = "";
  const fakeRes: any = {
    writeHead(code: number) { status = code; },
    end(chunk?: unknown) { bodyText = chunk ? String(chunk) : ""; },
  };
  const handled = await fixtureRoute(
    { method: "GET" } as any,
    fakeRes,
    `/api/organizations/${organizationUuid("owner")}/overage_spend_limits`,
  );
  assert.equal(handled, true);
  assert.equal(status, 404);
  const toolsHandled = await fixtureRoute(
    { method: "GET" } as any,
    fakeRes,
    `/v1/environment_providers/private/organizations/${organizationUuid("owner")}/mcp_servers/tools`,
  );
  assert.equal(toolsHandled, true);
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(bodyText), { tools: [] });

  // 3. quota.ts unlinks unformatted .ext4 image when mkfs.ext4 fails
  const imagesDir = path.join(root, "images");
  const mountDir = path.join(root, "profile");
  const quota = new LoopQuota({
    imagesDir,
    owner: { uid: 0, gid: 0 },
    mounts: () => [],
    runner: {
      run(args: string[]) {
        if (args[0] === "mkfs.ext4") throw Error("mkfs failed");
        return "";
      },
    },
  });
  assert.throws(() => quota.prepare(mountDir, 16), /mkfs failed/);
  assert.deepEqual(fs.readdirSync(imagesDir), []);

  // 4. Cowork warm & creation accept omitted model, non-hub surface, and 18.35363.2 fields
  const owner = "owner-18";
  const identity = {};
  const store: any = {
    root,
    projects: [],
    conversations: [],
    settings: {
      activeProviderId: "p",
      providers: [{ id: "p", model: "default-m", models: ["default-m"], routes: [{ id: "r1", models: ["routed-m"] }] }],
      codeEffort: "high",
      mcpServers: {},
    },
    async confirmOfficialCodeEvent() {},
    async confirmConversationMetadata() {},
  };
  const ctx: any = {
    activeAccount: { id: owner },
    store,
    selectedAttachments: new Map(),
    policy: () => openPolicy,
    officialSessionIdentity: () => identity,
    push() {},
  };
  const dispatcher: any = {
    options: {},
    async run(frame: any) {
      if (frame.method === "modelCatalog") return { items: [{ id: "default-m", efforts: ["high"] }] };
      const [input] = (await import("../../shared/web-wire")).decodeWireValue(frame.args) as any[];
      store.conversations.push({
        id: input.newConversationId,
        mode: "cowork",
        environment: { kind: "space" },
        model: input.model,
        coworkPermissionMode: input.coworkPermissionMode,
        turns: [{ prompt: input.text }],
      });
    },
  };
  const frame: any = { user: { tabId: "tab_12345678" } };
  const warmRes = reserveOfficialCoworkWarm(
    frame,
    ctx,
    organizationUuid(owner),
    {
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({
        title: "__warming__",
        surface: "artifact_comment",
        permission_mode: "default",
        opening_permission_mode: "default",
        has_space: true,
        extended_thinking_enabled: true,
        no_target_device: true,
        started_from: "composer",
        session_type: "cowork",
        builtin_servers: {},
        seeded_summon: false,
        seeded_kind: null,
        program_use_case_id: null,
        onboarding_variant: null,
        content_capture: null,
      })),
    },
    () => true,
  )!;
  assert.equal(warmRes.status, 200, Buffer.from(warmRes.body).toString());
  const warmSession = JSON.parse(Buffer.from(warmRes.body).toString()).session;
  assert.equal(warmSession.config.model, "default-m");

  const claimKey = warmSession.id.slice("session_".length);
  const claimRes = await claimOfficialCoworkWarm(
    dispatcher,
    frame,
    ctx,
    claimKey,
    {
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({
        events: [
          {
            payload: {
              type: "control_request",
              request_id: "init-1",
              request: { subtype: "initialize", sdkMcpServers: [], sdkMcpServerManifests: {} },
            },
          },
          {
            payload: {
              type: "user",
              uuid: "a4ff6720-719e-4444-a12b-012c55524ea6",
              message: { role: "user", content: "Hello 18" },
            },
            mentioned_account_ids: [],
          },
        ],
      })),
    },
    () => true,
  );
  assert.equal(claimRes?.status, 200, claimRes ? Buffer.from(claimRes.body).toString() : "undefined");

  // 5. Direct Cowork creation with omitted model & non-hub surface
  const directRes = await createOfficialCoworkSession(
    dispatcher,
    frame,
    ctx,
    organizationUuid(owner),
    {
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({
        message: "Direct 18",
        message_uuid: "b4ff6720-719e-4444-a12b-012c55524ea6",
        surface: "artifact_comment",
        seeded_summon: true,
        seeded_kind: "demo",
        program_use_case_id: "uc-1",
        onboarding_variant: "v1",
        content_capture: false,
      })),
    },
    () => true,
  );
  assert.equal(directRes.status, 200, Buffer.from(directRes.body).toString());

  // 6. Code creation accepts provider.routes-only model
  const env = new CloudEnvironments(root).save({
    name: "Default",
    network: "trusted",
    includeDefaultDomains: true,
    allowedDomains: [],
    variables: "",
    setupScript: "",
  });
  const codeCtx: any = {
    ...ctx,
    stageCodeSession: async () => ({
      cwd: path.join(root, "spaces", "s1", "workspace"),
      environment: { kind: "space", spaceId: "s1" },
      fetch: false,
    }),
    spaceRoot: (id: string) => path.join(root, "spaces", id),
    discardCodeSession() {},
  };
  const codeRes = await createOfficialCodeSession(
    codeCtx,
    {
      codeOrganizationId: organizationUuid(owner),
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({
        environment_id: env.id,
        config: { sources: [], outcomes: [], model: "routed-m" },
        events: [],
      })),
    },
    () => true,
  );
  assert.equal(codeRes.status, 200, Buffer.from(codeRes.body).toString());
  assert.equal(JSON.parse(Buffer.from(codeRes.body).toString()).session.config.model, "routed-m");
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setImmediate as nextTick } from "node:timers/promises";

import { Store } from "../../electron/store/store.ts";
import { recordOutputFiles } from "../../electron/engine/engine-events.ts";
import { RestCompletionTextStream } from "../../electron/official-ui/api/rest-completion-stream.ts";
import { completionBlocks } from "../../electron/official-ui/api/completion-content.ts";
import { openOfficialCompletion } from "../../shared/official-completion-stream.ts";
import { convertCodeTranscript } from "../../electron/official-ui/native/code-transcript.ts";
import { registerExperimentalCoworkSessions } from "../../electron/official-ui/native/cowork-sessions.ts";
import { registerExperimentalCodeSessions } from "../../electron/official-ui/native/code-sessions.ts";
import { createIncognitoRetirement } from "../../electron/app/incognito-retirement.ts";
import { officialCodeSendStart } from "../../electron/engine/code-send-start.ts";
import { route as routeDevice } from "../../runner/src/chat-devices-routing.ts";
import type { AppEvent, Conversation, Turn } from "../../shared/types.ts";

// 1. Verify Store.deleteProjectWithChats (repro-4)
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-repro4-"));
  try {
    const store = new Store(tmpDir);
    const sharedProjectId = "11111111-2222-4333-8444-555555555555";
    const localProject = {
      id: sharedProjectId,
      name: "Local Private Project",
      instructions: "",
      description: "",
      visibility: "private" as const,
      createdAt: 1000,
    };
    store.projects.push(localProject);
    const localChat: Conversation = {
      id: "local-chat-1",
      title: "Local Chat",
      mode: "chat",
      providerId: "default",
      model: "gpt-5.4",
      projectId: sharedProjectId,
      pinned: false,
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
      turns: [],
    };
    const localCode: Conversation = {
      id: "local-code-1",
      title: "Local Code",
      mode: "code",
      providerId: "default",
      model: "gpt-5.4",
      projectId: sharedProjectId,
      pinned: false,
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
      turns: [],
    };
    const orgChat: Conversation = {
      id: "org-chat-1",
      title: "Org Chat",
      mode: "chat",
      providerId: "default",
      model: "gpt-5.4",
      projectId: sharedProjectId,
      projectOrganizationId: "org-999",
      pinned: false,
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
      turns: [],
    };
    const orgCode: Conversation = {
      id: "org-code-1",
      title: "Org Code",
      mode: "code",
      providerId: "default",
      model: "gpt-5.4",
      projectId: sharedProjectId,
      projectOrganizationId: "org-999",
      pinned: false,
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
      turns: [],
    };
    store.conversations.push(localChat, localCode, orgChat, orgCode);
    store.flush();

    await store.deleteProjectWithChats(localProject, () => true);

    assert.equal(store.conversations.some((c) => c.id === "local-chat-1"), false);
    assert.equal(store.conversation("local-code-1"), localCode);
    assert.equal(localCode.projectId, undefined);
    assert.equal(store.conversation("org-chat-1"), orgChat);
    assert.equal(orgChat.projectId, sharedProjectId);
    assert.equal(orgChat.projectOrganizationId, "org-999");
    assert.equal(store.conversation("org-code-1"), orgCode);
    assert.equal(orgCode.projectId, sharedProjectId);
    assert.equal(orgCode.projectOrganizationId, "org-999");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 2. Verify shared-cwd outputFiles attribution (probe-4 Trap 4A & Trap 4B)
{
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "verify-probe4-"));
  const sharedProjectDir = path.join(tmpRoot, "shared-project");
  fs.mkdirSync(sharedProjectDir, { recursive: true });
  try {
    const baseTime = Date.now();
    const convA: any = {
      id: "conv-reader-A",
      mode: "cowork",
      cwd: sharedProjectDir,
      incognito: true,
      updatedAt: baseTime + 50,
      turns: [{
        id: "turn-A1",
        prompt: "Check git status",
        status: "completed",
        createdAt: baseTime,
        attachments: [],
        items: [{ id: "cmd-A1", type: "commandExecution", command: "git status", status: "completed" }],
      }],
    };
    const convB: any = {
      id: "conv-author-B",
      mode: "cowork",
      cwd: sharedProjectDir,
      incognito: true,
      updatedAt: baseTime + 60,
      turns: [{
        id: "turn-B1",
        prompt: "Generate quarterly-report.xlsx",
        status: "inProgress",
        createdAt: baseTime + 10,
        attachments: [],
        items: [{ id: "cmd-B1", type: "commandExecution", command: "python make_report.py", status: "inProgress" }],
      }],
    };
    const fakeEngine: any = {
      launcher: undefined,
      spaceRoot: tmpRoot,
      blobs: undefined,
      store: { conversations: [convA, convB] },
    };

    const reportPath = path.join(sharedProjectDir, "quarterly-report.xlsx");
    fs.writeFileSync(reportPath, "PK-xlsx-bytes-from-B");
    fs.utimesSync(reportPath, (baseTime + 20) / 1000, (baseTime + 20) / 1000);

    recordOutputFiles.call(fakeEngine, convA, convA.turns[0]);
    assert.equal(convA.turns[0].items.find((i: any) => i.type === "outputFiles"), undefined);

    convB.turns[0].status = "completed";
    convB.turns[0].items[0].status = "completed";
    recordOutputFiles.call(fakeEngine, convB, convB.turns[0]);
    const convBOutputs = convB.turns[0].items.find((i: any) => i.type === "outputFiles");
    assert.ok(convBOutputs);
    assert.deepEqual(convBOutputs.generatedFiles.map((f: any) => f.name), ["quarterly-report.xlsx"]);

    const summaryPath = path.join(sharedProjectDir, "summary.pdf");
    const t0 = baseTime + 5000;
    fs.writeFileSync(summaryPath, "%PDF-1.4-v1");
    fs.utimesSync(summaryPath, (t0 + 200) / 1000, (t0 + 200) / 1000);
    const turnA2: any = {
      id: "turn-A2",
      prompt: "Create summary.pdf v1",
      status: "completed",
      createdAt: t0,
      attachments: [],
      items: [{ id: "cmd-A2", type: "commandExecution", command: "make v1", status: "completed" }],
    };
    convA.turns.push(turnA2);
    recordOutputFiles.call(fakeEngine, convA, turnA2);
    turnA2.items.find((i: any) => i.type === "outputFiles").generatedFiles[0].capturedAt = t0 + 500;

    fs.writeFileSync(summaryPath, "%PDF-1.4-v2-updated-by-B");
    fs.utimesSync(summaryPath, (t0 + 950) / 1000, (t0 + 950) / 1000);
    const turnB2: any = {
      id: "turn-B2",
      prompt: "Update summary.pdf to v2",
      status: "completed",
      createdAt: t0 + 900,
      attachments: [],
      items: [{ id: "cmd-B2", type: "commandExecution", command: "make v2", status: "completed" }],
    };
    convB.turns.push(turnB2);
    recordOutputFiles.call(fakeEngine, convB, turnB2);
    const turnB2Outputs = turnB2.items.find((i: any) => i.type === "outputFiles");
    assert.ok(turnB2Outputs);
    assert.deepEqual(turnB2Outputs.generatedFiles.map((f: any) => f.name), ["summary.pdf"]);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

// 3. Verify Chat SSE late citations, snake_case WebFetch, and full-batch immediate re-pump
{
  const s = new RestCompletionTextStream();
  const turn: Turn = {
    id: "t1",
    prompt: "hi",
    status: "inProgress",
    createdAt: 1000,
    attachments: [],
    items: [
      { id: "msg1", type: "agentMessage", text: "Answer based on docs.", lifecycleStatus: "completed" },
      { id: "cmd1", type: "commandExecution", command: "echo ok", status: "inProgress", lifecycleStatus: "inProgress" },
    ],
  };
  s.update(turn, "h1", "a1", "gpt-5.4");
  assert.equal(s.done, false);
  turn.items[0].citations = [{ url: "https://example.com", title: "Example", start: 0, end: 6 }];
  s.update(turn, "h1", "a1", "gpt-5.4");
  assert.equal(s.done, false);
  turn.items[1].status = "completed";
  turn.items[1].lifecycleStatus = "completed";
  turn.status = "completed";
  s.update(turn, "h1", "a1", "gpt-5.4");
  assert.equal(s.done, true);
  assert.equal(s.events.at(-1)?.event, "message_stop");

  const blocks = completionBlocks({
    id: "t-web",
    prompt: "open",
    status: "completed",
    createdAt: 1,
    attachments: [],
    items: [
      { id: "ws1", type: "webSearch", action: { type: "open_page", url: "https://example.com" }, status: "completed", lifecycleStatus: "completed" },
      { id: "ws2", type: "webSearch", action: { type: "find_in_page", url: "https://example.com", pattern: "foo" }, status: "completed", lifecycleStatus: "completed" },
    ],
  });
  assert.equal((blocks[0].start as any).name, "WebFetch");
  assert.equal((blocks[2].start as any).name, "WebFetch");

  const org = "11111111-1111-4111-8111-111111111111";
  const pageId = "22222222-2222-4222-8222-222222222222";
  const op = "33333333-3333-4333-8333-333333333333";
  const serverStream = new RestCompletionTextStream();
  serverStream.update(
    {
      id: "t-big",
      prompt: "big",
      status: "completed",
      createdAt: 1,
      attachments: [],
      items: [{ id: "big", type: "agentMessage", text: "a".repeat(300 * 1024), lifecycleStatus: "completed" }],
    },
    "h",
    "a",
    "m",
  );
  assert.ok(serverStream.events.length > 64);
  const t0 = Date.now();
  const response = await openOfficialCompletion(
    {
      method: "POST",
      path: `/api/organizations/${org}/chat_conversations/${pageId}/completion`,
      contentType: "application/json",
      body: new TextEncoder().encode("{}"),
    },
    new AbortController().signal,
    async (req) => {
      const u = new URL(req.path, "http://localhost");
      const cursor = Number(u.searchParams.get("cursor"));
      return {
        status: 200,
        contentType: "application/json",
        body: new TextEncoder().encode(JSON.stringify({ operation_id: op, ...serverStream.batch(cursor) })),
      };
    },
    async () => ({
      status: 200,
      contentType: "application/json",
      body: new TextEncoder().encode(JSON.stringify({ operation_id: op, cursor: 0, events: [], done: false })),
    }),
    () => () => {},
    { pollMs: 250, deadlineMs: 5000 },
  );
  const text = await response.text();
  assert.match(text, /event: message_stop/);
  assert.ok(Date.now() - t0 < 100);
}

// 4. Verify Cowork & Code IPC handlers, Turn-2 research fix, citation projection, and scratch cleanup
{
  const coworkHandlers = new Map<string, (...args: any[]) => any>();
  const coworkSent: any[] = [];
  const coworkConv: Conversation = {
    id: "11111111-1111-4111-8111-111111111111",
    mode: "cowork",
    title: "Research Session",
    providerId: "p1",
    model: "gpt-5.4",
    research: true,
    webSearch: true,
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [{
      id: "t1",
      prompt: "Turn 1",
      status: "completed",
      createdAt: 1,
      attachments: [],
      items: [{
        id: "m1",
        type: "agentMessage",
        text: "Hiwonder\uE200cite\uE202turn0search0\uE201 robotics.",
        lifecycleStatus: "completed",
      }],
    }],
  };
  const converted = convertCodeTranscript(coworkConv);
  assert.equal(JSON.stringify(converted.rows).includes("\uE200"), false);

  registerExperimentalCoworkSessions({
    ctx: {
      account: () => ({ id: "owner" }),
      settings: () => ({ activeProviderId: "p1", providers: [{ id: "p1", model: "gpt-5.4", models: ["gpt-5.4"] }], chatWebSearch: false }),
      log() {},
      onEvent: () => () => {},
      localLoadConversation: async (id: string) => (id === coworkConv.id ? structuredClone(coworkConv) : undefined),
      localListConversations: async () => [structuredClone(coworkConv)],
      localCall: async (method: string, payload?: any) => {
        if (method === "snapshot") return { approvals: [] };
        if (method === "listSkills") return [];
        if (method === "removeTrustedCoworkFolder") return undefined;
        if (method === "send") {
          coworkSent.push(payload);
          return structuredClone(coworkConv);
        }
        return undefined;
      },
    },
    caller: {},
    hasFolderSelection: () => true,
    on(name: string, fn: (...args: any[]) => any) { coworkHandlers.set(name, fn); },
    emit() {},
    emitTo() {},
  } as never);

  assert.equal(await coworkHandlers.get("ClaudeVM.checkVirtualMachinePlatform")!(), true);
  assert.equal(await coworkHandlers.get("LocalAgentModeSessions.browseAndAddTrustedFolder")!(), "disabled");
  assert.equal(await coworkHandlers.get("LocalAgentModeSessions.canStartDraftAhead")!(), false);
  assert.deepEqual(await coworkHandlers.get("LocalAgentModeSessions.setLocalSkillEnabled")!("demo-skill", true), { ok: true });
  await coworkHandlers.get("LocalAgentModeSessions.removeTrustedFolder")!("/tmp/demo");

  // Turn 2 without research does NOT lock in latest.research
  await coworkHandlers.get("LocalAgentModeSessions.sendMessage")!(
    `local_${coworkConv.id}`,
    "Plain follow up",
    [],
    [],
    "22222222-2222-4222-8222-222222222222",
  );
  assert.equal(coworkSent[0].research, undefined);
  assert.equal(coworkSent[0].webSearch, false);

  // Turn 2 with explicit marks.research === true enables research
  const extraArgs: unknown[] = [];
  extraArgs[10] = { research: true };
  await coworkHandlers.get("LocalAgentModeSessions.sendMessage")!(
    `local_${coworkConv.id}`,
    "Research follow up",
    [],
    [],
    "33333333-3333-4333-8333-333333333333",
    ...extraArgs,
  );
  assert.equal(coworkSent[1].research, true);
  assert.equal(coworkSent[1].webSearch, true);

  // Real bound CodeSendStart Cowork startup Stop verification
  {
    const boundHandlers = new Map<string, (...args: any[]) => any>();
    let releaseBoundSend!: () => void;
    let boundInterrupted = false;
    const startSessionUuid = "88888888-8888-4888-8888-888888888888";
    registerExperimentalCoworkSessions({
      ctx: {
        account: () => ({ id: "owner" }),
        settings: () => ({ activeProviderId: "p1", providers: [{ id: "p1", model: "gpt-5.4", models: ["gpt-5.4"] }] }),
        log() {},
        onEvent: () => () => {},
        localLoadConversation: async () => undefined,
        localListConversations: async () => [],
        localCall: async (method: string, payload?: any, extra?: any) => {
          if (method === "snapshot") return { approvals: [] };
          if (method === "mcpServers") return { servers: [] };
          if (method === "send") {
            const cs = extra?.[officialCodeSendStart];
            assert.ok(cs, "officialCodeSendStart passed on Cowork start");
            cs.bind(() => true, () => {});
            cs.dispatched(async (curr: () => boolean) => {
              assert.equal(curr(), true);
              boundInterrupted = true;
              return { status: "accepted" };
            });
            await new Promise<void>((r) => { releaseBoundSend = r; });
            return {
              id: startSessionUuid,
              mode: "cowork",
              providerId: "p1",
              model: "gpt-5.4",
              pinned: false,
              archived: false,
              createdAt: 1,
              updatedAt: 1,
              turns: [{ id: "t-bound", prompt: payload.text, status: "interrupted", userStopped: true, createdAt: 1, attachments: [], items: [] }],
            };
          }
          return undefined;
        },
      },
      caller: {},
      hasFolderSelection: () => true,
      on(name: string, fn: (...args: any[]) => any) { boundHandlers.set(name, fn); },
      emit() {},
      emitTo() {},
    } as never);

    const startOp = boundHandlers.get("LocalAgentModeSessions.start")!({
      sessionId: `local_${startSessionUuid}`,
      message: "Stop me cleanly",
      messageUuid: "opt-cowork-start-1",
    });
    await new Promise((r) => setTimeout(r, 15));
    const stopOp = boundHandlers.get("LocalAgentModeSessions.stop")!(`local_${startSessionUuid}`);
    releaseBoundSend();
    await stopOp;
    const startResult = await startOp;
    assert.equal(boundInterrupted, true);
    assert.equal(startResult.sessionId, `local_${startSessionUuid}`);
  }

  // Code IPC handlers
  const codeHandlers = new Map<string, (...args: any[]) => any>();
  const codeConv: Conversation = {
    id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    mode: "code",
    title: "Code Session",
    cwd: "/tmp",
    providerId: "p1",
    model: "gpt-5.4",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [{
      id: "turn-1",
      officialCodeEventId: "user-uuid-1",
      prompt: "Build",
      status: "completed",
      createdAt: 1,
      attachments: [],
      items: [{ id: "m1", type: "agentMessage", text: "Done", lifecycleStatus: "completed" }],
    }],
  };
  registerExperimentalCodeSessions({
    ctx: {
      account: () => ({ id: "owner" }),
      onEvent: () => () => {},
      localLoadConversation: async (id: string) => (id === codeConv.id ? structuredClone(codeConv) : undefined),
      localListConversations: async () => [structuredClone(codeConv)],
      settings: () => ({ providers: [{ id: "p1", model: "gpt-5.4", models: ["gpt-5.4"] }], activeProviderId: "p1", mcpServers: {} }),
      modelCatalog: async () => ({ items: [{ id: "gpt-5.4", efforts: ["low", "medium", "high"] }] }),
      stateDirectory: () => "/tmp/claudex-nonexistent-" + process.pid,
      localCall: async (method: string) => {
        if (method === "officialSshTarget") return { kind: "ssh", hostId: "h1" };
        if (method === "sshStatus") return { state: "idle" };
        return undefined;
      },
      log() {},
    },
    caller: {},
    hasFolderSelection: () => true,
    on(name: string, fn: (...args: any[]) => any) { codeHandlers.set(name, fn); },
    emit() {},
    emitTo() {},
  } as never);

  assert.equal(await codeHandlers.get("LocalSessions.canClearInProcess")!(), false);
  assert.equal(await codeHandlers.get("LocalSessions.canRewindTo")!(`local_${codeConv.id}`, "user-uuid-1"), true);
  assert.equal(await codeHandlers.get("LocalSessions.canRewindTo")!(`local_${codeConv.id}`, "nonexistent"), false);
  assert.deepEqual(await codeHandlers.get("LocalSessions.getSshGitInfoIfConnected")!({ host: "demo" }, "/repo"), { connected: false });
  assert.deepEqual(await codeHandlers.get("LocalSessions.firstStartStatus")!(), { status: "unknown" });

  // Incognito retirement scratch cleanup
  const incRoot = fs.mkdtempSync(path.join(os.tmpdir(), "verify-inc-scratch-"));
  try {
    const store = new Store(incRoot);
    const scratchDir = path.join(incRoot, "workspace", "sessions", "99999999-9999-4999-8999-999999999999");
    fs.mkdirSync(scratchDir, { recursive: true });
    fs.writeFileSync(path.join(scratchDir, "temp.txt"), "secret");
    store.conversations.push({
      id: "99999999-9999-4999-8999-999999999999",
      title: "Temp",
      mode: "chat",
      incognito: true,
      cwd: scratchDir,
      providerId: "default",
      model: "gpt-5.4",
      pinned: false,
      archived: false,
      createdAt: 1,
      updatedAt: 1,
      turns: [],
    });
    const engine = {};
    const retirement = createIncognitoRetirement({
      store,
      engine,
      selected: new Map(),
      feedback: undefined,
      stop: () => {},
      current: (s, e) => s === store && e === engine,
    });
    await retirement.run();
    assert.equal(fs.existsSync(scratchDir), false);
  } finally {
    fs.rmSync(incRoot, { recursive: true, force: true });
  }

  // Device routing "bypass" permission clamping
  let sentDevicePayload: any;
  const fakeController: any = {
    approvals: new Map(),
    current() {},
    host: {
      accountScope: { accountId: "acc-1", organizationId: null },
      settings: () => ({ taskPermission: "bypass" }),
      conversations: () => [{
        id: "conv-dev-1",
        mode: "chat",
        turns: [],
        chatDeviceBinding: {
          version: 1,
          accountScope: "acc-1",
          organizationId: null,
          deviceId: "dev-1",
          remoteConversationId: "rem-1",
          revision: 1,
          permission: "auto",
        },
      }],
    },
    send: async (payload: any) => {
      sentDevicePayload = payload;
      return { ok: true };
    },
  };
  await routeDevice.call(
    fakeController,
    "send",
    [{ conversationId: "conv-dev-1", text: "Hello", providerId: "p1", model: "gpt-5.4" }],
    async () => ({ fallback: true }),
  );
  assert.equal(sentDevicePayload.taskPermission, "auto");
}

await nextTick();
console.log("ALL_TRACK_B_ASSERTIONS_PASSED");

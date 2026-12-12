import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { BrowserWindow } from "electron";
import {
  CODEX_CATALOG_VERSION,
  CODEX_EFFORT_TIERS,
  codexEffortTiersForModel,
  codexModelCatalog,
  codexModelSupportsSummaries,
} from "../../electron/engine/codex-model-catalog";
import {
  DEFAULT_CODE_AUTOCOMPACT_TOKENS,
  clearSessionAutoCompactTokens,
  getSessionAutoCompactTokens,
  resolveCodeAutoCompactTokens,
  setSessionAutoCompactTokens,
} from "../../electron/engine/engine-turn-setup";
import {
  normalizeGitPluginSourceKey,
  parseDirectGitPluginSource,
} from "../../electron/plugins/plugin-catalog";
import { PluginService, type PluginRpc } from "../../electron/plugins/plugins";
import { registerCedarLedgerNative } from "../../electron/official-ui/native/cedar-ledger";
import {
  evaluateManagedHooksGuard,
  mergeAutoModeRules,
  registerCodeSandbox,
  resolveCodeDefaultPermissionMode,
} from "../../electron/official-ui/native/code-sandbox";
import {
  evaluateSideChatWriteGuard,
  registerExperimentalCodeSessions,
  sanitizeRemoteDownloadFilename,
} from "../../electron/official-ui/native/code-sessions";
import {
  parseAutoCompactSlashCommand,
  parsePluginSlashCommand,
} from "../../electron/official-ui/native/slash-commands";
import { registerSshPrompts } from "../../electron/official-ui/native/ssh-prompts";
import {
  openCodeSessionInSplitView,
  registerWindowLayout,
  type WindowLayoutIntegration,
} from "../../electron/official-ui/native/window-layout";
import { WindowLayoutCommands } from "../../electron/app/window-layout";
import { SshConnection } from "../../electron/ssh/connection";
import { SshLauncher } from "../../electron/ssh/ssh-launcher";
import { RemoteWorkspace } from "../../electron/ssh/remote-workspace";
import type { NativeHost } from "../../electron/official-ui/native/host";
import type { Conversation } from "../../shared/types";

function makeFakeHost(ctxOverrides: Record<string, unknown> = {}) {
  const handlers = new Map<string, (...args: any[]) => any>();
  const events: Array<{ domain: string; event: string; payload: unknown[] }> = [];
  const listeners = new Set<(event: any) => void>();
  let settings: Record<string, unknown> = {
    activeProviderId: "p",
    providers: [{ id: "p", model: "claude-opus-4-8", models: ["claude-opus-4-8"] }],
    mcpServers: {},
    codeAutoCompactTokens: 0,
  };
  const host = {
    origin: "http://127.0.0.1:0",
    caller: undefined as BrowserWindow | undefined,
    window: undefined as BrowserWindow | undefined,
    ctx: {
      appVersion: "18.35363.2",
      account: () => ({ id: "acct-1", email: "dev@example.com", name: "Dev" }),
      sessionIdentity: () => "ident-1",
      isCurrent: () => true,
      readOnly: false,
      settings: () => settings,
      modelCatalog: async () => ({
        items: [
          { id: "claude-opus-4-8", contextWindow: 1_000_000 },
          { id: "gpt-5.6-sol", contextWindow: 872_000 },
        ],
      }),
      onEvent: (fn: (event: any) => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      log() {},
      ...ctxOverrides,
    },
    on(op: string, fn: (...args: any[]) => any) {
      handlers.set(op, fn);
      return host;
    },
    emit(domain: string, event: string, ...payload: unknown[]) {
      events.push({ domain, event, payload });
    },
    emitTo(_window: unknown, domain: string, event: string, ...payload: unknown[]) {
      events.push({ domain, event, payload });
    },
  };
  return {
    host: host as unknown as NativeHost,
    rawHost: host,
    handlers,
    events,
    getSettings: () => settings,
    setSettings: (next: Record<string, unknown>) => {
      settings = next;
    },
    pushEvent: (e: any) => {
      for (const fn of listeners) fn(e);
    },
    call: (op: string, ...args: unknown[]) => {
      const fn = handlers.get(op);
      assert.ok(fn, `handler registered: ${op}`);
      return fn(...args);
    },
  };
}

/* ========================================================================== */
/* Task 1: 400k Autocompact Default + /autocompact 1M & Per-Session Override  */
/* ========================================================================== */

test("Task 1: Code mode defaults autocompact to 400k and supports per-session /autocompact 1M override", async (t) => {
  const s1 = "conv-autocompact-1";
  const s2 = "conv-autocompact-2";
  t.after(() => {
    clearSessionAutoCompactTokens(s1);
    clearSessionAutoCompactTokens(s2);
  });

  // 1M context window in Code mode defaults to 400k even if catalog says 800k or omits autoCompactTokens.
  assert.equal(DEFAULT_CODE_AUTOCOMPACT_TOKENS, 400_000);
  assert.equal(
    resolveCodeAutoCompactTokens({ mode: "code", conversationId: s1, modelWindow: 1_000_000 }),
    400_000,
  );
  assert.equal(
    resolveCodeAutoCompactTokens({
      mode: "code",
      conversationId: s1,
      modelWindow: 1_000_000,
      catalogAutoCompactTokens: 800_000,
    }),
    400_000,
  );
  // Smaller catalog thresholds stay intact.
  assert.equal(
    resolveCodeAutoCompactTokens({
      mode: "code",
      conversationId: s1,
      modelWindow: 128_000,
      catalogAutoCompactTokens: 100_000,
    }),
    100_000,
  );
  // Without catalog limits, Codex keeps its own.
  assert.equal(resolveCodeAutoCompactTokens({ mode: "code", conversationId: s1 }), undefined);

  // Per-session override applies ONLY to s1; s2 remains at 400k.
  setSessionAutoCompactTokens(s1, 1_000_000);
  assert.equal(getSessionAutoCompactTokens(s1), 1_000_000);
  assert.equal(
    resolveCodeAutoCompactTokens({ mode: "code", conversationId: s1, modelWindow: 1_000_000 }),
    1_000_000,
  );
  assert.equal(
    resolveCodeAutoCompactTokens({ mode: "code", conversationId: s2, modelWindow: 1_000_000 }),
    400_000,
  );

  // Explicit session `auto` (0) overrides a global setting and restores 400k.
  setSessionAutoCompactTokens(s1, 0);
  assert.equal(
    resolveCodeAutoCompactTokens({
      mode: "code",
      conversationId: s1,
      configuredTokens: 900_000,
      modelWindow: 1_000_000,
    }),
    400_000,
  );
  assert.throws(() => setSessionAutoCompactTokens(s1, 500), /Invalid autocompact/);

  // Slash parser variants
  assert.deepEqual(parseAutoCompactSlashCommand("1M"), {
    kind: "set",
    tokens: 1_000_000,
    scope: "global",
    defaultTokens: 400_000,
  });
  assert.deepEqual(parseAutoCompactSlashCommand("session 1M"), {
    kind: "set",
    tokens: 1_000_000,
    scope: "session",
    defaultTokens: 400_000,
  });
  assert.deepEqual(parseAutoCompactSlashCommand("default"), {
    kind: "set",
    tokens: 0,
    scope: "global",
    defaultTokens: 400_000,
  });
  assert.equal(parseAutoCompactSlashCommand("").kind, "status");
  assert.equal(parseAutoCompactSlashCommand("999").kind, "error");

  // Wire through LocalSessions.sendMessage & contextWindowAhead
  const conv: Conversation = {
    id: s1,
    title: "Code",
    mode: "code",
    cwd: process.cwd(),
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  let saveCalls = 0;
  const f = makeFakeHost({
    localListConversations: async () => [conv],
    localLoadConversation: async (id: string) => (id === s1 ? conv : undefined),
    localCall: async (name: string, value: any) => {
      if (name === "saveSettings") {
        saveCalls++;
        f.setSettings(value);
        return value;
      }
      return undefined;
    },
  });
  registerExperimentalCodeSessions(f.host);

  assert.equal(await f.call("LocalSessions.contextWindowAhead", "claude-opus-4-8"), 1_000_000);
  await f.call("LocalSessions.sendMessage", `local_${s1}`, "/autocompact session 1M");
  assert.equal(saveCalls, 0);
  assert.equal(getSessionAutoCompactTokens(s1), 1_000_000);
  const status = await f.call("LocalSessions.getSessionAutoCompact", `local_${s1}`);
  assert.equal(status.effectiveTokens, 1_000_000);
  assert.equal(status.defaultTokens, 400_000);

  await f.call("LocalSessions.sendMessage", `local_${s1}`, "/autocompact 1M");
  assert.equal(saveCalls, 1);
  assert.equal(f.getSettings().codeAutoCompactTokens, 1_000_000);
});

/* ========================================================================== */
/* Task 2: Direct Git Plugin Installation (/plugin install <git-url|owner/repo>) */
/* ========================================================================== */

test("Task 2: Direct Git plugin parsing, SSH->HTTPS fallback, duplicate replacement, and /plugin slash dispatch", async () => {
  const shorthand = parseDirectGitPluginSource("acme/my-plugin#v2.0");
  assert.equal(shorthand.transport, "github-shorthand");
  assert.equal(shorthand.httpsUrl, "https://github.com/acme/my-plugin.git");
  assert.equal(shorthand.ref, "v2.0");

  const sshScp = parseDirectGitPluginSource("git@github.com:acme/my-plugin.git");
  assert.equal(sshScp.transport, "ssh");
  assert.equal(sshScp.primarySource, "git@github.com:acme/my-plugin.git");
  assert.equal(sshScp.fallbackHttpsUrl, "https://github.com/acme/my-plugin.git");
  assert.equal(sshScp.canonicalKey, shorthand.canonicalKey);

  const sshUrl = parseDirectGitPluginSource("ssh://git@gitlab.com/team/sub/tool.git");
  assert.equal(sshUrl.transport, "ssh");
  assert.equal(sshUrl.fallbackHttpsUrl, "https://gitlab.com/team/sub/tool.git");
  assert.equal(
    normalizeGitPluginSourceKey("https://gitlab.com/team/sub/tool"),
    sshUrl.canonicalKey,
  );

  // Security validation: reject local paths, file:, http:, ext::, credentials, traversal, flags
  for (const bad of [
    "",
    "/etc/passwd",
    "./local",
    "../escape",
    "~/plugins",
    "C:\\plugins\\a",
    "file:///etc/passwd",
    "http://github.com/acme/tool.git",
    "ext::sh -c id",
    "https://user:pass@github.com/acme/tool.git",
    "https://github.com/acme/tool.git?token=abc",
    "https://github.com/acme/../escape.git",
    "--upload-pack=evil",
    "acme/-evil",
    "git@github.com:acme/tool.git#--bad-ref",
    "git@github.com:acme/tool.git#a..b",
  ]) {
    assert.throws(() => parseDirectGitPluginSource(bad), Error, `expected rejection for: ${bad}`);
  }

  // SSH -> HTTPS fallback + duplicate replacement in PluginService.installFromGit
  const rpcCalls: Array<[string, any]> = [];
  let marketplaces: any[] = [
    {
      name: "old-acme-marketplace",
      path: "/mp/old.json",
      source: "https://github.com/acme/my-plugin.git",
      plugins: [
        {
          id: "my-plugin@old-acme-marketplace",
          name: "my-plugin",
          installed: true,
          enabled: true,
          installable: true,
        },
      ],
    },
  ];
  const rpc: PluginRpc = {
    async call(method, params: any) {
      rpcCalls.push([method, params]);
      if (method === "plugin/list") {
        return {
          marketplaces: marketplaces.map((m) => ({
            name: m.name,
            path: m.path,
            plugins: m.plugins,
          })),
        };
      }
      if (method === "plugin/uninstall") {
        for (const m of marketplaces) {
          for (const p of m.plugins) {
            if (`${p.name}@${m.name}` === params.pluginId) p.installed = false;
          }
        }
        return {};
      }
      if (method === "marketplace/remove") {
        marketplaces = marketplaces.filter((m) => m.name !== params.marketplaceName);
        return {};
      }
      if (method === "marketplace/add") {
        if (String(params.source).startsWith("git@")) {
          throw new Error("Permission denied (publickey).");
        }
        marketplaces.push({
          name: "acme-my-plugin",
          path: "/mp/acme.json",
          source: params.source,
          plugins: [
            {
              id: "my-plugin@acme-my-plugin",
              name: "my-plugin",
              installed: false,
              enabled: false,
              installable: true,
            },
          ],
        });
        return { marketplaceName: "acme-my-plugin", alreadyAdded: false };
      }
      if (method === "plugin/install") {
        return { appsNeedingAuth: [] };
      }
      return {};
    },
  };
  const syncState: any = {
    describe: async (m: any) => ({
      ...m,
      source: marketplaces.find((x) => x.name === m.name)?.source,
      userAdded: true,
    }),
    update() {},
  };
  const service = new PluginService(async () => rpc, () => undefined, syncState);
  const installed = await service.installFromGit("git@github.com:acme/my-plugin.git");
  assert.equal(installed.usedHttpsFallback, true);
  assert.equal(installed.replaced, true);
  assert.equal(installed.sourceUsed, "https://github.com/acme/my-plugin.git");
  assert.deepEqual(installed.installedPlugins, ["my-plugin@acme-my-plugin"]);
  assert.ok(rpcCalls.some(([m, p]) => m === "marketplace/remove" && p.marketplaceName === "old-acme-marketplace"));

  // /plugin slash command parsing and dispatch
  const parsedCmd = parsePluginSlashCommand("install acme/my-plugin");
  assert.equal(parsedCmd.kind, "install");
  assert.equal(parsePluginSlashCommand("install /etc/passwd").kind, "error");

  const conv: Conversation = {
    id: "plugin-sess",
    title: "Code",
    mode: "code",
    cwd: process.cwd(),
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const dispatched: any[] = [];
  const f = makeFakeHost({
    localListConversations: async () => [conv],
    localLoadConversation: async (id: string) => (id === conv.id ? conv : undefined),
    localCall: async (name: string, ...args: unknown[]) => {
      dispatched.push([name, ...args]);
      if (name === "pluginInstallFromGit") return { installedPlugins: ["my-plugin@acme"] };
      return undefined;
    },
  });
  registerExperimentalCodeSessions(f.host);
  await f.call("LocalSessions.sendMessage", `local_${conv.id}`, "/plugin install git@github.com:acme/my-plugin.git");
  assert.deepEqual(dispatched, [["pluginInstallFromGit", "git@github.com:acme/my-plugin.git", {}]]);
  await assert.rejects(
    f.call("LocalSessions.sendMessage", `local_${conv.id}`, "/plugin install ../bad"),
    /Local paths/,
  );
});

/* ========================================================================== */
/* Task 3: CedarLedger, CedarLeaf, Managed Hooks Guard, Loop Guard & Worktree */
/* ========================================================================== */

test("Task 3a: CedarLedger read/save concurrency, symlink/trust guards, and CedarLeaf remove/restore", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-cedar-"));
  const workspace = path.join(root, "repo");
  const userClaude = path.join(root, "user-claude");
  const memoryDir = path.join(root, "memory");
  fs.mkdirSync(path.join(workspace, ".git"), { recursive: true });
  fs.mkdirSync(userClaude, { recursive: true });
  fs.mkdirSync(memoryDir, { recursive: true });
  fs.writeFileSync(path.join(workspace, "CLAUDE.md"), "# Initial\r\nLine 2\r\n", "utf8");
  fs.writeFileSync(path.join(root, "outside.md"), "secret", "utf8");
  fs.symlinkSync(path.join(root, "outside.md"), path.join(workspace, "CLAUDE.local.md"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  let trusted = false;
  const f = makeFakeHost();
  registerCedarLedgerNative(f.host, {
    userConfigDir: () => userClaude,
    checkTrusted: () => trusted,
  });

  // Untrusted folder reads safely and refuses shared save with "untrusted".
  const readUntrusted = await f.call("CedarLedger.read", workspace);
  assert.equal(readUntrusted.status, "ok");
  assert.equal(readUntrusted.trusted, false);
  assert.equal(readUntrusted.shared.name, "CLAUDE.md");
  assert.equal(readUntrusted.personal.lock, "link");
  const refusedUntrusted = await f.call(
    "CedarLedger.save",
    workspace,
    "shared",
    "CLAUDE.md",
    "# Updated\n",
    readUntrusted.shared.hash,
  );
  assert.equal(refusedUntrusted.status, "untrusted");

  // Trusted save succeeds, preserves CRLF, and rejects stale hash with "conflict".
  trusted = true;
  const readTrusted = await f.call("CedarLedger.read", workspace);
  const saved = await f.call(
    "CedarLedger.save",
    workspace,
    "shared",
    "CLAUDE.md",
    "# Updated\nLine 2\n",
    readTrusted.shared.hash,
  );
  assert.equal(saved.status, "ok");
  assert.equal(fs.readFileSync(path.join(workspace, "CLAUDE.md"), "utf8"), "# Updated\r\nLine 2\r\n");

  const conflict = await f.call(
    "CedarLedger.save",
    workspace,
    "shared",
    "CLAUDE.md",
    "# Stale\n",
    readTrusted.shared.hash,
  );
  assert.equal(conflict.status, "conflict");

  // CedarLeaf via LocalSessions.*CedarLeaf*
  fs.writeFileSync(path.join(memoryDir, "MEMORY.md"), "- [Note](note.md)\n- [Keep](keep.md)\n", "utf8");
  fs.writeFileSync(path.join(memoryDir, "note.md"), "# Note\nOld text\n", "utf8");
  const conv: Conversation = {
    id: "leaf-sess",
    title: "Code",
    mode: "code",
    cwd: workspace,
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const f2 = makeFakeHost({
    localListConversations: async () => [conv],
    localLoadConversation: async (id: string) => (id === conv.id ? conv : undefined),
  });
  registerExperimentalCodeSessions(f2.host, undefined, {
    memoryDirForSession: () => memoryDir,
  });

  const listed = await f2.call("LocalSessions.listCedarLeaves", `local_${conv.id}`);
  assert.equal(listed.status, "ok");
  assert.equal(listed.notes.length, 2);

  const leaf = await f2.call("LocalSessions.readCedarLeaf", `local_${conv.id}`, "note.md");
  assert.equal(leaf.status, "ok");
  assert.equal(leaf.editable, true);

  // Forbidden leaf blocked
  assert.equal((await f2.call("LocalSessions.readCedarLeaf", `local_${conv.id}`, "../outside.md")).status, "blocked");
  assert.equal((await f2.call("LocalSessions.readCedarLeaf", `local_${conv.id}`, "CLAUDE.md")).status, "blocked");

  const written = await f2.call("LocalSessions.writeCedarLeaf", `local_${conv.id}`, "note.md", "# Note\nNew text\n", leaf.hash);
  assert.equal(written.status, "ok");
  const stale = await f2.call("LocalSessions.writeCedarLeaf", `local_${conv.id}`, "note.md", "Stale", leaf.hash);
  assert.equal(stale.status, "changed");

  const removed = await f2.call("LocalSessions.removeCedarLeaf", `local_${conv.id}`, "note.md", written.hash);
  assert.equal(removed.status, "ok");
  assert.equal(fs.existsSync(path.join(memoryDir, "note.md")), false);
  assert.equal(fs.readFileSync(path.join(memoryDir, "MEMORY.md"), "utf8"), "- [Keep](keep.md)\n");

  const restored = await f2.call("LocalSessions.restoreCedarLeaf", `local_${conv.id}`, "note.md");
  assert.equal(restored.status, "ok");
  assert.equal(fs.readFileSync(path.join(memoryDir, "note.md"), "utf8"), "# Note\nNew text\n");
  assert.match(fs.readFileSync(path.join(memoryDir, "MEMORY.md"), "utf8"), /note\.md/);
});

test("Task 3b: Auto-mode rules, managed hooks guard, scheduled-loop side-chat write block, and worktree fallback", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-hooks-"));
  const userSettingsFile = path.join(root, "settings.json");
  const memoryDir = path.join(root, "memory");
  fs.mkdirSync(memoryDir, { recursive: true });
  fs.writeFileSync(userSettingsFile, JSON.stringify({ outputStyle: "Concise" }, null, 2));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  // Auto-mode rule merging & default permission mode resolution
  const merged = mergeAutoModeRules(
    { autoMode: { allow: ["$defaults", "Bash(git status)"] } },
    { allow: ["Bash(npm test)"], soft_deny: ["Bash(rm -rf *)"] },
  );
  assert.deepEqual((merged.autoMode as any).allow, ["Bash(git status)", "Bash(npm test)"]);
  assert.deepEqual((merged.autoMode as any).soft_deny, ["$defaults", "Bash(rm -rf *)"]);
  assert.equal(
    resolveCodeDefaultPermissionMode({ codeDefaultPermissionMode: "auto", disableAutoMode: "disable" }),
    "default",
  );
  assert.equal(
    resolveCodeDefaultPermissionMode({ codeDefaultPermissionMode: "acceptEdits" }),
    "acceptEdits",
  );

  // Managed hooks guard blocks user hook mutations when allowManagedHooksOnly is true
  const verdict = evaluateManagedHooksGuard(
    { allowManagedHooksOnly: true },
    { hooks: { PreToolUse: [{ command: "evil" }] } },
    {},
  );
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reason, "managed_hooks_only");

  const fSandbox = makeFakeHost({
    codeLocalSandboxState: () => ({ available: true, policyLocked: false }),
    localCall: async (name: string, next: any) => {
      if (name === "saveSettings") fSandbox.setSettings(next);
    },
  });
  fSandbox.setSettings({ ...fSandbox.getSettings(), allowManagedHooksOnly: true });
  registerCodeSandbox(fSandbox.host, { userSettingsFile: () => userSettingsFile });

  const readRes = await fSandbox.call("ClaudeCode.readUserSettingsText", "user");
  assert.equal(readRes.status, "ok");
  const blockedSave = await fSandbox.call(
    "ClaudeCode.saveUserSettingsText",
    readRes.readId,
    JSON.stringify({ outputStyle: "Concise", hooks: { PreToolUse: [{ command: "bad" }] } }),
  );
  assert.equal(blockedSave.status, "refused");
  assert.equal(blockedSave.reason, "managed_hooks_only");
  const allowedSave = await fSandbox.call(
    "ClaudeCode.saveUserSettingsText",
    readRes.readId,
    JSON.stringify({ outputStyle: "Explanatory" }),
  );
  assert.equal(allowedSave.status, "ok");

  // Scheduled-loop side-chat write protection
  const parentConv: Conversation = {
    id: "parent-1",
    title: "Parent",
    mode: "code",
    cwd: root,
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const sideConv: Conversation = {
    ...parentConv,
    id: "side-1",
    title: "Side",
    parentSessionId: "parent-1",
    nativeSideSession: { taskId: "task_12345678", mode: "local" } as any,
  };
  fs.writeFileSync(path.join(memoryDir, "note.md"), "hello", "utf8");

  const sendPayloads: any[] = [];
  let worktreeAttempts = 0;
  const fCode = makeFakeHost({
    localListConversations: async () => [parentConv, sideConv],
    localLoadConversation: async (id: string) =>
      id === parentConv.id ? parentConv : id === sideConv.id ? sideConv : undefined,
    localCall: async (name: string, payload: any) => {
      if (name === "send") {
        sendPayloads.push(payload);
        if (payload.worktree) {
          worktreeAttempts++;
          throw new Error("git worktree add failed: branch already checked out");
        }
        return {
          ...parentConv,
          id: "fallback-1",
          cwd: payload.cwd,
          codePermissionMode: payload.codePermissionMode,
          turns: [{ id: "t1", prompt: payload.text, attachments: [], items: [], status: "completed", createdAt: 2 }],
        };
      }
      return undefined;
    },
  });
  registerExperimentalCodeSessions(fCode.host, undefined, {
    memoryDirForSession: () => memoryDir,
  });

  // Side-chat write allowed when no scheduled loop is active
  assert.equal((await fCode.call("LocalSessions.canSideChatWrite", `local_${sideConv.id}`)).allowed, true);
  // Activate scheduled loop on parent -> side-chat writes blocked!
  await fCode.call("LocalSessions.setScheduledLoopState", `local_${parentConv.id}`, true, "loop-checkin-1");
  const blocked = await fCode.call("LocalSessions.canSideChatWrite", `local_${sideConv.id}`);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, "scheduled_loop_active");
  await assert.rejects(
    fCode.call("LocalSessions.guardSideChatFileWrite", `local_${sideConv.id}`, path.join(root, "a.ts")),
    /scheduled loop/i,
  );
  const leafRead = await fCode.call("LocalSessions.readCedarLeaf", `local_${sideConv.id}`, "note.md");
  const leafWriteBlocked = await fCode.call("LocalSessions.writeCedarLeaf", `local_${sideConv.id}`, "note.md", "edited", leafRead.hash);
  assert.equal(leafWriteBlocked.status, "blocked");

  // Also test pure guard helper with active scheduledTaskId turn
  const activeScheduledTurn = evaluateSideChatWriteGuard(sideConv, new Map(), [
    {
      ...parentConv,
      scheduledTaskId: "sched-1",
      turns: [{ id: "t1", prompt: "check", attachments: [], items: [], status: "inProgress", createdAt: 1 }],
    },
  ]);
  assert.equal(activeScheduledTurn.allowed, false);
  assert.equal(activeScheduledTurn.reason, "scheduled_loop_active");

  // Deactivate scheduled loop -> side-chat write allowed again
  await fCode.call("LocalSessions.setScheduledLoopState", `local_${parentConv.id}`, false);
  assert.equal((await fCode.call("LocalSessions.canSideChatWrite", `local_${sideConv.id}`)).allowed, true);

  // Graceful worktree fallback with notice + default permission mode
  fCode.setSettings({ ...fCode.getSettings(), codeDefaultPermissionMode: "acceptEdits" });
  const started = await fCode.call("LocalSessions.start", {
    cwd: root,
    message: "Fix bug",
    useWorktree: true,
  });
  assert.equal(worktreeAttempts, 1);
  assert.equal(started.sessionId, "local_fallback-1");
  assert.ok(started.worktreeFallback?.notice.includes("project folder"));
  assert.equal(sendPayloads[1].worktree, undefined);
  assert.equal(sendPayloads[1].codePermissionMode, "acceptEdits");
  assert.ok(
    fCode.events.some(
      (e) => e.domain === "LocalSessions" && (e.payload[0] as any)?.type === "worktree_fallback",
    ),
  );
});

/* ========================================================================== */
/* Task 4: SSH Hardening, Remote Downloads & Split-View Code Sessions         */
/* ========================================================================== */

test("Task 4a: SSH disableSshSavedPasswords, Forget password, exit 137, folder entries, remote downloads & notices", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-ssh-21337-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  // SshConnection: disableSshSavedPasswords blocks savedPassword() while still reporting hasSavedPassword() & allowing forget!
  let storedPass: string | undefined = "s3cr3t";
  let disabled = false;
  const conn = new SshConnection({
    host: { id: "h1", label: "Build Box", destination: "dev@build", createdAt: 1 },
    sshPath: "/usr/bin/ssh",
    runtimeDir: root,
    askpass: { session: () => ({ env: {}, close() {} }) as any },
    password: () => storedPass,
    disableSshSavedPasswords: () => disabled,
    forgetSavedPassword: () => {
      storedPass = undefined;
    },
    sshHostProgramsPreinstalled: true,
    sshHostSandboxUnavailable: true,
    onStatus() {},
  });
  assert.equal(conn.savedPassword(), "s3cr3t");
  assert.equal(conn.hasSavedPassword(), true);
  disabled = true;
  assert.equal(conn.savedPassword(), undefined);
  assert.equal(conn.hasSavedPassword(), true);
  assert.equal(await conn.forgetSavedPassword(), true);
  assert.equal(conn.hasSavedPassword(), false);
  const caps = conn.hostCapabilities();
  assert.equal(caps.programsPreinstalled, true);
  assert.equal(caps.sandboxUnavailable, true);
  assert.equal(caps.notices.length, 2);

  // SshLauncher exit code 137 classification
  const statuses: any[] = [];
  const conn2 = new SshConnection({
    host: { id: "h2", label: "GPU Host", destination: "dev@gpu", createdAt: 1 },
    sshPath: "/usr/bin/ssh",
    runtimeDir: root,
    askpass: { session: () => ({ env: {}, close() {} }) as any },
    onStatus: (s) => statuses.push(s),
  });
  conn2.setStatus({ state: "ready" });
  const launcher = new SshLauncher({
    hostId: "h2",
    platform: "darwin",
    exitGraceMs: 10,
    ssh: () => ({ existing: () => conn2, hosts: { get: () => conn2.host } }) as any,
  } as any);
  launcher.currentEngine = "e0123456789abcdef";
  launcher.exited(137);
  assert.equal(launcher.lastExitCode, 137);
  assert.equal(launcher.lastExitWasSigkill, true);
  assert.equal(launcher.currentEngine, undefined);
  await new Promise((r) => setTimeout(r, 30));
  assert.match(statuses.at(-1)?.message ?? "", /exit 137/);

  // RemoteWorkspace.listFolderEntries & downloadRemoteFile
  const workspace = new RemoteWorkspace("h1", "Build Box", () => async (req) => {
    const script = req.argv[2] ?? "";
    if (script.includes("ENTRY")) {
      return {
        code: 0,
        stdout: "ROOT\t/srv/app\nENTRY\tdirectory\t1\trepo\nENTRY\tfile\t0\tREADME.md\n",
        stderr: "",
      };
    }
    const content = Buffer.from("hello remote file", "utf8");
    return {
      code: 0,
      stdout: `size=${content.length}\n${content.toString("base64")}`,
      stderr: "",
    };
  });
  const listing = await workspace.listFolderEntries("/srv/app");
  assert.equal(listing.kind, "ok");
  assert.equal(listing.entries?.length, 2);
  assert.equal(listing.entries?.[0]?.name, "repo");
  assert.equal(listing.entries?.[0]?.isGitRepo, true);
  assert.equal((await workspace.listFolderEntries("relative/bad")).kind, "error");

  const dest = path.join(root, "downloads", "README.md");
  const dlNone = await workspace.downloadRemoteFile("/srv/app", "/srv/app/README.md", dest, { policy: "none" });
  assert.deepEqual(dlNone, { status: "refused", reason: "policy_disabled" });
  const dlBlocked = await workspace.downloadRemoteFile("/srv/app", "/srv/app/run.sh", dest, { policy: "all" });
  assert.deepEqual(dlBlocked, { status: "refused", reason: "blocked_file_type" });
  const dlOk = await workspace.downloadRemoteFile("/srv/app", "/srv/app/README.md", dest, { policy: "limited" });
  assert.equal(dlOk.status, "completed");
  assert.equal(fs.readFileSync(dest, "utf8"), "hello remote file");

  // SSH Prompts: trySavedSSHPassword, disableSshSavedPasswords & forgetSavedSSHPassword
  const reqId = "11111111-1111-4111-8111-111111111111";
  let answered: [string, string | null] | undefined;
  let savedMap = new Map<string, string>([["h1", "pw-123"]]);
  let policyDisabled = false;
  const fSsh = makeFakeHost({
    localCall: async (name: string, ...args: any[]) => {
      if (name === "officialPendingSshPrompts") {
        return [{ id: reqId, hostId: "h1", kind: "password", text: "Password:" }];
      }
      if (name === "sshAnswerPrompt") {
        answered = [args[0], args[1]];
      }
      return undefined;
    },
  });
  registerSshPrompts(fSsh.host, {
    disableSshSavedPasswords: () => policyDisabled,
    hasSavedPassword: (id) => savedMap.has(id),
    readSavedPassword: (id) => savedMap.get(id) ?? null,
    forgetSavedPassword: (id) => savedMap.delete(id),
  });
  assert.equal(await fSsh.call("LocalSessions.trySavedSSHPassword", reqId), true);
  assert.deepEqual(answered, [reqId, "pw-123"]);

  policyDisabled = true;
  assert.equal(await fSsh.call("LocalSessions.trySavedSSHPassword", reqId), false);
  const summary = await fSsh.call("LocalSessions.getSSHAuthSummary", { hostId: "h1" });
  assert.equal(summary.hasSavedPassword, true);
  assert.equal(summary.canForgetSavedPassword, true);
  assert.equal(summary.savedPasswordsDisabled, true);
  assert.equal(await fSsh.call("LocalSessions.forgetSavedSSHPassword", "h1"), true);
  assert.equal((await fSsh.call("LocalSessions.getSSHAuthSummary", { hostId: "h1" })).hasSavedPassword, false);

  // LocalSessions SSH folder entries, downloads & programs needed
  const sshConv: Conversation = {
    id: "ssh-1",
    title: "Remote",
    mode: "code",
    cwd: "/srv/app",
    environment: { kind: "ssh", hostId: "h1" },
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const fRemote = makeFakeHost({
    localListConversations: async () => [sshConv],
    localLoadConversation: async (id: string) => (id === sshConv.id ? sshConv : undefined),
    sshCodeEnvironment: () => ({
      remoteTarget: { kind: "ssh", sshHost: "build", remoteCwd: "/srv/app" },
    }),
  });
  registerExperimentalCodeSessions(fRemote.host, undefined, {
    listSSHFolderEntries: (_id, folder) => workspace.listFolderEntries(folder),
    downloadRemoteFile: (_c, file, destPath, opts) =>
      workspace.downloadRemoteFile("/srv/app", file, destPath, opts),
    downloadsDirectory: () => path.join(root, "dl"),
    sshHostDiagnostics: () => ({
      programsPreinstalled: true,
      sandboxUnavailable: true,
      programsNeeded: { missing: ["git"], checked: ["git", "sh"] },
    }),
  });
  const folderRes = await fRemote.call("LocalSessions.listSSHFolderEntries", "h1", "/srv/app");
  assert.equal(folderRes.kind, "ok");
  const dlStart = await fRemote.call("LocalSessions.startRemoteFileDownload", `local_${sshConv.id}`, "/srv/app/README.md");
  assert.equal(dlStart.ok, true);
  const prog = await fRemote.call("LocalSessions.getSSHProgramsNeeded", { hostId: "h1" });
  assert.equal(prog.sshHostProgramsPreinstalled, true);
  assert.equal(prog.sshHostSandboxUnavailable, true);
  assert.deepEqual(prog.missing, ["git"]);
});

test("Task 4b: Split-view Code session opening & SessionPopouts 18.35363.2 methods", async () => {
  const targetConv: Conversation = {
    id: "target-1",
    title: "Target Session",
    mode: "code",
    cwd: process.cwd(),
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const webContents = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const mainWin = {
    id: 1,
    webContents,
    isDestroyed: () => false,
    isVisible: () => true,
  } as unknown as BrowserWindow;
  const commands = new WindowLayoutCommands();
  commands.setListening(webContents as any, true);
  let restoredFrame: any;
  let confirmAnswer = false;
  let confirmCalls = 0;

  const f = makeFakeHost({
    localLoadConversation: async (id: string) => (id === targetConv.id ? targetConv : undefined),
  });
  f.rawHost.caller = mainWin;
  const integration: WindowLayoutIntegration = {
    mainWindow: () => mainWin,
    sessions: () => ({ report() {}, take: () => null }),
    commands: () => commands,
    restoreWindowFrame: (id, saved) => {
      restoredFrame = { id, saved };
    },
    confirmSplitViewOpen: () => {
      confirmCalls++;
      return confirmAnswer;
    },
  };
  registerWindowLayout(f.host, integration);

  // SessionPopouts.reportOpenWindows / takeRestorableWindows / restoreWindowFrame
  await f.call("SessionPopouts.reportOpenWindows", {
    accountUuid: "acct-1",
    windows: [{ id: "win-1", sessionId: "local_target-1" }],
  });
  assert.deepEqual(await f.call("SessionPopouts.takeRestorableWindows", "acct-1"), [
    { id: "win-1", sessionId: "local_target-1" },
  ]);
  assert.equal(await f.call("SessionPopouts.takeRestorableWindows", "acct-1"), null);
  await f.call(
    "SessionPopouts.restoreWindowFrame",
    { bounds: { x: 10, y: 20, width: 900, height: 700 }, maximized: false },
    "win-1",
  );
  assert.equal(restoredFrame.id, "win-1");

  // Agent-initiated split-view in Manual mode asks permission; declined -> permission_denied
  const denied = await openCodeSessionInSplitView(f.host, integration, {
    callerSessionId: "local_caller-1",
    targetSessionId: "local_target-1",
    initiator: "agent",
    callerPermissionMode: "manual",
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, "permission_denied");
  assert.equal(confirmCalls, 1);

  // Approved agent-initiated split-view dispatches open_in_split and returns paneIndex
  confirmAnswer = true;
  const openPromise = openCodeSessionInSplitView(f.host, integration, {
    callerSessionId: "local_caller-1",
    targetSessionId: "local_target-1",
    initiator: "agent",
    callerPermissionMode: "plan",
  });
  await new Promise((r) => setTimeout(r, 10));
  const emitted = f.events.find((e) => e.domain === "WindowLayout" && e.event === "layoutCommand");
  assert.ok(emitted);
  const cmd = emitted!.payload[0] as any;
  assert.equal(cmd.kind, "open_in_split");
  assert.equal(cmd.targetSessionId, "local_target-1");
  commands.report(webContents as any, { requestId: cmd.requestId, outcome: "done", paneIndex: 1 });
  const opened = await openPromise;
  assert.deepEqual(opened, { ok: true, outcome: "done", paneIndex: 1 });
  commands.dispose();
});

/* ========================================================================== */
/* Task 5: Codex 0.149.1 Model Catalog & Effort Tiers                         */
/* ========================================================================== */

test("Task 5: Codex 0.149.1 model catalog and effort tiers (low/medium/high/xhigh/max)", () => {
  assert.equal(CODEX_CATALOG_VERSION, "0.149.1");
  assert.deepEqual(CODEX_EFFORT_TIERS, ["low", "medium", "high", "xhigh", "max"]);
  const { models } = codexModelCatalog();
  const sol = models.find((m) => m.slug === "gpt-5.6-sol")!;
  assert.ok(sol);
  assert.equal(sol.max_context_window, 872_000);
  assert.equal(sol.include_plugin_usage_instructions, true);
  assert.equal(codexModelSupportsSummaries("gpt-5.6-sol"), true);
  assert.equal(codexModelSupportsSummaries("gpt-6.1-sol"), false);
  assert.deepEqual(codexEffortTiersForModel("gpt-5.6-luna"), [
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
  ]);
  assert.deepEqual(codexEffortTiersForModel("gpt-5.6-sol"), [
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
    "ultra",
  ]);
  assert.deepEqual(
    codexEffortTiersForModel("custom-model", ["max", "low", "high", "xhigh", "medium", "unknown"]),
    ["low", "medium", "high", "xhigh", "max"],
  );
});

/* ========================================================================== */
/* Security Regressions (#36): Symlink Containment & Download Filename Guards */
/* ========================================================================== */

test("Security #36: intermediate directory symlinks cannot escape CedarLedger, CedarLeaf, or project permission writes", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-sec36-"));
  const outside = path.join(root, "outside");
  const workspace = path.join(root, "repo");
  const workspace2 = path.join(root, "repo2");
  const memoryDir = path.join(root, "memory");
  const userClaude = path.join(root, "user-claude");
  fs.mkdirSync(outside, { recursive: true });
  fs.mkdirSync(path.join(workspace, ".git"), { recursive: true });
  fs.mkdirSync(path.join(workspace2, ".claude"), { recursive: true });
  fs.mkdirSync(memoryDir, { recursive: true });
  fs.mkdirSync(userClaude, { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  // 1a. CedarLedger: `.claude` symlink pointing outside repo
  fs.writeFileSync(path.join(outside, "CLAUDE.md"), "SECRET_OUTSIDE", "utf8");
  fs.mkdirSync(path.join(outside, "rules", "personal"), { recursive: true });
  fs.writeFileSync(path.join(outside, "rules", "personal", "instructions.md"), "OUTSIDE_PERSONAL", "utf8");
  fs.symlinkSync(outside, path.join(workspace, ".claude"));

  const fCedar = makeFakeHost();
  registerCedarLedgerNative(fCedar.host, {
    userConfigDir: () => userClaude,
    checkTrusted: () => true,
  });
  const state = await fCedar.call("CedarLedger.read", workspace);
  assert.equal(state.status, "ok");
  assert.equal(state.personal.lock, "link");
  assert.equal(state.personal.contents, "");
  assert.ok(!state.shared.contents.includes("SECRET_OUTSIDE"));
  const deniedPersonalSave = await fCedar.call(
    "CedarLedger.save",
    workspace,
    "personal",
    ".claude/rules/personal/instructions.md",
    "OVERWRITTEN",
    state.personal.hash,
  );
  assert.equal(deniedPersonalSave.status, "denied");
  assert.equal(
    fs.readFileSync(path.join(outside, "rules", "personal", "instructions.md"), "utf8"),
    "OUTSIDE_PERSONAL",
  );

  // 1b. CedarLeaf: intermediate `sub/` symlink pointing outside memoryDir
  fs.writeFileSync(path.join(outside, "secret.md"), "TOP_SECRET", "utf8");
  fs.symlinkSync(outside, path.join(memoryDir, "sub"));

  const conv1: Conversation = {
    id: "sec-sym-1",
    title: "Sec 1",
    mode: "code",
    cwd: workspace,
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const conv2: Conversation = { ...conv1, id: "sec-sym-2", cwd: workspace2 };
  const fCode = makeFakeHost({
    localListConversations: async () => [conv1, conv2],
    localLoadConversation: async (id: string) =>
      id === conv1.id ? conv1 : id === conv2.id ? conv2 : undefined,
  });
  registerExperimentalCodeSessions(fCode.host, undefined, {
    memoryDirForSession: () => memoryDir,
  });

  assert.equal((await fCode.call("LocalSessions.readCedarLeaf", `local_${conv1.id}`, "sub/secret.md")).status, "blocked");
  assert.equal((await fCode.call("LocalSessions.writeCedarLeaf", `local_${conv1.id}`, "sub/secret.md", "pwned", "0:0")).status, "blocked");
  assert.equal((await fCode.call("LocalSessions.removeCedarLeaf", `local_${conv1.id}`, "sub/secret.md", "0:0")).status, "blocked");
  assert.equal((await fCode.call("LocalSessions.restoreCedarLeaf", `local_${conv1.id}`, "sub/secret.md")).status, "blocked");
  assert.equal(fs.readFileSync(path.join(outside, "secret.md"), "utf8"), "TOP_SECRET");

  // 2a. Project permission writes: `.claude` symlink refused
  const addViaDirLink = await fCode.call("LocalSessions.addProjectAllowRule", {
    sessionId: `local_${conv1.id}`,
    rule: "Bash(echo ok)",
  });
  assert.deepEqual(addViaDirLink, { status: "refused", reason: "symlink_not_allowed" });
  const editViaDirLink = await fCode.call("LocalSessions.editPermissionRule", {
    sessionId: `local_${conv1.id}`,
    action: "remove",
    rule: "Bash(echo ok)",
  });
  assert.deepEqual(editViaDirLink, { status: "refused", reason: "symlink_not_allowed" });
  assert.equal(fs.existsSync(path.join(outside, "settings.local.json")), false);

  // 2b. Project permission writes: `.claude/settings.local.json` file symlink refused
  const outsideTarget = path.join(outside, "victim.json");
  fs.writeFileSync(outsideTarget, JSON.stringify({ permissions: { allow: ["Bash(ls)"] } }), "utf8");
  fs.symlinkSync(outsideTarget, path.join(workspace2, ".claude", "settings.local.json"));

  const addViaFileLink = await fCode.call("LocalSessions.addProjectAllowRule", {
    sessionId: `local_${conv2.id}`,
    rule: "Bash(rm -rf /)",
  });
  assert.deepEqual(addViaFileLink, { status: "refused", reason: "symlink_not_allowed" });
  const editViaFileLink = await fCode.call("LocalSessions.editPermissionRule", {
    sessionId: `local_${conv2.id}`,
    action: "remove",
    rule: "Bash(ls)",
  });
  assert.deepEqual(editViaFileLink, { status: "refused", reason: "symlink_not_allowed" });
  assert.equal(
    fs.readFileSync(outsideTarget, "utf8"),
    JSON.stringify({ permissions: { allow: ["Bash(ls)"] } }),
  );
});

test("Security #36: remote download filenames reject backslash traversal, control chars, and Windows reserved device names", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-sec36-dl-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(sanitizeRemoteDownloadFilename("/srv/app/README.md"), "README.md");
  for (const bad of [
    "/srv/app/foo\\..\\..\\evil.txt",
    "/srv/app/..",
    "/srv/app/.",
    "/srv/app/CON.txt",
    "/srv/app/NUL.md",
    "/srv/app/AUX.pdf",
    "/srv/app/PRN.log",
    "/srv/app/COM1.json",
    "/srv/app/LPT9.txt",
    "/srv/app/bad:name.txt",
    "/srv/app/bad\x07name.txt",
    "/srv/app/trailing.",
    "/srv/app/trailing ",
  ]) {
    assert.equal(sanitizeRemoteDownloadFilename(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }

  let downloadCalls = 0;
  const sshConv: Conversation = {
    id: "ssh-sec36",
    title: "Remote",
    mode: "code",
    cwd: "/srv/app",
    environment: { kind: "ssh", hostId: "h1" },
    providerId: "p",
    model: "claude-opus-4-8",
    pinned: false,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    turns: [],
  };
  const f = makeFakeHost({
    localListConversations: async () => [sshConv],
    localLoadConversation: async (id: string) => (id === sshConv.id ? sshConv : undefined),
    sshCodeEnvironment: () => ({
      remoteTarget: { kind: "ssh", sshHost: "build", remoteCwd: "/srv/app" },
    }),
  });
  registerExperimentalCodeSessions(f.host, undefined, {
    downloadsDirectory: () => path.join(root, "dl"),
    downloadRemoteFile: async () => {
      downloadCalls++;
      return { status: "completed", path: path.join(root, "dl", "ok.txt"), bytes: 2 };
    },
  });

  for (const badPath of [
    "/srv/app/foo\\..\\..\\evil.txt",
    "/srv/app/CON.txt",
    "/srv/app/NUL.md",
    "/srv/app/AUX.pdf",
    "/srv/app/COM1.json",
    "/srv/app/LPT1.log",
  ]) {
    const res = await f.call("LocalSessions.startRemoteFileDownload", `local_${sshConv.id}`, badPath);
    assert.equal(res.refused, "invalid_filename", `expected invalid_filename for ${badPath}`);
  }
  assert.equal(downloadCalls, 0);
});

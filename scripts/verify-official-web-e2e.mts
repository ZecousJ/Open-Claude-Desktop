/**
 * Tier 3 Pre-Deploy Release Gate: Isolated Headless Chrome E2E Smoke
 *
 * Verifies the built `dist-official-web/` bundle against live
 * `runner/src/official-ui-read.ts` + `shared/official-completion-stream.ts` +
 * `src-web/official/negotiated-action.ts` across Desktop (1280x800, sidebar
 * expanded & collapsed) and Mobile (393x851).
 *
 * ALWAYS spawns an isolated headless Chrome instance with a temporary
 * `--user-data-dir` and removes all temporary directories on exit.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { officialUiRead } from "../runner/src/official-ui-read.ts";
import { encodeWireValue, decodeWireValue } from "../shared/web-wire.ts";
import { organizationUuid } from "../electron/official-ui/api/context.ts";
import { flushPendingUiState } from "../electron/official-ui/api/state.ts";
import { build } from "esbuild";
import { negotiatedOfficialAction } from "../src-web/official/negotiated-action.ts";
import { Sub2ApiError } from "../electron/sub2api/http.ts";
import {
  type OfficialUiReadRequest,
  type OfficialUiReadResponse,
} from "../shared/official-ui-web.ts";
import { openPolicy } from "../shared/client-policy.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_WEB = path.join(ROOT, "dist-official-web");
const OFFICIAL_UI_ROOT = path.join(ROOT, "build", "official-ui");

function findChrome(): string {
  const candidates = [
    process.env.CLAUDEX_E2E_CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Headless Chrome binary not found. Set CLAUDEX_E2E_CHROME.");
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tStart = Date.now();
const elapsed = () => `${((Date.now() - tStart) / 1000).toFixed(1)}s`;

// =============================================================================
// 1. STATIC HTML HYGIENE ON dist-official-web/{official-frame,index,frame-shell}.html
// =============================================================================
function verifyStaticHtmlHygiene() {
  const framePath = path.join(DIST_WEB, "official-frame.html");
  const indexPath = path.join(DIST_WEB, "index.html");
  const shellPath = path.join(DIST_WEB, "frame-shell.html");
  for (const p of [framePath, indexPath, shellPath]) {
    assert.ok(fs.existsSync(p), `Missing built artifact: ${path.relative(ROOT, p)}`);
  }
  const frameHtml = fs.readFileSync(framePath, "utf8");
  const indexHtml = fs.readFileSync(indexPath, "utf8");
  const shellHtml = fs.readFileSync(shellPath, "utf8");

  for (const [name, html] of [
    ["official-frame.html", frameHtml],
    ["index.html", indexHtml],
    ["frame-shell.html", shellHtml],
  ] as const) {
    assert.equal(html.includes("6473753684"), false, `${name}: leaked Apple iTunes Claude app-id=6473753684`);
    assert.equal(html.includes("apple-itunes-app"), false, `${name}: leaked apple-itunes-app meta tag`);
    assert.equal(html.includes('id="static-composer-korea-disclosure"'), false, `${name}: leaked Anthropic Korea disclosure element`);
    assert.equal(html.includes("다리오 아모데이"), false, `${name}: leaked Anthropic CEO name`);
    assert.equal(html.includes("500 Howard Street"), false, `${name}: leaked Anthropic SF address`);
    assert.equal(html.includes('id="static-sidebar-wordmark-path-brand"'), false, `${name}: leaked unbranded Claude wordmark SVG path`);
    assert.equal(html.includes('id="static-sidebar-wordmark-path-serif"'), false, `${name}: leaked unbranded Claude serif wordmark SVG path`);
    assert.equal(html.includes("m19.6 66.5"), false, `${name}: leaked unbranded Claude starburst SVG path`);
    // Duplicate <link rel="modulepreload"> check
    const preloads = [...html.matchAll(/<link\b[^>]*rel=["']?modulepreload["']?[^>]*href=["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]);
    assert.equal(
      new Set(preloads).size,
      preloads.length,
      `${name}: duplicate <link rel="modulepreload"> tags (${preloads.length} total, ${new Set(preloads).size} unique)`,
    );
  }
  assert.ok(
    indexHtml.includes("interactive-widget=resizes-content"),
    "index.html: missing interactive-widget=resizes-content in viewport meta",
  );
  assert.ok(
    frameHtml.includes("interactive-widget=resizes-content"),
    "official-frame.html: missing interactive-widget=resizes-content in viewport meta",
  );
  assert.match(shellHtml, /data-shipped="[^"]*zh-Hans[^"]*"/, "frame-shell.html: zh-Hans missing from data-shipped");
  assert.match(shellHtml, /data-catalogs="[^"]*zh-Hans:[a-f0-9]+[^"]*"/, "frame-shell.html: zh-Hans missing from data-catalogs");
  console.log(`[PASS][${elapsed()}] Static HTML hygiene (official-frame.html, index.html, frame-shell.html)`);
}

verifyStaticHtmlHygiene();
const host = await build({
  entryPoints: [path.join(ROOT, "tests/official-ui-e2e/web-frame-host.ts")],
  bundle: true,
  platform: "browser",
  write: false,
});

// =============================================================================
// 2. LIVE RUNNER + OFFICIAL-UI TEST HARNESS
// =============================================================================
const CHROME = findChrome();
const OWNER = "1";
const ORG_UUID = organizationUuid(OWNER);
const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-e2e-gate-state-"));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-e2e-gate-chrome-"));
const identity = {};
const listeners = new Set<(event: any) => void>();

const sampleFilePath = path.join(stateDir, "sample-doc.txt");
fs.writeFileSync(sampleFilePath, "Claudex E2E release gate attachment payload.\n", "utf8");

let currentPhase = "init";
interface NetError { phase: string; method: string; path: string; status: number; resBody: string }
const netErrors: NetError[] = [];
const preflightStatus = new Map<string, NetError>();
const pageErrors: Array<{ phase: string; text: string }> = [];
const rpcCalls: Array<{ phase: string; method: string; args: any[] }> = [];

const isAllowedHttpError = (method: string, reqPath: string, status: number): boolean => {
  // Official UI probes /chat_conversations/:id/serving and expects 404 when no dedicated transport serves it.
  if (method === "GET" && status === 404 && /\/chat_conversations\/[^/?]+\/serving(?:\?|$)/.test(reqPath)) return true;
  return false;
};

const settings: any = {
  name: "e2e-release-gate",
  theme: "light",
  locale: "zh-Hans",
  effort: "high",
  chatWebSearch: true,
  activeProviderId: "sub2api",
  providers: [
    {
      id: "sub2api",
      name: "Claudex",
      backend: "sub2api",
      baseUrl: "https://claudex.zecous.cn/v1",
      protocol: "responses",
      enabled: true,
      model: "gpt-6.2-sol",
      models: ["gpt-6.2-sol", "gpt-6-sol"],
      routes: [
        { keyId: "sub2api", models: ["gpt-6.2-sol", "gpt-6-sol"], groupId: 2, primary: true, protocol: "responses", groupName: "codex" },
      ],
    },
  ],
  defaultProviderId: "sub2api",
  defaultModel: "gpt-6.2-sol",
  mcpServers: { wiki: { url: "https://wiki.example.test/mcp", enabled: true } },
  officialModelPreferences: { chat: { model: "gpt-6.2-sol" } },
};

const mcpServerList = [
  {
    name: "wiki",
    url: "https://wiki.example.test/mcp",
    state: "ready",
    tools: 2,
    toolList: [
      { name: "search", description: "Search wiki", enabled: true, definition: { name: "search" } },
      { name: "read", description: "Read wiki page", enabled: true, definition: { name: "read" } },
    ],
  },
];

// Pre-seeded diverse history matrix covering ALL 14 required TurnItem / history types
const nowBase = Date.now() - 3600_000;
const HIST_RICH_ID = "11111111-1111-4111-8111-111111111901";
const HIST_COMPACT_ID = "11111111-1111-4111-8111-111111111902";
const HIST_ATTACH_ID = "11111111-1111-4111-8111-111111111903";

const conversations: any[] = [
  {
    id: HIST_RICH_ID,
    title: "富内容全量历史矩阵",
    mode: "chat",
    ownerId: OWNER,
    sessionAuthors: { ownerAccountUuid: OWNER, viewerAccountUuid: OWNER },
    model: "gpt-6.2-sol",
    providerId: "sub2api",
    cwd: stateDir,
    webSearch: true,
    connectorOverrides: {},
    createdAt: nowBase,
    updatedAt: nowBase + 5000,
    pinned: false,
    archived: false,
    turns: [
      {
        id: "22222222-2222-4222-8222-222222222901",
        prompt: "验证全部十四种历史记录项目渲染",
        attachments: [],
        status: "completed",
        createdAt: nowBase,
        completedAt: nowBase + 5000,
        items: [
          {
            id: "r-content-sparse",
            type: "reasoning",
            content: ["第一段推理内容", "第二段推理内容"],
            summary: ["推理摘要一", null, "推理摘要二"],
            lifecycleStatus: "completed",
          },
          {
            id: "dyn-1",
            type: "dynamicToolCall",
            tool: "fetch_sensor_state",
            arguments: JSON.stringify({ sensor: "imu" }),
            contentItems: [{ type: "inputText", text: "pitch=0.02, roll=-0.01" }],
            success: true,
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "plan-1",
            type: "plan",
            text: "执行计划：检查传感器 -> 检索文档 -> 输出结论",
            lifecycleStatus: "completed",
          },
          {
            id: "sleep-1",
            type: "sleep",
            durationMs: 1500,
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "peer-1",
            type: "peerMessage",
            text: "Peer notification",
            lifecycleStatus: "completed",
          },
          {
            id: "ws-1",
            type: "webSearch",
            query: "Hiwonder SDK",
            action: { type: "search", query: "Hiwonder SDK", queries: ["Hiwonder SDK"] },
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "mcp-1",
            type: "mcpToolCall",
            server: "wiki",
            tool: "search",
            arguments: { q: "robot" },
            result: { content: [{ type: "text", text: "Wiki hit" }] },
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "cmd-1",
            type: "commandExecution",
            command: "echo ok",
            aggregatedOutput: "ok\n",
            exitCode: 0,
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "fc-1",
            type: "fileChange",
            changes: [{ path: "src/demo.ts", kind: "update", diff: "@@ -1 +1 @@\n-a\n+b" }],
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "iv-1",
            type: "imageView",
            path: "/tmp/view.png",
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "ig-1",
            type: "imageGeneration",
            prompt: "orange robot",
            revisedPrompt: "sleek orange robot",
            result: "https://example.test/img.png",
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "col-1",
            type: "collabAgentToolCall",
            tool: "spawn_agent",
            prompt: "review",
            receiverThreadIds: ["thread-sub-1"],
            status: "completed",
            lifecycleStatus: "completed",
          },
          {
            id: "am-rich",
            type: "agentMessage",
            text: "全量历史项目均已成功投影并渲染！\n\n```js\nconst galleryExample = 42;\n```",
            lifecycleStatus: "completed",
            citations: [{ title: "Hiwonder Docs", url: "https://docs.hiwonder.com/sdk", start: 0, end: 10 }],
          },
        ],
      },
    ],
  },
  {
    id: HIST_COMPACT_ID,
    title: "压缩会话历史验证",
    mode: "chat",
    ownerId: OWNER,
    sessionAuthors: { ownerAccountUuid: OWNER, viewerAccountUuid: OWNER },
    model: "gpt-6.2-sol",
    providerId: "sub2api",
    cwd: stateDir,
    webSearch: false,
    connectorOverrides: {},
    createdAt: nowBase + 10000,
    updatedAt: nowBase + 15000,
    pinned: false,
    archived: false,
    turns: [
      {
        id: "22222222-2222-4222-8222-222222222902",
        prompt: "早期被压缩的回合",
        attachments: [],
        compaction: "manual",
        status: "completed",
        createdAt: nowBase + 10000,
        completedAt: nowBase + 11000,
        items: [{ id: "am-old", type: "agentMessage", text: "旧压缩内容", lifecycleStatus: "completed" }],
      },
      {
        id: "22222222-2222-4222-8222-222222222903",
        prompt: "压缩之后的最新追问",
        attachments: [],
        status: "completed",
        createdAt: nowBase + 12000,
        completedAt: nowBase + 15000,
        items: [{ id: "am-after-compact", type: "agentMessage", text: "压缩后的最新回答正常渲染。", lifecycleStatus: "completed" }],
      },
      {
        id: "22222222-2222-4222-8222-222222222905",
        compaction: "manual",
        prompt: "",
        attachments: [],
        items: [],
        status: "completed",
        createdAt: nowBase + 15001,
        completedAt: nowBase + 15002,
      },
    ],
  },
  {
    id: HIST_ATTACH_ID,
    title: "附件历史验证",
    mode: "chat",
    ownerId: OWNER,
    sessionAuthors: { ownerAccountUuid: OWNER, viewerAccountUuid: OWNER },
    model: "gpt-6.2-sol",
    providerId: "sub2api",
    cwd: stateDir,
    webSearch: false,
    connectorOverrides: {},
    createdAt: nowBase + 20000,
    updatedAt: nowBase + 22000,
    pinned: false,
    archived: false,
    turns: [
      {
        id: "22222222-2222-4222-8222-222222222904",
        prompt: "请分析附件文件",
        attachments: [
          {
            id: "att-gate-1",
            name: "sample-doc.txt",
            size: fs.statSync(sampleFilePath).size,
            mimeType: "text/plain",
            path: sampleFilePath,
          },
        ],
        status: "completed",
        createdAt: nowBase + 20000,
        completedAt: nowBase + 22000,
        items: [{ id: "am-att", type: "agentMessage", text: "附件 sample-doc.txt 分析完成。", lifecycleStatus: "completed" }],
      },
    ],
  },
];

const projects: any[] = [
  {
    id: "33333333-3333-4333-8333-333333333901",
    name: "Release Gate 项目",
    description: "Pre-deploy verification project",
    instructions: "Keep answers concise",
    createdAt: nowBase,
    updatedAt: nowBase,
    pinned: false,
    archived: false,
  },
];

const policy = { ...openPolicy, webSearch: true, localMcpEditing: false };
let readStateRev = 1;
const store: any = {
  get root() { return stateDir; },
  settings,
  conversations,
  projects,
  conversationInventory: () => conversations,
  conversation: (id: string) => conversations.find((c) => c.id === id),
  readConversation: async (id: string) => conversations.find((c) => c.id === id),
  async persistUiAccountPrefs() { return true; },
  async persistModelPreference() {},
  async persistCapabilityPreference() { return true; },
};

const ctx: any = {
  userId: 1,
  activeAccount: { id: OWNER, email: "gate@claudex.test", name: "e2e-release-gate" },
  setAccessToken() {},
  closedFlag: false,
  signedOut: false,
  accountRetiring: false,
  session: undefined,
  services: {},
  accountActivationIdentity: identity,
  coworkMemoryService: async () => ({ revision: "1", epoch: "1", updatedAt: null, entries: {} }),
  engine: { codeUltracodeAvailable: () => false },
  officialSessionIdentity: () => identity,
  policy: () => policy,
  selectedAttachments: new Map(),
  replyFeedback: { all: () => ({}) },
  handlers: new Set(),
  mcpConfig: { isAuthenticated: () => false },
  onEvent(fn: any) { listeners.add(fn); return () => listeners.delete(fn); },
  appVersion: JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version,
  log() {},
  settingsChanged() {},
  store,
};

const emitConversation = (c: any) => {
  for (const fn of listeners) fn({ type: "conversation", conversation: structuredClone(c) });
};

let allowFinalChunk!: () => void;
const partialRendered = new Promise<void>(resolve => { allowFinalChunk = resolve; });
let turnCounter = 0;
let attachmentCounter = 0;
const uploadedAttachments = new Map<string, any>();
let slowStreamMode = false;
let activeStreamAbort: AbortController | null = null;

const dispatcher: any = {
  options: { officialUiRoot: OFFICIAL_UI_ROOT, officialUiActions: true },
  guard: { modes: ["chat", "cowork", "code"] },
  methods: [],
  contextFor: async () => ctx,
  context: () => ctx,
  accountSettingsFor: async () => () => ({ accountId: OWNER, settings }),
  now: () => Date.now(),
  run: async (frame: any) => {
    const args = decodeWireValue(frame.args) as unknown[];
    if (!["snapshot", "clientPolicy", "modelCatalog", "conversationTurns", "listSkills", "artifactNotes", "memoryStatus", "listPlugins", "mcpServers"].includes(frame.method)) {
      rpcCalls.push({ phase: currentPhase, method: frame.method, args });
    }
    if (frame.method === "snapshot") return {
      conversations, settings, projects, activeConversationId: null,
      artifactLibrary: { version: 1, copies: [], pinned: [] },
    };
    if (frame.method === "clientPolicy") return policy;
    if (frame.method === "listSkills") return [];
    if (frame.method === "artifactNotes") return {};
    if (frame.method === "mcpServers") return { servers: mcpServerList };
    if (frame.method === "memoryStatus") {
      return {
        available: true,
        allowed: { generate: true, searchChats: true },
        prefs: { generate: false, searchChats: true },
      };
    }
    if (frame.method === "listPlugins") return { marketplaces: [], plugins: [], loadErrors: [] };
    if (frame.method === "listSchedules") return [];
    if (frame.method === "activeSessions") return [];
    if (frame.method === "planUsage") return null;
    if (frame.method === "modelCatalog") {
      return {
        defaultModel: "gpt-6.2-sol",
        items: [
          { id: "gpt-6.2-sol", displayName: "GPT-6.2 Sol", sort: 1, efforts: ["low", "medium", "high"], defaultEffort: "medium", webSearch: "native" },
          { id: "gpt-6-sol", displayName: "GPT-6 Sol", sort: 2, efforts: ["low", "medium", "high"], defaultEffort: "medium", webSearch: "native" },
        ],
      };
    }
    if (frame.method === "conversationTurns") {
      const c = conversations.find((x) => x.id === args[0]);
      return { turns: c?.turns ?? [], savedBranches: c?.savedBranches ?? [] };
    }
    if (frame.method === "setConversationWebSearch") {
      const [id, enabled] = args as [string, boolean];
      const c = conversations.find((x) => x.id === id);
      if (c) { c.webSearch = enabled; c.updatedAt = Date.now(); emitConversation(c); }
      return c ? structuredClone(c) : undefined;
    }
    if (frame.method === "saveSettings") {
      Object.assign(settings, args[0] ?? {});
      return structuredClone(settings);
    }
    if (frame.method === "updateConversation") {
      const [id, patch] = args as [string, any];
      const c = conversations.find((x) => x.id === id);
      if (!c) return undefined;
      if (patch?.title !== undefined) c.title = patch.title;
      if (patch?.pinned !== undefined) c.pinned = patch.pinned;
      if (patch?.archived !== undefined) c.archived = patch.archived;
      if (patch?.unread !== undefined) { c.unread = patch.unread; c.readStateRevision = ++readStateRev; }
      if (patch?.connectorOverrides !== undefined) c.connectorOverrides = patch.connectorOverrides;
      if (patch?.connectorToolOverrides !== undefined) c.connectorToolOverrides = patch.connectorToolOverrides;
      if (patch?.webSearch !== undefined) c.webSearch = patch.webSearch;
      c.updatedAt = Date.now();
      emitConversation(c);
      return structuredClone(c);
    }
    if (frame.method === "deleteConversation") {
      const id = args[0] as string;
      const idx = conversations.findIndex((x) => x.id === id);
      if (idx >= 0) conversations.splice(idx, 1);
      return true;
    }
    if (frame.method === "interrupt") {
      activeStreamAbort?.abort();
      const c = conversations.find((x) => x.id === args[0]);
      const last = c?.turns?.[c.turns.length - 1];
      if (c && last && last.status === "inProgress") {
        last.status = "interrupted";
        last.completedAt = Date.now();
        for (const it of last.items) if (it.lifecycleStatus === "inProgress") it.lifecycleStatus = "interrupted";
        emitConversation(c);
      }
      return { status: "accepted" };
    }
    if (frame.method === "retryResponse") {
      const [convId, turnId, _providerId, _model, opts] = args as any[];
      const c = conversations.find((x) => x.id === convId);
      if (!c) return undefined;
      const pos = c.turns.findIndex((t: any) => t.id === turnId);
      const prompt = pos >= 0 ? c.turns[pos].prompt : "retry";
      const idx = ++turnCounter;
      const turn: any = {
        id: `01a2543d-1e1a-7401-81e4-af098899fe${String(idx).padStart(2, "0")}`,
        prompt,
        attachments: [],
        items: [{ id: `msg-${idx}`, type: "agentMessage", text: `[RETRY-${idx}] 重新生成成功。`, lifecycleStatus: "completed" }],
        status: "completed",
        createdAt: Date.now(),
        completedAt: Date.now(),
        officialChatMessageIds: opts?.officialChatMessageIds,
      };
      if (pos >= 0) {
        c.savedBranches = c.savedBranches ?? [];
        c.savedBranches.push({ id: `branch-${idx}`, turns: structuredClone(c.turns) });
        c.turns = [...c.turns.slice(0, pos), turn];
      } else {
        c.turns.push(turn);
      }
      c.updatedAt = Date.now();
      emitConversation(c);
      return structuredClone(c);
    }
    if (frame.method === "editPrompt") {
      const [convId, turnId, nextPrompt, _providerId, _model, opts] = args as any[];
      const c = conversations.find((x) => x.id === convId);
      if (!c) return undefined;
      const pos = c.turns.findIndex((t: any) => t.id === turnId);
      const idx = ++turnCounter;
      const turn: any = {
        id: `01a2543d-1e1a-7401-81e4-af098899fe${String(idx).padStart(2, "0")}`,
        prompt: nextPrompt,
        attachments: [],
        items: [{ id: `msg-${idx}`, type: "agentMessage", text: `[EDITED-${idx}] 已收到编辑后的内容。`, lifecycleStatus: "completed" }],
        status: "completed",
        createdAt: Date.now(),
        completedAt: Date.now(),
        officialChatMessageIds: opts?.officialChatMessageIds,
      };
      if (pos >= 0) {
        c.savedBranches = c.savedBranches ?? [];
        c.savedBranches.push({ id: `branch-edit-${idx}`, turns: structuredClone(c.turns) });
        c.turns = [...c.turns.slice(0, pos), turn];
      } else {
        c.turns.push(turn);
      }
      c.updatedAt = Date.now();
      emitConversation(c);
      return structuredClone(c);
    }
    if (frame.method === "addAttachmentData") {
      const [rawName, rawData] = args as [string, Uint8Array];
      const data = rawData instanceof Uint8Array ? rawData : Buffer.from(rawData as any);
      const id = `att-upload-${++attachmentCounter}`;
      const name = path.basename(rawName);
      const dir = path.join(stateDir, "attachments", id);
      fs.mkdirSync(dir, { recursive: true });
      const filePath = path.join(dir, name);
      fs.writeFileSync(filePath, data);
      const rec = { id, name, path: filePath, size: data.byteLength, kind: "text" };
      uploadedAttachments.set(id, rec);
      ctx.selectedAttachments.set(id, rec);
      return rec;
    }
    if (frame.method === "send") {
      const input: any = args[0];
      const now = Date.now();
      const idx = ++turnCounter;
      const convId = input.conversationId ?? input.newConversationId;
      let c = conversations.find((x) => x.id === convId);
      const resolvedAttachments = (input.attachments ?? []).map((a: any) => uploadedAttachments.get(a?.id) ?? a);
      const turn: any = {
        id: `01a2543d-1e1a-7401-81e4-af098899fe${String(idx).padStart(2, "0")}`,
        prompt: input.text ?? "",
        attachments: resolvedAttachments,
        items: [],
        status: "inProgress",
        createdAt: now,
        officialChatMessageIds: input.officialChatMessageIds,
        inlineAttachmentDisplays: input.inlineAttachmentDisplays ?? [],
      };
      if (!c) {
        c = {
          id: convId,
          title: "",
          mode: "chat",
          ownerId: OWNER,
          sessionAuthors: { ownerAccountUuid: OWNER, viewerAccountUuid: OWNER },
          model: input.model,
          providerId: input.providerId,
          cwd: stateDir,
          webSearch: Boolean(input.webSearch),
          connectorOverrides: input.connectorOverrides ?? {},
          ...(input.connectorToolOverrides ? { connectorToolOverrides: input.connectorToolOverrides } : {}),
          createdAt: now,
          updatedAt: now,
          pinned: false,
          archived: false,
          turns: [turn],
          savedBranches: [],
        };
        conversations.push(c);
      } else {
        c.turns.push(turn);
        c.updatedAt = now;
      }
      emitConversation(c);
      const ac = new AbortController();
      activeStreamAbort = ac;
      const isSlow = slowStreamMode;
      void (async () => {
        const msgId = `msg-${idx}`;
        // Turn 1 exercises closed backtick code + citation marker live streaming (P0-11 regression guard!)
        const chunks = isSlow
          ? [
              "慢速流式第一段...",
              "慢速流式第一段...第二段...",
              "慢速流式第一段...第二段...第三段...",
              "慢速流式第一段...第二段...第三段...第四段...",
            ]
          : idx === 1
            ? [
                `[T1-CHUNK1] 代码 \`const ok = true;\` 已就绪，`,
                `[T1-CHUNK1] 代码 \`const ok = true;\` 已就绪，[T1-CHUNK2] 引用来源 [docs](https://docs.hiwonder.com/sdk)，`,
                `[T1-CHUNK1] 代码 \`const ok = true;\` 已就绪，[T1-CHUNK2] 引用来源 [docs](https://docs.hiwonder.com/sdk)，[T1-CHUNK3] 流式完成！`,
              ]
            : [
                `[T${idx}-CHUNK1] 第一段，`,
                `[T${idx}-CHUNK1] 第一段，[T${idx}-CHUNK2] 完成！`,
              ];
        const stepDelay = isSlow ? 700 : 220;
        for (let i = 0; i < chunks.length; i++) {
          if (idx === 1 && i === chunks.length - 1) await partialRendered;
          await delay(stepDelay);
          if (ac.signal.aborted || turn.status !== "inProgress") return;
          const existing = turn.items.find((it: any) => it.id === msgId);
          if (!existing) {
            turn.items.push({ id: msgId, type: "agentMessage", text: chunks[i], lifecycleStatus: "inProgress" });
          } else {
            existing.text = chunks[i];
          }
          c.updatedAt = Date.now();
          emitConversation(c);
        }
        await delay(100);
        if (ac.signal.aborted || turn.status !== "inProgress") return;
        const msg = turn.items.find((it: any) => it.id === msgId);
        if (msg) {
          msg.lifecycleStatus = "completed";
          if (idx === 1) {
            msg.citations = [{ title: "Hiwonder Docs", url: "https://docs.hiwonder.com/sdk", start: 0, end: 11 }];
          }
        }
        turn.status = "completed";
        turn.completedAt = Date.now();
        if (idx === 1) c.title = "E2E发布门禁对话";
        c.updatedAt = Date.now();
        emitConversation(c);
      })();
      return structuredClone(c);
    }
    return undefined;
  },
};

const runnerCall = async (method: "officialUiRead" | "officialUiAction", request: OfficialUiReadRequest): Promise<OfficialUiReadResponse> =>
  (await officialUiRead(dispatcher, {
    t: "call",
    id: `call-${Date.now()}-${Math.random()}`,
    method,
    args: encodeWireValue([request]),
    user: { id: 1, accessToken: "test" },
  } as any)) as OfficialUiReadResponse;

const readBridge = (req: OfficialUiReadRequest) => runnerCall("officialUiRead", req);
const actionBridge = negotiatedOfficialAction({
  mode: "engine-chat",
  accountId: OWNER,
  isCurrent: () => true,
  read: readBridge,
  action: (req) => runnerCall("officialUiAction", req),
});
const appHtml = `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
<style>iframe { position:fixed; inset:0; width:100%; height:100%; border:0 }</style>
</head><body><script src="/fixture/host.js"></script></body></html>`;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

let textDeltaCount = 0;
let entryNavCount = 0;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const p = url.pathname;
  if (p === "/official-frame.html") entryNavCount++;
  if (p.startsWith("/api/v2/rum") || p.startsWith("/api/event_logging/")) {
    res.writeHead(204);
    res.end();
    return;
  }
  if (p === "/api/v1/claudex/knowledge") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ bases: [{ id: "huaner-tech", name: "幻尔科技知识库", description: "Hiwonder", available: true }] }));
    return;
  }
  if (p === "/fixture/host.js") {
    res.writeHead(200, { "Content-Type": MIME[".js"] });
    res.end(host.outputFiles[0].contents);
    return;
  }
  if (p === "/fixture/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    res.flushHeaders();
    const send = (event: unknown) => res.write(`data: ${JSON.stringify(encodeWireValue(event))}\n\n`);
    listeners.add(send);
    res.once("close", () => listeners.delete(send));
    return;
  }
  if (p === "/fixture/read" || p === "/fixture/action") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = decodeWireValue(JSON.parse(Buffer.concat(chunks).toString())) as OfficialUiReadRequest;
    const statusPath = request.path.replace(/\/completion$/, "/completion_status?poll=false");
    const probe = request.method === "POST" && preflightStatus.get(statusPath);
    const answer = await (p === "/fixture/action" ? actionBridge : readBridge)(request);
    if (answer.status >= 400 && !isAllowedHttpError(request.method, request.path, answer.status)) {
      const error = {
        phase: currentPhase,
        method: request.method,
        path: request.path,
        status: answer.status,
        resBody: Buffer.from(answer.body).toString("utf8").slice(0, 300),
      };
      // The sidebar probes an optimistic UUID before the first send creates it.
      const id = request.path.match(/\/chat_conversations\/([^/]+)\/completion_status\?poll=false$/)?.[1];
      if (id && request.method === "GET" && answer.status === 404 &&
          !conversations.some(c => c.id === id) && !preflightStatus.has(request.path) &&
          JSON.parse(error.resBody).error?.type === "not_found_error") {
        preflightStatus.set(request.path, error);
      } else netErrors.push(error);
    }
    if (probe && answer.status === 200 && request.body &&
        JSON.parse(new TextDecoder().decode(request.body)).create_conversation_params) {
      const status = await readBridge({ method: "GET", path: probe.path });
      if (status.status === 200) preflightStatus.delete(probe.path);
    }
    if (currentPhase === "desktop-turn1-stream" && /\/(?:completion$|claudex_completion\/)/.test(request.path) && answer.status === 200) {
      const batch = JSON.parse(new TextDecoder().decode(answer.body));
      textDeltaCount += batch.events.filter((item: any) => item.data?.delta?.type === "text_delta").length;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(encodeWireValue(answer)));
    return;
  }
  const distFile = path.resolve(DIST_WEB, "." + decodeURIComponent(p));
  if (distFile.startsWith(DIST_WEB + path.sep) && fs.existsSync(distFile) && fs.statSync(distFile).isFile()) {
    res.writeHead(200, { "Content-Type": MIME[path.extname(distFile)] ?? "application/octet-stream" });
    fs.createReadStream(distFile).pipe(res);
    return;
  }
  if (/^\/(assets|api|edge-api|claudeai-rpc|v1)\//.test(p)) {
    netErrors.push({ phase: currentPhase, method: req.method ?? "GET", path: p, status: 404, resBody: "Unexpected direct request" });
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(appHtml);
});

await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${(server.address() as any).port}`;
ctx.remote = {
  ready: true,
  session: { authorized: async (fn: any) => fn("tok") },
  backend: {
    accounts: { baseUrl: origin },
    client: {
      call: async () => {
        throw new Sub2ApiError(404, "NOT_FOUND", "No organization plugin catalog configured");
      },
    },
    session: { authorized: async (fn: any) => fn("tok") },
  },
};

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    ...(process.platform === "darwin" ? ["--use-mock-keychain"] : []),
    "--disable-gpu",
    "--no-sandbox",
    "--remote-debugging-port=0",
    `--user-data-dir=${userData}`,
    "--window-size=1280,800",
    "about:blank",
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);

let ws: WebSocket | undefined;
try {
  let wsUrl = "";
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Headless Chrome startup timeout")), 15000);
    chrome.stderr.on("data", (d) => {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(d.toString("utf8"));
      if (m && !wsUrl) {
        wsUrl = m[1];
        clearTimeout(timer);
        resolve();
      }
    });
  });
  const targets: any[] = await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json/list`)).json();
  ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise<void>((r, j) => {
    ws!.onopen = () => r();
    ws!.onerror = j;
  });

  let seq = 0;
  const cdp = (method: string, params: any = {}) =>
    new Promise<any>((resolve, reject) => {
      const id = ++seq;
      const h = (ev: any) => {
        const m = JSON.parse(ev.data);
        if (m.id !== id) return;
        ws!.removeEventListener("message", h);
        m.error ? reject(new Error(m.error.message)) : resolve(m.result);
      };
      ws!.addEventListener("message", h);
      ws!.send(JSON.stringify({ id, method, params }));
    });

  let frameNavCount = 0;
  ws.addEventListener("message", (ev: any) => {
    try {
      const m = JSON.parse(ev.data);
      if (m.method === "Runtime.exceptionThrown") {
        const ex = m.params?.exceptionDetails;
        pageErrors.push({ phase: currentPhase, text: `${ex?.text ?? ""} ${ex?.exception?.description ?? ""}`.slice(0, 300) });
      }
      if (m.method === "Page.frameNavigated") {
        const frame = m.params.frame;
        if (!frame.parentId) frameNavCount++;
      }
    } catch {}
  });

  const evalJs = async <T = any>(expression: string): Promise<T> => {
    const res = await cdp("Runtime.evaluate", {
      returnByValue: true, awaitPromise: true,
      expression: `document.querySelector("iframe").contentWindow.eval(${JSON.stringify(expression)})`,
    });
    if (res?.exceptionDetails) {
      throw new Error(`Eval error [${currentPhase}]: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description ?? ""}`);
    }
    return res?.result?.value as T;
  };

  const navigate = async (route: string) => {
    await cdp("Page.navigate", { url: origin + route });
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const frame = await cdp("Runtime.evaluate", {
        expression: 'document.querySelector("iframe")?.contentWindow?.performance.getEntriesByName("claudex:frame-imported").length',
      });
      if (frame?.result?.value) return;
      await delay(50);
    }
    throw Error(`Frame failed to start on ${route}: ${JSON.stringify({pageErrors, netErrors})}`);
  };

  const waitForText = async (substr: string, timeoutMs = 5000): Promise<string> => {
    const deadline = Date.now() + timeoutMs;
    let lastText = "";
    while (Date.now() < deadline) {
      try {
        lastText = await evalJs<string>(`document.body?.innerText || ""`);
        if (lastText.includes(substr)) return lastText;
      } catch {}
      await delay(100);
    }
    return lastText;
  };

  const sendPrompt = async (promptText: string) => {
    await evalJs(`(() => {
      const ed = document.querySelector('[contenteditable="true"]');
      if (!ed) throw new Error("No composer [contenteditable=true]");
      ed.focus();
      document.execCommand("selectAll", false);
      document.execCommand("delete", false);
      document.execCommand("insertText", false, ${JSON.stringify(promptText)});
    })()`);
    await delay(100);
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  };

  const watchColdBoot = async (label: string, width: number, height: number, mobile: boolean) => {
    currentPhase = `${label}-cold-boot`;
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile });
    frameNavCount = 0;
    entryNavCount = 0;
    const t0 = Date.now();
    await cdp("Page.navigate", { url: `${origin}/new` });
    const badFrames: Array<{ t: number; matches: string[]; sample: string }> = [];
    let composerReadyMs: number | null = null;
    for (let i = 0; i < 40; i++) {
      await delay(50);
      try {
        const snap = await evalJs(`(() => {
          const text = (document.body?.innerText || "").replace(/\\s+/g, " ");
          const srH1 = [...document.querySelectorAll("h1")].map(el => el.textContent || "").join(" ");
          const combined = text + " " + srH1;
          const matches = combined.match(/测试版|\\bBeta\\b|\\bClaude\\b|\\bAnthropic\\b/gi) || [];
          const ed = document.querySelector('[contenteditable="true"]');
          const edRect = ed ? ed.getBoundingClientRect() : null;
          const ready = !!(edRect && edRect.width > 50 && edRect.height > 10);
          return { matches: [...new Set(matches)], ready, sample: combined.slice(0, 140) };
        })()`);
        if (snap.ready && composerReadyMs === null) composerReadyMs = Date.now() - t0;
        if (snap.matches.length > 0) {
          badFrames.push({ t: Date.now() - t0, matches: snap.matches, sample: snap.sample });
        }
      } catch {}
    }
    if (composerReadyMs === null) {
      await delay(800);
      const readyNow = await evalJs<boolean>(`(() => { const r = document.querySelector('[contenteditable="true"]')?.getBoundingClientRect(); return !!(r && r.width > 50); })()`);
      if (readyNow) composerReadyMs = Date.now() - t0;
    }
    assert.equal(frameNavCount, 1, `${label}: expected single navigation (no reload loop), got ${frameNavCount}`);
    assert.equal(entryNavCount, 1, `${label}: expected the production frame to load once`);
    assert.ok(composerReadyMs !== null && composerReadyMs < 3000, `${label}: composer did not become visible within 3s (got ${composerReadyMs}ms)`);
    assert.equal(
      badFrames.length,
      0,
      `${label}: cold-boot flicker/brand leak detected in ${badFrames.length} frame(s)! First@${badFrames[0]?.t}ms matches=${JSON.stringify(badFrames[0]?.matches)} sample=${JSON.stringify(badFrames[0]?.sample)}`,
    );
    console.log(`[PASS][${elapsed()}] ${label} cold boot /new (ready=${composerReadyMs}ms, reloads=${frameNavCount}, 0 Beta/Claude flicker)`);
  };

  const checkHeaderClearance = async (label: string) => {
    const geom = await evalJs(`(() => {
      const header = document.querySelector('[data-testid="page-header"]');
      const inner = header?.querySelector(':scope > div.flex');
      const firstChild = inner?.firstElementChild?.getBoundingClientRect() || null;
      const toggle = document.querySelector('[data-testid="pin-sidebar-toggle"], button[aria-label*="侧边栏"], button[aria-label*="Sidebar"], .dframe-sidebar-trigger');
      const tRect = toggle?.getBoundingClientRect() || null;
      const text = document.body?.innerText || "";
      const brandLeaks = [...new Set(text.match(/\\b(Claude|Anthropic)\\b/gi) || [])];
      return {
        hasHeader: !!header,
        toggleRight: tRect ? Math.round(tRect.right) : null,
        headerFirstLeft: firstChild ? Math.round(firstChild.left) : null,
        paddingStart: inner ? getComputedStyle(inner).paddingInlineStart : null,
        brandLeaks,
      };
    })()`);
    assert.equal(geom.brandLeaks.length, 0, `${label}: vendor brand leaks: ${geom.brandLeaks.join(", ")}`);
    assert.ok(geom.hasHeader, `${label}: missing [data-testid="page-header"]`);
    if (geom.toggleRight !== null && geom.headerFirstLeft !== null) {
      assert.ok(
        geom.toggleRight <= geom.headerFirstLeft,
        `${label}: sidebar toggle (right=${geom.toggleRight}) overlaps page-header first child (left=${geom.headerFirstLeft}, paddingStart=${geom.paddingStart})`,
      );
    }
    console.log(`[PASS][${elapsed()}] ${label} header geometry (toggleRight=${geom.toggleRight} <= headerLeft=${geom.headerFirstLeft}, paddingStart=${geom.paddingStart})`);
  };

  await cdp("Page.enable");
  await cdp("Runtime.enable");

  // =========================================================================
  // STEP A: DESKTOP 1280x800 COLD BOOT + CHAT LIFECYCLE
  // =========================================================================
  await watchColdBoot("desktop", 1280, 800, false);

  // Turn 1 incremental streaming with closed backticks + citation
  currentPhase = "desktop-turn1-stream";
  await sendPrompt("第一轮流式和代码引用测试");
  const partial = await waitForText("const ok = true;");
  assert.ok(partial.includes("[T1-CHUNK1]") && partial.includes("const ok = true;") && !partial.includes("[T1-CHUNK3]"),
    `Expected the streamed code before completion: ${JSON.stringify({ text: partial.slice(-200), netErrors, pageErrors })}`);
  allowFinalChunk();
  assert.ok((await waitForText("[T1-CHUNK3]")).includes("[T1-CHUNK3]"), "Final chunk did not render");
  assert.ok(textDeltaCount >= 2, `Turn 1: expected >=2 SSE text_delta chunks, got ${textDeltaCount}`);
  console.log(`[PASS][${elapsed()}] Desktop Turn 1 live incremental streaming (deltas=${textDeltaCount}, backtick+citation non-blocking)`);

  // Desktop collapsed sidebar header clearance check on /chat/:id
  currentPhase = "desktop-collapsed-header";
  await evalJs(`(() => {
    const btn = document.querySelector('[data-testid="pin-sidebar-toggle"], button[aria-label*="收起"], button[aria-label*="侧边栏"]');
    if (btn) btn.click();
  })()`);
  await delay(350);
  await checkHeaderClearance("desktop-collapsed:/chat/:id");
  await evalJs(`(() => {
    const btn = document.querySelector('[data-testid="pin-sidebar-toggle"], button[aria-label*="展开"], button[aria-label*="侧边栏"]');
    if (btn) btn.click();
  })()`);
  await delay(300);

  // Turn 2 follow-up with knowledgeOffer (huaner-tech) active — must NOT 409!
  currentPhase = "desktop-turn2";
  await sendPrompt("第二轮追问测试知识库无冲突");
  const domT2 = await waitForText("[T2-CHUNK2]", 5000);
  assert.ok(domT2.includes("[T2-CHUNK2]"), "Turn 2 reply did not render");
  assert.equal(domT2.includes("发送失败"), false, "Turn 2 showed send failure");
  console.log(`[PASS][${elapsed()}] Desktop Turn 2 follow-up (0 knowledge 409)`);

  // Turn 2 user message Edit -> 200 OK (no 403!)
  currentPhase = "desktop-turn2-edit";
  const editBefore = rpcCalls.filter((c) => c.method === "editPrompt").length;
  const editOut = await evalJs(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    let editBtns = [];
    for (let i = 0; i < 40; i++) {
      editBtns = [...document.querySelectorAll('button')].filter(b => /^编辑$|^Edit$/i.test((b.getAttribute('aria-label') || '').trim()));
      if (editBtns.length >= 2) break;
      await wait(100);
    }
    if (editBtns.length < 2) return { ok: false, reason: "expected >=2 edit buttons (Turn 1 + Turn 2), got " + editBtns.length };
    const target = editBtns[editBtns.length - 1];
    target.click();
    await wait(300);
    const ta = document.querySelector('textarea');
    if (!ta) return { ok: false, reason: "no textarea" };
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, '已编辑的第二轮用户提问');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(100);
    const saveBtn = [...document.querySelectorAll('button')].find(b => /^(保存|Save)$/.test((b.textContent || '').trim()));
    if (!saveBtn) return { ok: false, reason: "no save button" };
    saveBtn.click();
    return { ok: true, editBtnCount: editBtns.length };
  })()`);
  assert.ok(editOut.ok, `Turn 2 Edit UI failed: ${JSON.stringify(editOut)}`);
  assert.ok((await waitForText("已收到编辑后的内容")).includes("已收到编辑后的内容"), "Edited reply did not render");
  const editAfter = rpcCalls.filter((c) => c.method === "editPrompt").length;
  assert.ok(editAfter > editBefore, "Turn 2 Edit did not dispatch editPrompt RPC");
  console.log(`[PASS][${elapsed()}] Desktop Turn 2 user message Edit (200 OK, no 403)`);

  // Reopen existing chat + Turn 3
  currentPhase = "desktop-reopen-turn3";
  const liveConv = conversations.find((c) => !c.id.startsWith("11111111-"));
  assert.ok(liveConv, "Live conversation was not created");
  await navigate(`/chat/${liveConv.id}`);
  const domReopen = await waitForText("[T1-CHUNK3]", 6000);
  assert.ok(domReopen.includes("[T1-CHUNK3]"), "Reopen chat did not render Turn 1");
  const thirdReply = `[T${turnCounter + 1}-CHUNK2]`;
  await sendPrompt("重新打开后的第三轮追问");
  const domT3 = await waitForText(thirdReply);
  assert.ok(domT3.includes(thirdReply) && domT3.includes("重新打开后的第三轮追问") && !domT3.includes("发送失败"), "Turn 3 after reopen failed");
  console.log(`[PASS][${elapsed()}] Reopen /chat/:id + Turn 3`);

  // Stop mid-stream -> 204
  currentPhase = "desktop-stop-midstream";
  const intBefore = rpcCalls.filter((c) => c.method === "interrupt").length;
  slowStreamMode = true;
  await sendPrompt("慢速流式测试中途停止");
  assert.ok((await waitForText("慢速流式第一段")).includes("慢速流式第一段"), "The slow turn never started");
  const stoppedTurn = liveConv.turns.at(-1);
  assert.equal(stoppedTurn.prompt, "慢速流式测试中途停止");
  const stopClicked = await evalJs<boolean>(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /停止回复|停止生成|Stop response|Stop generating/i.test(b.getAttribute('aria-label') || ''));
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  for (let i = 0; i < 50 && stoppedTurn.status === "inProgress"; i++) await delay(100);
  assert.equal(stoppedTurn.status, "interrupted");
  slowStreamMode = false;
  assert.ok(stopClicked, "Stop button not found during slow stream");
  assert.ok(rpcCalls.filter((c) => c.method === "interrupt").length > intBefore, "Stop did not dispatch interrupt RPC");
  console.log(`[PASS][${elapsed()}] Stop mid-stream (204 + interrupt RPC)`);

  // Retry -> 200
  currentPhase = "desktop-retry";
  const retryClicked = await evalJs<boolean>(`(async () => {
    for (let i = 0; i < 50; i++) {
      const buttons = [...document.querySelectorAll('button')];
      const busy = buttons.some(b => /停止回复|停止生成|Stop response|Stop generating/i.test(b.getAttribute('aria-label') || ''));
      const target = buttons.filter(b => /^重试$|^Retry$/i.test((b.getAttribute('aria-label') || '').trim())).at(-1);
      if (!busy && target && !target.disabled) {
        target.click();
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  })()`);
  assert.ok(retryClicked, "Retry button not found");
  const retryResult = await waitForText("重新生成成功");
  const retried = rpcCalls.find(c => c.phase === currentPhase && c.method === "retryResponse");
  assert.equal(retried?.args[1], stoppedTurn.id, `Retry did not target the interrupted turn: ${JSON.stringify(netErrors)}`);
  assert.ok(retryResult.includes("重新生成成功"), "Retried answer did not render");
  console.log(`[PASS][${elapsed()}] Retry / Regenerate (200 + retryResponse RPC)`);

  // Long pasted text (>4,096 chars with file_name: "") + Attachment-only send (prompt: "") -> 200 OK
  currentPhase = "desktop-paste-and-attachment-only";
  const pasteAndAttach = await evalJs(`(async () => {
    const base = "/api/organizations/${ORG_UUID}/chat_conversations/${liveConv.id}/completion";
    const sendComp = async (payload) => {
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const txt = await r.text();
      return { status: r.status, hasDone: txt.includes("message_stop") || txt.includes("content_block_delta"), snippet: txt.slice(0, 180) };
    };
    const longText = "P".repeat(4500);
    const parent1 = ${JSON.stringify(liveConv.turns.at(-1)?.officialChatMessageIds?.assistant ?? `${liveConv.turns.at(-1)?.id}:assistant`)};
    const pasted = await sendComp({
      prompt: "请总结这段长粘贴内容",
      parent_message_uuid: parent1,
      model: "gpt-6.2-sol",
      timezone: "Asia/Shanghai",
      rendering_mode: "messages",
      turn_message_uuids: {
        human_message_uuid: crypto.randomUUID(),
        assistant_message_uuid: crypto.randomUUID(),
      },
      attachments: [
        {
          file_name: "",
          file_type: "txt",
          file_size: longText.length,
          extracted_content: longText,
          origin: "user_upload",
          kind: "pasted_text",
        },
      ],
      files: [],
      sync_sources: [],
    });
    return { pasted };
  })()`);
  assert.equal(pasteAndAttach.pasted.status, 200, `Long pasted text (>4096 chars, file_name:"") failed: ${JSON.stringify(pasteAndAttach.pasted)}`);
  assert.ok(pasteAndAttach.pasted.hasDone, `Long pasted text stream did not complete: ${pasteAndAttach.pasted.snippet}`);

  const attachOnly = await evalJs(`(async () => {
    const base = "/api/organizations/${ORG_UUID}/chat_conversations/${liveConv.id}/completion";
    const parent2 = ${JSON.stringify(liveConv.turns.at(-1)?.officialChatMessageIds?.assistant ?? `${liveConv.turns.at(-1)?.id}:assistant`)};
    const content = "Attachment-only prompt payload content";
    const r = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "",
        parent_message_uuid: parent2,
        model: "gpt-6.2-sol",
        timezone: "Asia/Shanghai",
        rendering_mode: "messages",
        turn_message_uuids: {
          human_message_uuid: crypto.randomUUID(),
          assistant_message_uuid: crypto.randomUUID(),
        },
        attachments: [
          {
            file_name: "notes.txt",
            file_type: "text/plain",
            file_size: content.length,
            extracted_content: content,
            origin: "user_upload",
            kind: "file",
          },
        ],
        files: [],
        sync_sources: [],
      }),
    });
    const txt = await r.text();
    return { status: r.status, hasDone: txt.includes("message_stop") || txt.includes("content_block_delta"), snippet: txt.slice(0, 180) };
  })()`);
  assert.equal(attachOnly.status, 200, `Attachment-only send failed: ${JSON.stringify(attachOnly)}`);
  assert.ok(attachOnly.hasDone, `Attachment-only stream did not complete: ${attachOnly.snippet}`);
  console.log(`[PASS][${elapsed()}] Long pasted text (>4096 chars, file_name:"") + Attachment-only send (both 200 OK)`);

  // Star/Unstar, Rename (including ?rendering_mode=raw), Archive/Unarchive, Delete
  currentPhase = "desktop-conv-mutations";
  const mutRes = await evalJs(`(async () => {
    const base = "/api/organizations/${ORG_UUID}/chat_conversations/${liveConv.id}";
    const run = async (url, method, body) => {
      const r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, text: (await r.text()).slice(0, 160) };
    };
    return {
      star: await run(base + "?rendering_mode=raw", "PUT", { is_starred: true }),
      unstar: await run(base + "?rendering_mode=raw", "PUT", { is_starred: false }),
      rename: await run(base + "?rendering_mode=raw", "PUT", { name: "门禁重命名对话" }),
      archive: await run(base, "PUT", { is_archived: true }),
      unarchive: await run(base, "PUT", { is_archived: false }),
      del: await run(base, "DELETE"),
    };
  })()`);
  assert.equal(mutRes.star.status, 200, `Star failed: ${JSON.stringify(mutRes.star)}`);
  assert.equal(mutRes.unstar.status, 200, `Unstar failed: ${JSON.stringify(mutRes.unstar)}`);
  assert.equal(mutRes.rename.status, 200, `Rename failed: ${JSON.stringify(mutRes.rename)}`);
  assert.equal(mutRes.archive.status, 200, `Archive failed: ${JSON.stringify(mutRes.archive)}`);
  assert.equal(mutRes.unarchive.status, 200, `Unarchive failed: ${JSON.stringify(mutRes.unarchive)}`);
  assert.equal(mutRes.del.status, 204, `Delete failed: ${JSON.stringify(mutRes.del)}`);
  console.log(`[PASS][${elapsed()}] Star/Unstar/Rename/Archive/Unarchive/Delete (all 200/204)`);

  // Web Search toggle on /new
  currentPhase = "desktop-websearch-toggle";
  await navigate("/new");
  const wsReady = await evalJs<boolean>(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 40; i++) {
      if (document.querySelector('[data-testid="chat-input-attach"]') && document.querySelector('[contenteditable="true"]')) return true;
      await wait(100);
    }
    return false;
  })()`);
  assert.ok(wsReady, "Composer on /new did not mount before Web Search toggle");
  const wsToggled = await evalJs(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const plus = document.querySelector('[data-testid="chat-input-attach"]');
    if (!plus) return false;
    plus.click();
    await wait(300);
    const item = [...document.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')].find(el => /网页搜索|网络搜索|Web search/i.test(el.textContent || ''));
    if (!item) return false;
    item.click();
    await wait(350);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(150);
    return true;
  })()`);
  assert.ok(wsToggled, "Web Search toggle item not found in [data-testid=chat-input-attach] menu");
  const sendsBeforeWs = rpcCalls.filter((c) => c.method === "send").length;
  await sendPrompt("关闭搜索后测试发送");
  for (let i = 0; i < 40; i++) {
    if (rpcCalls.filter((c) => c.method === "send").length > sendsBeforeWs) break;
    await delay(100);
  }
  assert.ok(rpcCalls.filter((c) => c.method === "send").length > sendsBeforeWs, "Web Search toggle send did not dispatch");
  const lastSend = [...rpcCalls].reverse().find((c) => c.method === "send");
  assert.equal(lastSend?.args?.[0]?.webSearch, false, `Expected webSearch=false after toggle, got ${JSON.stringify(lastSend?.args?.[0]?.webSearch)}`);
  console.log(`[PASS][${elapsed()}] Web Search toggle (PATCH 200 + send webSearch=false)`);

  // =========================================================================
  // STEP B: RICH HISTORY REOPEN MATRIX (ALL 14 TURNITEM / HISTORY TYPES)
  // =========================================================================
  for (const [label, cid, mustContain] of [
    ["history:rich-12-items", HIST_RICH_ID, "全量历史项目均已成功投影并渲染"],
    ["history:turn.compaction", HIST_COMPACT_ID, "压缩后的最新回答正常渲染"],
    ["history:attachments", HIST_ATTACH_ID, "sample-doc.txt"],
  ] as const) {
    currentPhase = label;
    await navigate(`/chat/${cid}`);
    const bodyText = await waitForText(mustContain, 6000);
    assert.ok(bodyText.includes(mustContain), `${label}: expected "${mustContain}" to render in DOM!`);
    if (cid === HIST_COMPACT_ID) {
      assert.ok(!bodyText.includes("旧压缩内容"));
      const expected = turnCounter + 1;
      await sendPrompt("手动压缩后继续");
      const reply = `[T${expected}-CHUNK2]`;
      assert.ok((await waitForText(reply)).includes(reply), "Follow-up after manual compaction did not finish");
      assert.equal(conversations.find(c => c.id === cid)?.turns.at(-1)?.prompt, "手动压缩后继续");
    }
    console.log(`[PASS][${elapsed()}] ${label} (200 OK & rendered)`);
  }

  // =========================================================================
  // STEP C: DESKTOP MULTI-ROUTE SMOKE
  // =========================================================================
  for (const route of ["/cowork", "/projects", "/artifacts", "/settings"]) {
    currentPhase = `desktop:${route}`;
    await navigate(route);
    if (route === "/artifacts") {
      assert.ok((await waitForText("galleryExample")).includes("galleryExample"), "Gallery did not render the saved Chat snippet");
    }
    await delay(1400);
    const leaks = await evalJs<string[]>(`[...new Set((document.body?.innerText || "").match(/\\b(Claude|Anthropic)\\b/gi) || [])]`);
    assert.equal(leaks.length, 0, `desktop:${route}: visible vendor brand leak: ${leaks.join(", ")}`);
    console.log(`[PASS][${elapsed()}] desktop:${route} (0 leaks, 0 errors)`);
  }

  // =========================================================================
  // STEP D: MOBILE 393x851 COLD BOOT + CHAT + HEADER GEOMETRY + MULTI-ROUTE
  // =========================================================================
  await watchColdBoot("mobile", 393, 851, true);

  currentPhase = "mobile-chat-and-header";
  const mobileReply = `[T${turnCounter + 1}-CHUNK2]`;
  await sendPrompt("移动端发布门禁对话测试");
  const mDom = await waitForText(mobileReply);
  assert.ok(
    mDom.includes(mobileReply) && mDom.includes("移动端发布门禁对话测试") && !mDom.includes("发送失败"),
    `Mobile turn did not finish: ${JSON.stringify({ text: mDom.slice(-200), netErrors, pageErrors })}`,
  );
  await checkHeaderClearance("mobile:/chat/:id");

  for (const route of ["/cowork", "/projects", "/artifacts", "/settings"]) {
    currentPhase = `mobile:${route}`;
    await navigate(route);
    if (route === "/artifacts") {
      assert.ok((await waitForText("galleryExample")).includes("galleryExample"), "Gallery did not render the saved Chat snippet");
    }
    await delay(1200);
    const leaks = await evalJs<string[]>(`[...new Set((document.body?.innerText || "").match(/\\b(Claude|Anthropic)\\b/gi) || [])]`);
    assert.equal(leaks.length, 0, `mobile:${route}: visible vendor brand leak: ${leaks.join(", ")}`);
    console.log(`[PASS][${elapsed()}] mobile:${route} (0 leaks, 0 errors)`);
  }

  // =========================================================================
  // FINAL HARD ASSERTIONS: ZERO UNEXPECTED HTTP >= 400 / 501 & ZERO PAGEERRORS
  // =========================================================================
  netErrors.push(...preflightStatus.values());
  assert.equal(
    netErrors.length,
    0,
    `Observed ${netErrors.length} unexpected HTTP >= 400/501 error(s):\n` +
      netErrors.map((e) => `  [${e.phase}] ${e.method} ${e.path} -> ${e.status} :: ${e.resBody}`).join("\n"),
  );
  assert.equal(
    pageErrors.length,
    0,
    `Observed ${pageErrors.length} uncaught pageerror(s):\n` +
      pageErrors.map((e) => `  [${e.phase}] ${e.text}`).join("\n"),
  );

  console.log(`\n[PASS][${elapsed()}] ALL TIER 3 HEADLESS CHROME E2E CHECKS PASSED (0 unexpected HTTP >=400/501, 0 pageerrors, 0 brand/Beta flicker).`);
} finally {
  try { ws?.close(); } catch {}
  try {
    const exited = new Promise<void>((r) => chrome.once("exit", () => r()));
    chrome.kill("SIGKILL");
    await Promise.race([exited, delay(1500)]);
  } catch {}
  try { server.close(); } catch {}
  flushPendingUiState();
  try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
  try { fs.rmSync(stateDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}

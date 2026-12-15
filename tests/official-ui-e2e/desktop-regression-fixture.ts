import { app, BrowserWindow, session, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { knowledgeDocx } from "../support/knowledge-document-fixtures";
import { createDocumentPreviewService } from "../../electron/official-ui/document-preview";
import { createUserContentHandler, userContentOrigin } from "../../electron/official-ui/usercontent";
import { convertOfficeDocument } from "../../electron/workspace/office-conversion";
import type { AppEvent, Conversation, Item, Snapshot } from "../../shared/types";
import type { ModelCatalog } from "../../shared/model-catalog-api";
import { mcpServerStates, withToolEnabled } from "../../electron/connectors/mcp-config-file";
import { withToolApproval } from "../../shared/mcp-tool-approval";
import { saveSessionConnectorPreference } from "../../electron/ipc/session-connector-preference";
import { Store } from "../../electron/store/store";
import { GeneratedBlobs } from "../../electron/artifacts/generated-blobs";
import { captureGeneratedFiles } from "../../electron/artifacts/generated-files";
import { registerOfficialFileHandlers } from "../../electron/ipc/official-files";
import { registerCollectionHandlers } from "../../electron/ipc/collections";
import { registerTaskBacklogHandlers } from "../../electron/ipc/task-backlog";
import { openPolicy } from "../../shared/client-policy";
import { createNativeAccountApi } from "../../electron/official-ui/api/native-account-api";
import { officialLocale } from "../../electron/official-ui/locale";
import {
  startOfficialUiServer,
  cookieName,
} from "../../electron/official-ui/server";
import { applyOfficial18AppFeatures } from "../../electron/official-ui/app-features";
import { createNativeHost } from "../../electron/official-ui/native";
import type { AppContext } from "../../electron/app/app-context";
import { codeLimitAutoResumeFor, registerCodeLimitAutoResume } from "../../electron/engine/code-limit-auto-resume";

const root = process.cwd();
const profile = process.env.CLAUDEX_E2E_PROFILE!;
const cdpPort = process.env.CLAUDEX_E2E_CDP_PORT ?? "43981";
const assets = process.env.CLAUDEX_E2E_ASSETS ?? path.join(root, "build/official-ui");

if (!profile || !path.isAbsolute(profile))
  throw Error("CLAUDEX_E2E_PROFILE must be an absolute path.");

fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
const downloads = path.join(profile, "Downloads");
fs.mkdirSync(downloads, { recursive: true });
app.setPath("downloads", downloads);
shell.showItemInFolder = filename => fs.writeFileSync(path.join(profile, "revealed-download.json"), JSON.stringify(filename));
app.setName("Claudex Desktop Regression E2E");
if (process.platform === "darwin") app.commandLine.appendSwitch("use-mock-keychain");
app.commandLine.appendSwitch("remote-debugging-port", cdpPort);

const owner = "desktop-e2e-synthetic-account";
const identity = {};
const workspaceDir = path.join(profile, "Library", "Application Support", "Claudex", "测试工作区");
fs.mkdirSync(workspaceDir, { recursive: true });

// Minimal valid ZIP/XLSX placeholder file on disk so file existence & size checks pass.
const sampleXlsxPath = path.join(workspaceDir, "幻尔科技业务一览.xlsx");
fs.writeFileSync(sampleXlsxPath, Buffer.from("PK\x03\x04\x14\x00\x00\x00\x00\x00"));

const storyName = "阿禾的故事.docx";
const storyPath = path.join(workspaceDir, storyName);
const storyBytes = await knowledgeDocx("阿禾在河边找到一枚种子。");
fs.writeFileSync(storyPath, storyBytes);

const localLongId = "11111111-1111-4111-8111-111111111111";
const localFileId = "22222222-2222-4222-8222-222222222222";
const chatLongId = "33333333-3333-4333-8333-333333333333";

const now = Date.now();
const store = new Store(profile);
const blobs = new GeneratedBlobs(profile);
store.settings = {
  ...store.settings,
  providers: [
    {
      id: "p-e2e",
      name: "Fixture Provider",
      backend: "sub2api",
      baseUrl: "http://127.0.0.1:1",
      model: "gpt-6.2-sol",
      models: ["gpt-6.2-sol"],
      protocol: "responses",
    } as any,
  ],
  activeProviderId: "p-e2e",
  chatWebSearch: false,
  mcpServers: { "docs-fixture": { url: "https://docs.test/mcp" } },
};

store.conversations = [
  {
    id: localLongId,
    title:
      "当着我的面构建一个 Skill,以此教我了解 Skills。现在先起草一个小示例把零散笔记整理成结构化模板",
    mode: "cowork",
    cwd: workspaceDir,
    providerId: "p-e2e",
    model: "gpt-6.2-sol",
    createdAt: now - 3600_000,
    updatedAt: now - 1800_000,
    pinned: false,
    archived: false,
    turns: [
      {
        id: "t-local-long-1",
        prompt: "当着我的面构建一个 Skill",
        createdAt: now - 3600_000,
        status: "completed",
        attachments: [],
        items: [
          {
            id: "i-local-long-1",
            type: "agentMessage",
            text: "好的，我们先起草一个整理笔记的 Skill 示例。",
            lifecycleStatus: "completed",
          },
        ],
      },
    ],
  } as any,
  {
    id: localFileId,
    title: "幻尔科技业务一览导出",
    mode: "cowork",
    cwd: workspaceDir,
    providerId: "p-e2e",
    model: "gpt-6.2-sol",
    createdAt: now - 7200_000,
    updatedAt: now - 300_000,
    pinned: false,
    archived: false,
    turns: [
      {
        id: "t-local-file-1",
        prompt: "做个 excel",
        createdAt: now - 7200_000,
        status: "completed",
        attachments: [],
        items: [
          {
            id: "i-local-file-out",
            type: "outputFiles",
            lifecycleStatus: "completed",
            generatedFiles: [
              {
                id: "gf-hiwonder-xlsx",
                name: "幻尔科技业务一览.xlsx",
                path: sampleXlsxPath,
                mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                bytes: 10,
                state: "ready",
                operation: "create",
              },
            ],
          },
          {
            id: "i-local-file-msg",
            type: "agentMessage",
            text: "已生成 幻尔科技业务一览.xlsx，保存在工作区。",
            lifecycleStatus: "completed",
          },
        ],
      },
    ],
  } as any,
  {
    id: chatLongId,
    title:
      "哈哈大笑，引来一句「什么事这么好笑？」用来核对旧对话与本地对话侧边栏悬浮样式完全一致",
    mode: "chat",
    providerId: "p-e2e",
    model: "gpt-6.2-sol",
    createdAt: now - 10800_000,
    updatedAt: now - 5400_000,
    pinned: false,
    archived: false,
    turns: [
      {
        id: "t-chat-long-1",
        prompt: "讲个笑话",
        createdAt: now - 10800_000,
        status: "completed",
        attachments: [],
        items: [
          {
            id: "i-chat-long-1",
            type: "agentMessage",
            text: "这是一个用于验证侧边栏统一样式的历史对话。\n\n```js\nconst galleryExample = 42;\n```",
            lifecycleStatus: "completed",
          },
        ],
      },
    ],
  } as any,
];
store.conversations.push({
  ...store.conversation(localLongId),
  turns: structuredClone(store.conversation(localLongId).turns),
  id: "44444444-4444-4444-8444-444444444444",
  title: "Code connector settings",
  mode: "code",
});
store.flush();

const listeners = new Set<(event: AppEvent) => void>();
const emit = (event: AppEvent) => {
  for (const fn of listeners) fn(event);
};

const handlers = new Map<string, (...args: unknown[]) => unknown>();
registerTaskBacklogHandlers((name, handler) => handlers.set(name, handler), {
  store, services: {}, push: emit,
  onAccountActivated() {},
  onAccountDeactivating() {},
  allowedFolder(folder: string) { if (folder !== workspaceDir) throw Error("Unknown workspace"); },
} as unknown as AppContext);
registerOfficialFileHandlers((name, handler) => handlers.set(name, handler), {
  store, activeAccount: { id: owner },
  allowedFolder(folder) { if (folder !== workspaceDir) throw Error("Unknown workspace"); },
} as Parameters<typeof registerOfficialFileHandlers>[1]);
registerCollectionHandlers((name, handler) => handlers.set(name, handler), {
  store,
  onSettingsChanged() {},
  onAccountActivated() {},
  onAccountDeactivating() {},
} as unknown as Parameters<typeof registerCollectionHandlers>[1]);

const catalog: ModelCatalog = {
  defaultModel: "gpt-6.2-sol",
  items: [
    {
      id: "gpt-6.2-sol",
      displayName: "GPT-6.2 Sol",
      description: "Fixture model",
      badges: [],
      sort: 0,
      hidden: false,
      isDefault: true,
      usageHint: "",
      webSearch: "native",
      efforts: ["none", "low", "medium", "high"],
    },
  ],
};

const recordedSends: Array<{ conversationId: string; payload: Record<string, unknown> }> = [];
const activeTurns = new Map<string, { provisionalId: string; committedId: string; prompt: string }>();

const makeSnapshot = (): Snapshot => ({
  artifactLibrary: { version: 1, copies: [], pinned: [] },
  artifactShares: [],
  dismissedBackgroundTasks: [],
  approvals: [],
  replyFeedback: {},
  engine: { state: "ready" },
  settings: structuredClone(store.settings),
  conversations: structuredClone(store.conversations),
  projects: structuredClone(store.projects),
  platform: process.platform,
});

const knowledgeBases = [{ id: "huaner-tech", name: "Knowledge Fixture", description: "Product manuals", available: true }];
const docsTool = { name: "lookup", description: "Find a document", inputSchema: { type: "object", properties: {} } };
const connectorInventory = () => ({
  servers: mcpServerStates(store.settings.mcpServers ?? {}, true, new Map(), [
    { name: "docs-fixture", tools: { lookup: docsTool } },
  ]),
});

const handleCall = async (method: string, ...args: any[]) => {
  if (method === "mcpServers" || method === "refreshConnectorTools") return connectorInventory();
  if (method === "updateConversation" && args[1]?.connectorToolOverrides)
    return saveSessionConnectorPreference({
      store, accountGeneration: () => 1, push: emit, knowledgeCatalog: async () => knowledgeBases,
    }, args[0], args[1]);
  if (method === "setConnectorToolPermissions") {
    for (const { name, tool, permission } of args[0]) {
      const server = store.settings.mcpServers?.[name];
      if (!server || typeof server !== "object") throw Error("Fixture connector missing");
      store.settings.mcpServers = {
        ...store.settings.mcpServers,
        [name]: withToolApproval(
          withToolEnabled({ ...server }, tool, permission !== "block"), tool,
          permission === "ask" ? "prompt" : permission === "allow" ? "approve" : undefined,
        ),
      };
    }
    store.flush();
    return connectorInventory();
  }
  const handler = handlers.get(method);
  if (handler) return handler(...args);
  if (method === "snapshot") return makeSnapshot();
  if (method === "browserState") {
    return { version: 1, tabs: [{ id: "preview", url: "about:blank", title: "" }],
      activeTabId: "preview", devServers: [], toolsAvailable: false };
  }
  if (method === "readGeneratedFile") return blobs.read(args[0]).toString("base64");
  if (method === "artifactNotes") return {};
  if (method === "modelCatalog") return catalog;
  if (method === "memoryStatus") return {
    available: true,
    allowed: { generate: true, searchChats: true },
    prefs: { generate: false, searchChats: true },
  };
  if (method === "clientPolicy") return openPolicy;
  if (method === "sshListHosts") return { hosts: [] };
  if (method === "officialCodeRoutineSnapshot") return [];
  if (method === "listPlugins") return { marketplaces: [], plugins: [], loadErrors: [] };
  if (method === "planUsage" || method === "spendLimit") return null;
  if (method === "billingInfo") return { balance: 12, plan: null, planExpiresAt: null };
  if (
    [
      "listSkills",
      "listSchedules",
      "hostedShares",
      "desktopExtensions",
      "listScheduledTasks",
      "listExtensions",
      "listInstalledExtensions",
      "extensions",
    ].includes(method)
  )
    return [];
  if (method === "coworkFolderAccess") {
    return { state: "granted", folder: args[0] ?? workspaceDir };
  }
  if (method === "computerUseState") {
    return { enabled: false, requests: [] };
  }
  if (method === "saveSettings") {
    const patch = args[0] ?? {};
    store.settings = { ...store.settings, ...patch };
    store.flush();
    return structuredClone(store.settings);
  }
  if (method === "send") {
    const payload = (args[0] ?? {}) as Record<string, any>;
    let conv: Conversation | undefined = payload.conversationId
      ? store.conversations.find((c) => c.id === payload.conversationId)
      : undefined;
    const isNew = !conv;
    const convId = conv?.id ?? payload.newConversationId ?? randomUUID();
    if (!conv) {
      conv = {
        id: convId,
        title: String(payload.text ?? "新对话").slice(0, 48),
        mode: payload.mode === "cowork" ? "cowork" : "chat",
        connectorOverrides: payload.connectorOverrides,
        connectorToolOverrides: payload.connectorToolOverrides,
        cwd: payload.cwd ?? workspaceDir,
        providerId: payload.providerId ?? "p-e2e",
        model: payload.model ?? "gpt-6.2-sol",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        pinned: false,
        archived: false,
        ...(payload.research ? { research: true } : {}),
        turns: [],
      } as any;
      store.conversations.unshift(conv!);
    } else {
      conv.updatedAt = Date.now();
    }
    const provisionalId = `pending-${randomUUID()}`;
    const committedId = `turn-${randomUUID().slice(0, 8)}`;
    const turn: any = {
      id: provisionalId,
      prompt: String(payload.text ?? ""),
      createdAt: Date.now(),
      status: "inProgress",
      attachments: [],
      items: [],
    };
    conv!.turns.push(turn);
    activeTurns.set(convId, { provisionalId, committedId, prompt: turn.prompt });
    recordedSends.push({ conversationId: convId, payload: structuredClone(payload) });
    store.flush();
    const snap = structuredClone(conv!);
    setTimeout(() => emit({ type: "conversation", conversation: snap }), 0);
    if (isNew) {
      setTimeout(() => emit({ type: "conversation", conversation: structuredClone(conv!) }), 20);
    }
    return snap;
  }
  if (method === "deleteConversation") {
    const id = args[0];
    store.conversations = store.conversations.filter((c) => c.id !== id);
    store.flush();
    emit({ type: "cowork-session-deleted", conversationId: id } as any);
    return true;
  }
  if (method === "interrupt") {
    const id = args[0];
    const conv = store.conversations.find((c) => c.id === id);
    const last = conv?.turns.at(-1);
    if (last && last.status === "inProgress") {
      last.status = "interrupted";
      (last as any).userStopped = true;
      store.flush();
      emit({ type: "conversation", conversation: structuredClone(conv!) });
    }
    return true;
  }
  return undefined;
};

const resources = path.dirname(assets);
const runtimeName = process.platform === "win32" && resources === path.join(root, "build")
  ? "document-runtime-win" : "document-runtime";
const documentRuntime = process.platform === "linux" ? "/usr/lib/libreoffice" : path.join(resources, runtimeName);
const documentPreview = createDocumentPreviewService({
  currentSession: () => identity,
  convert: (data, extension, signal) => {
    if (extension === "docx" && !data.equals(storyBytes)) throw Error("Unexpected Word document contents");
    return convertOfficeDocument({ runtime: documentRuntime, data, extension, output: "pdf", signal });
  },
});
const limitContext = {
  store, accountActivationIdentity: identity,
  engine: { owns: () => true, ownBusy: () => false, approvals: [] },
  onAccountActivated: (activate: (account: { id: string }) => void) => activate({ id: owner }),
  onAccountDeactivating() {},
  onEvent: (listener: (event: AppEvent) => void) => listeners.add(listener),
} as unknown as AppContext;
registerCodeLimitAutoResume(limitContext);
const ctx: any = {
  localMcpConfig: () => "{}",
  openCheckout: () => { throw Error("Unexpected checkout"); },
  codeLimitAutoResume: codeLimitAutoResumeFor(limitContext),
  documentRuntime,
  documentPreviewToken: () => documentPreview.issueToken(),
  root: assets,
  knowledgeOffer: async () => ({ baseUrl: "https://service.test", bases: knowledgeBases }),
  account: () => ({
    id: owner,
    name: "E2E Tester",
    email: "e2e@claudex.local",
  }),
  sessionIdentity: () => identity,
  stateDirectory: () => profile,
  defaultWorkspace: () => workspaceDir,
  isCurrent: () => true,
  settings: () => store.settings,
  listConversations: async () => structuredClone(store.conversations),
  loadConversation: async (id: string) => {
    const c = store.conversations.find((x) => x.id === id);
    return c && structuredClone(c);
  },
  localListConversations: async () => structuredClone(store.conversations),
  localLoadConversation: async (id: string) => {
    const c = store.conversations.find((x) => x.id === id);
    return c && structuredClone(c);
  },
  snapshot: async () => makeSnapshot(),
  modelCatalog: async () => catalog,
  onEvent: (fn: (event: AppEvent) => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  appVersion: JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version,
  log: (...args: unknown[]) => console.log("[e2e-host]", ...args),
  call: handleCall,
  localCall: handleCall,
};

function advanceStage(conversationId: string, stage: string) {
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (!conv) throw Error(`Conversation not found: ${conversationId}`);
  const active = activeTurns.get(conversationId);
  const turn: any = conv.turns.at(-1);
  if (!turn || !active) throw Error(`No active turn for ${conversationId}`);

  if (stage === "math-start" || stage === "math-stream" || stage === "math-end") {
    const text = String.raw`根据针孔相机反投影公式：

\[
X=\frac{(u-c_x)Z}{f_x}
\]

则横向误差为：

\[
|\Delta X|=\frac{|\Delta c_x|Z}{f_x}
\]

则：

\[
|\Delta X|=\frac{15\times300}{450}=10\text{ mm}
\]

正好是 **1 cm**。`;
    const status = stage === "math-end" ? "completed" : "inProgress";
    turn.id = active.committedId;
    turn.status = status;
    turn.items = [{
      id: "camera", type: "agentMessage", lifecycleStatus: status, status,
      text: stage === "math-start" ? text.slice(0, text.indexOf("Z}")) :
        stage === "math-stream" ? text : text + "\n\n```tex\n\\[\nx^2\n\\]\n```",
    }];
  } else if (stage === "text-delivery") {
    const output = path.join(workspaceDir, "会议纪要草稿.txt");
    const content = "会议纪要正文开始。\n" + "本周工作安排及后续事项。\n".repeat(130) + "会议纪要正文结束。";
    fs.writeFileSync(output, content);
    const change: Item = {
      id: "text-write", type: "fileChange", status: "completed",
      changes: [{ path: output, kind: "add", diff: content }],
    };
    turn.id = active.committedId;
    turn.status = "completed";
    turn.items = [
      { ...change, lifecycleStatus: "completed", generatedFiles: captureGeneratedFiles(change, workspaceDir, blobs) },
      { id: "text-diff", type: "diff", text: content },
      { id: "text-reply", type: "agentMessage", lifecycleStatus: "completed",
        text: "会议纪要已整理好。" },
    ];
  } else if (stage === "story-reply") {
    turn.id = active.committedId;
    turn.status = "completed";
    turn.items = [{
      id: "i-story-reply", type: "agentMessage", lifecycleStatus: "completed",
      text: `[下载《阿禾的故事》Word 文档](<${storyPath}>)`,
    }];
  } else if (stage === "story-output") {
    turn.items.push({
      id: "i-story-output", type: "outputFiles", lifecycleStatus: "completed",
      generatedFiles: captureGeneratedFiles({
        id: "story-patch", type: "fileChange", status: "completed",
        changes: [{ path: storyPath, kind: "add", diff: "" }],
      }, workspaceDir, blobs),
    });
  } else if (stage === "commit-narration") {
    turn.id = active.committedId;
    turn.status = "inProgress";
    turn.items = [
      {
        id: "item-narration",
        type: "agentMessage",
        text: "我先核对一下 CAA 和 FIB 的权威定义。",
        status: "completed",
        lifecycleStatus: "completed",
      },
    ];
  } else if (stage === "web-search-started" || stage === "web-search-running") {
    turn.id = active.committedId;
    turn.status = "inProgress";
    turn.items = [
      {
        id: "item-narration",
        type: "agentMessage",
        text: "我先核对一下 CAA 和 FIB 的权威定义。",
        status: "completed",
        lifecycleStatus: "completed",
      },
      {
        id: "item-search",
        type: "webSearch",
        query: "",
        action: stage === "web-search-started" ? { type: "search" } : { type: "search", queries: ["CAA DNS records"] },
        status: "inProgress",
        lifecycleStatus: "inProgress",
      },
    ];
  } else if (stage === "reply-prefix" || stage === "reply-streaming" || stage === "search-sources") {
    turn.id = active.committedId;
    turn.status = "inProgress";
    turn.items = [
      {
        id: "item-narration",
        type: "agentMessage",
        text: "我先核对一下 CAA 和 FIB 的权威定义。",
        status: "completed",
        lifecycleStatus: "completed",
      },
      {
        id: "item-search",
        type: "webSearch",
        query: "",
        action: { type: "search", queries: ["CAA DNS records", "FIB forwarding"] },
        status: "completed",
        lifecycleStatus: "completed",
        sources: stage !== "search-sources" ? [] : [
          { url: "https://www.rfc-editor.org/rfc/rfc8659" },
          { title: "Forwarding Information Base (FIB) Overview", url: "https://www.cisco.com/c/en/us/support/docs/ip/routing-information-protocol-rip/fib.html" },
        ],
      },
      {
        id: "item-reply",
        type: "agentMessage",
        text: stage === "reply-prefix" ? "在互联网基础设施中，CAA" : "在互联网基础设施中，CAA 是 DNS 证书颁发机构授权记录，FIB 是路由器转发信息库。",
        status: "inProgress",
        lifecycleStatus: "inProgress",
      },
    ];
    if (stage === "search-sources") {
      turn.items.splice(2, 0, {
        id: "empty-search", type: "webSearch", action: { type: "search" },
        query: "", lifecycleStatus: "completed", status: "completed",
      });
    }
  } else if (stage === "complete") {
    turn.id = active.committedId;
    turn.status = "completed";
    const reply = turn.items.find((i: any) => i.id === "item-reply");
    if (reply) {
      reply.status = "completed";
      reply.lifecycleStatus = "completed";
    }
  } else {
    throw Error(`Unknown stage: ${stage}`);
  }
  conv.updatedAt = Date.now();
  store.flush();
  emit({ type: "conversation", conversation: structuredClone(conv) });
  return { ok: true, conversationId, stage, turnId: turn.id };
}

app.whenReady().then(async () => {
  const api = createNativeAccountApi(ctx);
  const server = await startOfficialUiServer({
    root: assets,
    locale: () => officialLocale(ctx),
    api: async (req, res) => {
      if (req.method === "GET" && req.url === "/api/__e2e/sends") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sends: recordedSends }));
        return true;
      }
      if (req.method === "POST" && req.url === "/api/__e2e/step") {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        const body = JSON.parse(Buffer.concat(chunks).toString());
        if (body.stage === "math-start")
          await handleCall("send", { conversationId: body.conversationId, mode: "code", text: "反投影公式" });
        const out = advanceStage(body.conversationId, body.stage);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(out));
        return true;
      }
      return api(req, res);
    },
    debugQuit: () => app.quit(),
  });

  const ses = session.fromPartition("desktop-e2e-isolated");
  ses.setDownloadPath(downloads);
  await ses.cookies.set({
    url: server.origin,
    name: cookieName,
    value: server.token,
    httpOnly: true,
    sameSite: "strict",
  });
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.webRequest.onBeforeRequest((details, cb) => {
    try {
      const url = new URL(details.url);
      cb({
        cancel:
          url.origin !== server.origin && url.origin !== userContentOrigin &&
          !["blob:", "data:", "devtools:", "chrome-extension:"].includes(url.protocol),
      });
    } catch {
      cb({ cancel: true });
    }
  });

  const previewAssets = createUserContentHandler(
    path.join(resources, assets.endsWith(".asar") ? "official-usercontent.asar" : "official-usercontent"),
    server.origin,
  );
  ses.protocol.handle("https", (request) => {
    const url = new URL(request.url);
    return url.origin === userContentOrigin && url.pathname === "/api/convert-pdf"
      ? documentPreview.handle(request) : previewAssets(request);
  });

  const capabilities = JSON.parse(fs.readFileSync(path.join(assets, "data/capabilities.json"), "utf8"));
  const features = applyOfficial18AppFeatures(capabilities.configurations[0], { multiAccount: false });
  ses.registerPreloadScript({ type: "frame", filePath: path.join(assets, "host/claudex-shim.cjs") });

  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    show: false,
    paintWhenInitiallyHidden: true,
    title: "Claudex Desktop Regression E2E",
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(assets, "host/official-preload.cjs"),
      additionalArguments: [
        `--desktop-features=${JSON.stringify(features)}`,
        `--app-page-origin=${server.origin}`,
      ],
      backgroundThrottling: false,
    },
  });
  const native = createNativeHost(server.origin, ctx, features, undefined, {
    showNotification() {}, supportsNotificationActions: () => false, setProjectPromptsWaiting() {},
  }, {
    mainWindow: () => win, sessions: () => undefined, commands: () => undefined,
  }, {
    resetZoom: () => win.webContents.setZoomLevel(0),
  });
  native.host.attach(win);
  const build = JSON.parse(fs.readFileSync(path.join(assets, "data/build.json"), "utf8"));
  win.webContents.setUserAgent(
    `${win.webContents.getUserAgent()} Claude/${build.installedDesktopVersion ?? "18.35363.2"}`,
  );

  app.on("before-quit", () => {
    native.dispose();
    void server.close();
  });
  app.on("window-all-closed", () => app.quit());

  await win.loadURL(server.origin + "/task/new");
  win.webContents.setZoomLevel(1);
  fs.writeFileSync(
    path.join(profile, "ready.json"),
    JSON.stringify(
      {
        pid: process.pid,
        origin: server.origin,
        cdpPort: Number(cdpPort),
        localLongId,
        localFileId,
        chatLongId,
        storyPath,
      },
      null,
      2,
    ),
  );
  console.log("DESKTOP_E2E_READY", server.origin);
}).catch((err) => {
  console.error("DESKTOP_E2E_BOOT_FAILED", err);
  app.exit(1);
});

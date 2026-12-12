import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { Readable } from "node:stream";
import {
  SideWindowJobHost,
  SIDE_WINDOW_MAX_RESULT_BYTES,
  isAllowedSideWindowNavigation,
  isAllowedSideWindowPermission,
  isAllowedSideWindowRequest,
  runSideWindowConnectorTool,
  type SideWindowConnectorBridge,
  type SideWindowOutboundMessage,
} from "../electron/official-ui/side-window";
import {
  MCP_APP_MAX_OPEN_VIEWS,
  buildMcpAppSandboxHtml,
  isMcpAppBridgeSender,
  mcpAppSandboxResponseHeaders,
  mcpAppViewUrl,
  registerMcpAppViews,
  type ManagedMcpAppViewSurface,
  type McpAppViewFactoryContext,
} from "../electron/official-ui/native/mcp-app-views";
import { McpAppToolbox, type McpAppToolboxHost } from "../electron/official-ui/api/mcp-app-toolbox";
import { connectorUuid } from "../electron/official-ui/api/connector-auth";
import {
  isAllowedLoopbackSessionFileUrl,
  registerOfficeAddinFiles,
  sanitizeOfficeFilename,
} from "../electron/official-ui/native/office-addin";
import {
  createDocumentPreviewService,
  officePreviewRpcRoute,
} from "../electron/official-ui/document-preview";
import {
  filesRoute,
  flushFileRegistry,
  learnAttachment,
  readOwnedFileForMcpApp,
} from "../electron/official-ui/api/files";
import { projectsRoute, projectTagsRpcRoute } from "../electron/official-ui/api/projects";
import { organizationUuid, type AdapterContext } from "../electron/official-ui/api/context";
import { inAdapterScope, newAdapterScope } from "../electron/official-ui/api/scope";
import { setStateDir } from "../electron/official-ui/api/state";
import { documentPreviewTokenHeader } from "../shared/official-ui-web";
import type { Conversation, Project } from "../shared/types";

function makeTempDir(t: test.TestContext, prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fakeReqRes(
  method: string,
  reqPath: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const rawBuf =
    body === undefined
      ? Buffer.alloc(0)
      : Buffer.isBuffer(body)
        ? body
        : Buffer.from(JSON.stringify(body), "utf8");
  const req = Readable.from(rawBuf.length ? [rawBuf] : []) as unknown as http.IncomingMessage;
  req.method = method;
  req.url = reqPath;
  req.headers = {
    ...(body !== undefined && !Buffer.isBuffer(body)
      ? { "content-type": "application/json" }
      : {}),
    ...headers,
  };

  let statusCode = 200;
  let responseHeaders: Record<string, unknown> = {};
  const chunks: Buffer[] = [];
  let ended = false;
  const res = {
    destroyed: false,
    get writableEnded() {
      return ended;
    },
    writeHead(status: number, hdrs: Record<string, unknown> = {}) {
      statusCode = status;
      responseHeaders = hdrs;
      return res;
    },
    end(data?: string | Buffer | Uint8Array) {
      if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
      ended = true;
    },
    once() {},
    off() {},
  } as unknown as http.ServerResponse;

  return {
    req,
    res,
    result() {
      const buf = Buffer.concat(chunks);
      const raw = buf.toString("utf8");
      let json: any;
      try {
        json = raw ? JSON.parse(raw) : undefined;
      } catch {
        json = undefined;
      }
      return { status: statusCode, headers: responseHeaders, buf, raw, json };
    },
  };
}

test("side-window and mcp-app-view preloads are Electron 45 sandbox-safe (only electron imports)", () => {
  for (const rel of [
    "../electron/side-window-preload.ts",
    "../electron/mcp-app-view-preload.ts",
  ]) {
    const src = fs.readFileSync(path.join(import.meta.dirname, rel), "utf8");
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']|require\(["']([^"']+)["']\)/g)]
      .map((m) => m[1] || m[2]);
    assert.deepEqual(imports, ["electron"], `${rel} must import only electron`);
  }
});

test("SideWindowJobHost validates protocol, enforces single in-flight job, abort, toggles, and 4MB cap", async () => {
  const sent: SideWindowOutboundMessage[] = [];
  let releaseJob!: () => void;
  let aborted = false;

  const host = new SideWindowJobHost({
    say: (msg) => sent.push(msg),
    mayRun: (tool) => tool === "create_record",
    run: async (_job, signal) => {
      signal.addEventListener("abort", () => {
        aborted = true;
      });
      await new Promise<void>((resolve) => {
        releaseJob = resolve;
        signal.addEventListener("abort", () => resolve(), { once: true });
      });
      return { result: { ok: true } };
    },
  });

  // Handshake
  host.heard(JSON.stringify({ method: "job.hello", args: [] }));
  assert.deepEqual(sent.shift(), { door: true });

  // Unreadable job.start with valid id emits refused
  host.heard(
    JSON.stringify({
      method: "job.start",
      args: [{ id: "abc123", tool: "INVALID-TOOL!", args: {} }],
    }),
  );
  assert.equal((sent.shift() as any).job.at, "refused");

  // Disallowed tool emits refused
  host.heard(
    JSON.stringify({
      method: "job.start",
      args: [{ id: "abc124", tool: "delete_all", args: { a: "1" } }],
    }),
  );
  assert.equal((sent.shift() as any).job.at, "refused");

  // Valid job starts; second concurrent job is refused.
  host.heard(
    JSON.stringify({
      method: "job.start",
      args: [{ id: "a1b2c3", tool: "create_record", args: { title: "Demo" } }],
    }),
  );
  assert.equal((sent.shift() as any).job.at, "work");
  host.heard(
    JSON.stringify({
      method: "job.start",
      args: [{ id: "d4e5f6", tool: "create_record", args: { title: "Second" } }],
    }),
  );
  const busy = sent.shift() as any;
  assert.equal(busy.job.id, "d4e5f6");
  assert.equal(busy.job.at, "refused");
  assert.match(busy.job.problem, /Another job is still running/);

  // Stop aborts active job cleanly.
  host.heard(JSON.stringify({ method: "job.stop", args: ["a1b2c3"] }));
  assert.equal(aborted, true);
  assert.equal((sent.shift() as any).job.at, "stopped");
  releaseJob();

  // Connector bridge toggle + 4MB structuredContent cap
  let turnedOff = true;
  let resultBytes = 10;
  const connector: SideWindowConnectorBridge = {
    settingsKnown: () => true,
    isConfigured: () => true,
    connect: async () => true,
    isTurnedOff: () => turnedOff,
    call: async () => ({
      structuredContent: { payload: "x".repeat(resultBytes) },
    }),
  };
  const reach = {
    server: "local-crm",
    mark: "from_side_window",
    tools: { create_record: "crm_create_record" },
  };
  const offOutcome = await runSideWindowConnectorTool(
    { id: "111111", tool: "create_record", args: { name: "A" } },
    new AbortController().signal,
    connector,
    reach,
  );
  assert.match(offOutcome.problem ?? "", /crm_create_record tool is off/);

  turnedOff = false;
  const okOutcome = await runSideWindowConnectorTool(
    { id: "111111", tool: "create_record", args: { name: "A" } },
    new AbortController().signal,
    connector,
    reach,
  );
  assert.deepEqual(okOutcome.result, { payload: "x".repeat(10) });

  resultBytes = SIDE_WINDOW_MAX_RESULT_BYTES + 100;
  const tooLargeOutcome = await runSideWindowConnectorTool(
    { id: "111111", tool: "create_record", args: { name: "A" } },
    new AbortController().signal,
    connector,
    reach,
  );
  assert.match(tooLargeOutcome.problem ?? "", /result is unknown/);

  // Navigation / request / permission policy checks
  const origin = "https://side.example.com";
  assert.equal(isAllowedSideWindowNavigation(origin, "https://side.example.com/app", true), true);
  assert.equal(isAllowedSideWindowNavigation(origin, "https://evil.example.net/", true), false);
  assert.equal(isAllowedSideWindowRequest(origin, "https://evil.example.net/x.js", "script", origin), false);
  assert.equal(isAllowedSideWindowPermission(origin, "screen-wake-lock", origin, true), "allow");
  assert.equal(isAllowedSideWindowPermission(origin, "media", origin, true, ["audio"]), "prompt-mic");
  assert.equal(isAllowedSideWindowPermission(origin, "media", origin, true, ["video"]), "deny");
  assert.equal(isAllowedSideWindowPermission(origin, "geolocation", origin, true), "deny");
});

test("McpAppViews EIPC lifecycle, strict claude-mcp-app CSP/sender checks, LRU cap, and flood protection", async () => {
  const label1 = "a".repeat(32);
  const label2 = "b".repeat(32);
  const label3 = "c".repeat(32);
  const label4 = "d".repeat(32);
  assert.equal(mcpAppViewUrl(label1), `claude-mcp-app://${label1}.localhost/mcp_apps`);
  assert.equal(mcpAppViewUrl("not-hex"), undefined);
  assert.equal(isMcpAppBridgeSender({ url: `claude-mcp-app://${label1}.localhost/mcp_apps`, parent: null }), true);
  assert.equal(isMcpAppBridgeSender({ url: `claude-mcp-app://${label1}.localhost/mcp_apps`, parent: {} }), false);
  assert.equal(isMcpAppBridgeSender({ url: "https://example.com/", parent: null }), false);
  assert.match(mcpAppSandboxResponseHeaders["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(buildMcpAppSandboxHtml(), /sandbox-proxy-ready/);

  const handlers = new Map<string, (...args: any[]) => any>();
  const emitted: Array<{ domain: string; event: string; args: unknown[] }> = [];
  let deactivateCb: (() => void) | undefined;
  const host: any = {
    ctx: {
      onAccountDeactivating: (fn: () => void) => {
        deactivateCb = fn;
        return () => {};
      },
    },
    on(name: string, fn: (...args: any[]) => any) {
      handlers.set(name, fn);
      return host;
    },
    emit(domain: string, event: string, ...args: unknown[]) {
      emitted.push({ domain, event, args });
    },
  };

  let clock = 1000;
  let nextWcId = 100;
  const surfaces = new Map<
    string,
    {
      ctx: McpAppViewFactoryContext;
      wcId: number;
      received: string[];
      disposed: boolean;
    }
  >();

  const { manager, dispose } = registerMcpAppViews(host, {
    now: () => clock,
    showCooldownMs: 100,
    resizeCooldownMs: 100,
    captureCooldownMs: 0,
    createView: (ctx): ManagedMcpAppViewSurface => {
      const wcId = nextWcId++;
      const entry = { ctx, wcId, received: [] as string[], disposed: false };
      surfaces.set(ctx.widgetId, entry);
      return {
        webContentsId: wcId,
        getUrl: () => ctx.url,
        loadUrl: async () => {},
        sendToView: (json) => entry.received.push(json),
        applyBounds: () => {},
        parkOffscreen: () => {},
        focus: () => {},
        capturePng: async () => new Uint8Array([137, 80, 78, 71]),
        dispose: () => {
          entry.disposed = true;
        },
      };
    },
  });

  try {
    assert.equal(
      await handlers.get("McpAppViews.open")!({
        widgetId: "w1",
        label: "bad",
        width: 400,
        height: 300,
      }),
      "bad_label",
    );
    assert.equal(
      await handlers.get("McpAppViews.open")!({
        widgetId: "w1",
        label: label1,
        width: 400,
        height: 300,
      }),
      "ok",
    );
    assert.equal(manager.isAuthorizedUrl(`claude-mcp-app://${label1}.localhost/mcp_apps`, surfaces.get("w1")!.wcId), true);

    // Host -> widget post
    handlers.get("McpAppViews.post")!("w1", JSON.stringify({ jsonrpc: "2.0", method: "ping" }));
    assert.equal(surfaces.get("w1")!.received.length, 1);

    // Widget -> host bridge rejects non-widget frame, accepts claude-mcp-app top frame.
    assert.throws(() =>
      handlers.get("McpAppViewBridge.post")!("{}", {
        senderFrame: { url: "https://evil.test/", parent: null },
        webContentsId: surfaces.get("w1")!.wcId,
      }),
    );
    assert.equal(
      handlers.get("McpAppViewBridge.post")!('{"ok":true}', {
        senderFrame: { url: `claude-mcp-app://${label1}.localhost/mcp_apps`, parent: null },
        webContentsId: surfaces.get("w1")!.wcId,
      }),
      true,
    );
    assert.ok(emitted.some((e) => e.event === "message" && e.args[0] === "w1"));

    // Show w1 and w2: showing w2 parks w1 with left("other").
    await handlers.get("McpAppViews.open")!({ widgetId: "w2", label: label2, width: 400, height: 300 });
    assert.equal(
      handlers.get("McpAppViews.show")!({
        widgetId: "w1",
        bounds: { x: 10, y: 10, width: 300, height: 200 },
        how: "rest",
      }),
      "shown",
    );
    assert.equal(
      handlers.get("McpAppViews.show")!({
        widgetId: "w2",
        bounds: { x: 20, y: 20, width: 300, height: 200 },
        how: "act",
      }),
      "shown",
    );
    assert.ok(emitted.some((e) => e.event === "left" && e.args[0] === "w1" && e.args[1] === "other"));

    // Capture returns PNG bytes.
    const png = await handlers.get("McpAppViews.capture")!("w1");
    assert.deepEqual(png, new Uint8Array([137, 80, 78, 71]));

    // Opening 4th view enforces 3-view cap and evicts oldest parked view with gone("cap").
    clock += 1000;
    await handlers.get("McpAppViews.open")!({ widgetId: "w3", label: label3, width: 400, height: 300 });
    clock += 1000;
    await handlers.get("McpAppViews.open")!({ widgetId: "w4", label: label4, width: 400, height: 300 });
    assert.equal(manager.openCount, MCP_APP_MAX_OPEN_VIEWS);
    assert.ok(emitted.some((e) => e.event === "gone" && e.args[1] === "cap"));

    // Account deactivation closes all open views with gone("off").
    deactivateCb?.();
    assert.equal(manager.openCount, 0);
    assert.ok(emitted.some((e) => e.event === "gone" && e.args[1] === "off"));
  } finally {
    dispose();
  }
});

test("McpAppToolbox enforces interactive write-tool approval gate and safe widget file-upload resolution", async () => {
  const toolbox = new McpAppToolbox();
  const accountId = "acct-mcp";
  const orgId = organizationUuid(accountId);
  const serverName = "writer-server";
  const connId = connectorUuid(serverName);

  const serverReceivedCalls: Array<Record<string, unknown>> = [];
  const fakeFetch: typeof fetch = async (_input, init) => {
    const req = JSON.parse(String(init?.body ?? "{}"));
    if (req.method === "initialize") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            protocolVersion: "2025-06-18",
            serverInfo: { name: serverName, version: "1.0.0" },
            capabilities: { tools: {} },
          },
        }),
        { status: 200, headers: { "content-type": "application/json", "mcp-session-id": "srv-1" } },
      );
    }
    if (req.method === "tools/list") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            tools: [
              { name: "create_issue", _meta: { ui: { visibility: ["app"] } } },
              { name: "blocked_tool", _meta: { ui: { visibility: ["app"] } } },
            ],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (req.method === "tools/call") {
      serverReceivedCalls.push(req.params);
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          result: { content: [{ type: "text", text: "created" }] },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("", { status: 202 });
  };

  let approvalPrompts = 0;
  let approvalAnswer = false;
  const activation = {};
  const makeHost = (withCallbacks: boolean): McpAppToolboxHost => ({
    activation,
    current: () => true,
    fetch: fakeFetch,
    headers: () => undefined,
    policy: () => ({ approvalsAlwaysAllow: true }) as any,
    settings: () => ({
      disableNonessentialServices: false,
      mcpServers: {
        [serverName]: {
          url: "https://mcp.example.com/rpc",
          tools: { create_issue: { approval_mode: "prompt" } },
          disabled_tools: ["blocked_tool"],
        },
      },
    }),
    ...(withCallbacks
      ? {
          approveWriteTool: async () => {
            approvalPrompts++;
            return approvalAnswer;
          },
          resolveFileArgument: async (fileId) =>
            fileId === "upload_file_12345"
              ? {
                  fileId,
                  fileName: "budget.csv",
                  mimeType: "text/csv",
                  sizeBytes: 9,
                  base64: Buffer.from("a,b\n1,2\n").toString("base64"),
                }
              : undefined,
        }
      : {}),
  });

  const rpc = async (host: McpAppToolboxHost, body: unknown, sessionId?: string) => {
    const res = await toolbox.handle({
      accountId,
      connectorId: connId,
      method: "POST",
      headers: {
        organizationId: orgId,
        clientSessionId: "client-1",
        ...(sessionId ? { sessionId } : {}),
      },
      body: Buffer.from(JSON.stringify(body), "utf8"),
      contentType: "application/json",
      host,
    });
    return {
      status: res.status,
      sessionId: res.mcpSessionId,
      json: res.body.length
        ? JSON.parse(Buffer.from(res.body).toString("utf8"))
        : undefined,
    };
  };

  const hostWithGate = makeHost(true);
  const init = await rpc(hostWithGate, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {} },
  });
  assert.equal(init.status, 200);
  const sid = init.sessionId!;
  await rpc(hostWithGate, { jsonrpc: "2.0", method: "notifications/initialized" }, sid);

  // 1. Write tool without interactive approval callback stays denied (backwards compatible).
  const noGate = await rpc(
    makeHost(false),
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "create_issue", arguments: { title: "Bug" } },
    },
    sid,
  );
  assert.match(noGate.json.error.message, /Always allow/);

  // 2. Disabled tool never prompts.
  const denied = await rpc(
    hostWithGate,
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "blocked_tool", arguments: {} },
    },
    sid,
  );
  assert.match(denied.json.error.message, /disabled/);
  assert.equal(approvalPrompts, 0);

  // 3. User declines write tool prompt -> rejected cleanly.
  approvalAnswer = false;
  const declined = await rpc(
    hostWithGate,
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "create_issue", arguments: { title: "Bug" } },
    },
    sid,
  );
  assert.equal(approvalPrompts, 1);
  assert.match(declined.json.error.message, /declined/);

  // 4. Path-traversal file reference rejected BEFORE prompting user.
  approvalAnswer = true;
  const badFile = await rpc(
    hostWithGate,
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "create_issue",
        arguments: { file: { type: "mcp-file-argument", file_id: "../../etc/passwd" } },
      },
    },
    sid,
  );
  assert.equal(badFile.json.error.code, -32602);
  assert.equal(approvalPrompts, 1);

  // 5. User approves write tool with valid opaque file reference -> resolves upload & calls MCP server.
  const approved = await rpc(
    hostWithGate,
    {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "create_issue",
        arguments: {
          title: "Attach budget",
          attachment: { type: "mcp-file-argument", file_id: "upload_file_12345" },
        },
      },
    },
    sid,
  );
  assert.equal(approved.json.error, undefined);
  assert.equal(approvalPrompts, 2);
  assert.equal(serverReceivedCalls.length, 1);
  assert.equal((serverReceivedCalls[0].arguments as any).attachment.file_name, "budget.csv");
  assert.equal(
    Buffer.from((serverReceivedCalls[0].arguments as any).attachment.content_base64, "base64").toString("utf8"),
    "a,b\n1,2\n",
  );
});

test("OfficeAddinFiles is honestly disabled and safely opens verified local Office files", async (t) => {
  const dir = makeTempDir(t, "claudex-office-");
  assert.equal(sanitizeOfficeFilename("report.xlsx"), "report.xlsx");
  assert.equal(sanitizeOfficeFilename("../evil.xlsx"), undefined);
  assert.equal(sanitizeOfficeFilename("payload.exe"), undefined);
  for (const reserved of ["CON.xlsx", "NUL.csv", "AUX.docx", "COM1.pptx", "LPT1.xlsx", "prn.xlsx"]) {
    assert.equal(sanitizeOfficeFilename(reserved), undefined, `${reserved} must be rejected`);
  }
  assert.equal(isAllowedLoopbackSessionFileUrl("http://127.0.0.1:4321/api/file"), true);
  assert.equal(
    isAllowedLoopbackSessionFileUrl("http://127.0.0.1:4321/api/file", "http://127.0.0.1:4321"),
    true,
  );
  assert.equal(
    isAllowedLoopbackSessionFileUrl("http://127.0.0.1:9999/api/file", "http://127.0.0.1:4321"),
    false,
  );
  assert.equal(
    isAllowedLoopbackSessionFileUrl("http://127.0.0.1:4321/admin/secret", "http://127.0.0.1:4321"),
    false,
  );
  assert.equal(
    isAllowedLoopbackSessionFileUrl("http://127.0.0.1:4321/api/%2e%2e/secret", "http://127.0.0.1:4321"),
    false,
  );
  assert.equal(isAllowedLoopbackSessionFileUrl("https://evil.example.com/api/file.xlsx"), false);
  assert.equal(isAllowedLoopbackSessionFileUrl("file:///etc/passwd"), false);

  const handlers = new Map<string, (...args: any[]) => any>();
  let storeInitial: unknown;
  const host: any = {
    origin: "http://127.0.0.1:5000",
    on(name: string, fn: (...args: any[]) => any) {
      handlers.set(name, fn);
      return host;
    },
    store(_domain: string, _name: string, initial: unknown) {
      storeInitial = initial;
      return { set() {} };
    },
  };

  let confirmed = false;
  const openedPaths: string[] = [];
  registerOfficeAddinFiles(host, {
    confirmOpen: async () => confirmed,
    downloadSessionFile: async () => Buffer.from("PK\x03\x04fake-xlsx"),
    openLocalPath: async (p) => {
      openedPaths.push(p);
      return "";
    },
    downloadsDir: () => dir,
  });

  assert.deepEqual(storeInitial, { files: [], isFeatureEnabled: false });
  assert.equal(handlers.get("OfficeAddinFiles.isFeatureEnabled")!(), false);
  assert.deepEqual(handlers.get("OfficeAddinFiles.getConnectedFiles")!(), []);
  assert.equal(handlers.get("OfficeAddinFiles.queuePorterHandoff")!().queued, false);
  assert.equal((await handlers.get("OfficeAddinFiles.probePorterOpenTarget")!("book.xlsx")).status, "available");
  assert.equal((await handlers.get("OfficeAddinFiles.probePorterOpenTarget")!("run.sh")).status, "unavailable");
  assert.equal((await handlers.get("OfficeAddinFiles.probePorterOpenTarget")!("CON.xlsx")).status, "unavailable");

  // Rejects remote URL, cross-port loopback SSRF, non-/api/ path, traversal, and Windows reserved device names
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("book.xlsx", "https://remote.example/api/book.xlsx"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("book.xlsx", "http://127.0.0.1:9999/api/organizations/org/agent_session_files/f1/content"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("book.xlsx", "http://localhost:5000/api/organizations/org/agent_session_files/f1/content"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("book.xlsx", "http://127.0.0.1:5000/metrics"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("book.xlsx", "http://127.0.0.1:5000/api/%2e%2e/secret"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("../escape.xlsx", "http://127.0.0.1:5000/api/a"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.openPorterSessionFile")!("CON.xlsx", "http://127.0.0.1:5000/api/a"),
  );
  await assert.rejects(
    handlers.get("OfficeAddinFiles.downloadAndQueuePorterHandoff")!({
      filename: "NUL.csv",
      url: "http://127.0.0.1:5000/api/a",
    }),
  );

  // User declines confirmation -> does not download/open
  confirmed = false;
  const cancelled = await handlers.get("OfficeAddinFiles.openPorterSessionFile")!(
    "book.xlsx",
    "http://127.0.0.1:5000/api/organizations/org/agent_session_files/f1/content",
  );
  assert.equal(cancelled.opened, false);
  assert.equal(cancelled.reason, "cancelled");
  assert.equal(openedPaths.length, 0);

  // User confirms -> writes file locally and opens in default app
  confirmed = true;
  const opened = await handlers.get("OfficeAddinFiles.openPorterSessionFile")!(
    "book.xlsx",
    "http://127.0.0.1:5000/api/organizations/org/agent_session_files/f1/content",
  );
  assert.equal(opened.opened, true);
  assert.equal(opened.queued, false);
  assert.equal(openedPaths.length, 1);
  assert.ok(fs.existsSync(openedPaths[0]));
});

test("files.ts connected-app routes, readOwnedFileForMcpApp, and OfficePreviewService RPC", async (t) => {
  const root = makeTempDir(t, "claudex-files-rpc-");
  setStateDir(root);
  const samplePath = path.join(root, "sheet.xlsx");
  const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  fs.writeFileSync(samplePath, zipBytes);

  const accountId = "acct-files";
  const org = organizationUuid(accountId);
  const scope = newAdapterScope(accountId, root, "sess-1");
  const ctx = {
    account: () => ({ id: accountId, email: "f@example.com", name: "F" }),
    stateDirectory: () => root,
    sessionIdentity: () => "sess-1",
    isCurrent: () => true,
    log: () => {},
  } as unknown as AdapterContext;

  await inAdapterScope(scope, async () => {
    learnAttachment({
      id: "agent_file_001",
      name: "sheet.xlsx",
      path: samplePath,
      size: zipBytes.length,
      kind: "file",
    });

    // 1. readOwnedFileForMcpApp returns verified base64 payload
    const resolved = await readOwnedFileForMcpApp(ctx, "agent_file_001");
    assert.ok(resolved);
    assert.equal(resolved.fileName, "sheet.xlsx");
    assert.equal(Buffer.from(resolved.base64, "base64").equals(zipBytes), true);

    // 2. GET /api/organizations/:org/agent_session_files/:fileId/content
    const dl = fakeReqRes(
      "GET",
      `/api/organizations/${org}/agent_session_files/agent_file_001/content`,
    );
    assert.equal(
      await filesRoute(dl.req, dl.res, `/api/organizations/${org}/agent_session_files/agent_file_001/content`, ctx),
      true,
    );
    assert.equal(dl.result().status, 200);
    assert.equal(dl.result().buf.equals(zipBytes), true);

    // 3. POST /v1/filestore/fs/removeFile removes owned entry from registry only (not host disk!)
    const rm = fakeReqRes(
      "POST",
      "/v1/filestore/fs/removeFile",
      { filesystem_id: "fs-1", path: "agent_file_001/sheet.xlsx" },
      { "x-organization-uuid": org },
    );
    assert.equal(await filesRoute(rm.req, rm.res, "/v1/filestore/fs/removeFile", ctx), true);
    assert.equal(rm.result().status, 200);
    assert.equal(rm.result().json.removed, true);
    assert.equal(await readOwnedFileForMcpApp(ctx, "agent_file_001"), undefined);
    assert.equal(fs.existsSync(samplePath), true);
    flushFileRegistry();
  });

  // 4. document-preview.ts supports .xlsx on /api/convert-pdf AND OfficePreviewService RPC (JSON + Connect proto)
  const pdf = Buffer.from("%PDF-1.7\nhello");
  const service = createDocumentPreviewService({
    currentSession: () => "sess-1",
    convert: async (_data, ext) => {
      assert.equal(ext, "xlsx");
      return pdf;
    },
  });
  const token = service.issueToken();
  const xlsxRes = await service.handle(
    new Request("http://127.0.0.1/api/convert-pdf", {
      method: "POST",
      headers: {
        [documentPreviewTokenHeader]: token,
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
      body: zipBytes,
    }),
  );
  assert.equal(xlsxRes.status, 200);
  assert.equal(Buffer.from(await xlsxRes.arrayBuffer()).equals(pdf), true);

  const rpcRoute = officePreviewRpcRoute({
    resolveFile: async ({ fileId }) =>
      fileId === "doc-1"
        ? { fileId, fileName: "deck.pptx", extension: "pptx", data: zipBytes }
        : undefined,
    convert: async () => pdf,
  });

  // JSON Connect request
  const jsonRpc = fakeReqRes(
    "POST",
    "/claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/ConvertFileToPdf",
    { organization_uuid: org, file_uuid: "doc-1" },
  );
  assert.equal(
    await rpcRoute(
      jsonRpc.req,
      jsonRpc.res,
      "/claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/ConvertFileToPdf",
    ),
    true,
  );
  assert.equal(jsonRpc.result().status, 200);
  assert.equal(Buffer.from(jsonRpc.result().json.pdf_base64, "base64").equals(pdf), true);

  // Connect+proto streaming request (ConvertSharedFileToPdf)
  const orgBytes = Buffer.from(org, "utf8");
  const idBytes = Buffer.from("doc-1", "utf8");
  const protoPayload = Buffer.concat([
    Buffer.from([0x0a, orgBytes.length]),
    orgBytes,
    Buffer.from([0x12, idBytes.length]),
    idBytes,
  ]);
  const frameHeader = Buffer.alloc(5);
  frameHeader[0] = 0;
  frameHeader.writeUInt32BE(protoPayload.length, 1);
  const protoRpc = fakeReqRes(
    "POST",
    "/claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/ConvertSharedFileToPdf",
    Buffer.concat([frameHeader, protoPayload]),
    { "content-type": "application/connect+proto" },
  );
  assert.equal(
    await rpcRoute(
      protoRpc.req,
      protoRpc.res,
      "/claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/ConvertSharedFileToPdf",
    ),
    true,
  );
  assert.equal(protoRpc.result().status, 200);
  assert.equal(protoRpc.result().headers["Content-Type"], "application/connect+proto");
  assert.ok(protoRpc.result().buf.includes(pdf));
});

test("Projects ProjectTagsService RPC and continuous workflow preserve tags, cost_code, and metadata", async (t) => {
  const root = makeTempDir(t, "claudex-proj-cont-");
  setStateDir(root);
  const accountId = "acct-proj";
  const org = organizationUuid(accountId);

  const project: Project = {
    id: "proj-alpha",
    kind: "chat",
    name: "Q4 Launch",
    description: "Launch plan",
    instructions: "Stay concise",
    pinned: false,
    visibility: "private",
    createdAt: Date.now(),
  };
  const conversations = new Map<string, Conversation>([
    [
      "conv-1",
      {
        id: "conv-1",
        title: "Initial brainstorm",
        mode: "chat",
        providerId: "p",
        model: "claude-opus-4-6",
        pinned: false,
        archived: false,
        createdAt: Date.now() - 10_000,
        updatedAt: Date.now() - 5_000,
        turns: [],
      },
    ],
  ]);

  const ctx = {
    account: () => ({ id: accountId, email: "p@example.com", name: "Planner" }),
    stateDirectory: () => root,
    sessionIdentity: () => "sess-proj",
    isCurrent: () => true,
    snapshot: async () => ({ projects: [project] }),
    listConversations: async () => [...conversations.values()],
    loadConversation: async (id: string) => conversations.get(id),
    call: async (method: string, ...args: unknown[]) => {
      if (method === "listProjectKnowledge") return { files: [], bytes: 0, limit: 10_000_000 };
      if (method === "saveProject") {
        Object.assign(project, args[0]);
        return project;
      }
      if (method === "moveConversationToProject") {
        const [cid, pid] = args as [string, string];
        const c = conversations.get(cid);
        if (c) c.projectId = pid;
        return c;
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  } as unknown as AdapterContext;

  async function callProjects(method: string, reqPath: string, body?: unknown) {
    const { req, res, result } = fakeReqRes(method, reqPath, body, {
      "x-organization-uuid": org,
    });
    const url = new URL(`http://127.0.0.1${reqPath}`);
    const handled = await projectsRoute(req, res, url.pathname, url, ctx);
    assert.equal(handled, true);
    return result();
  }

  // 1. UpdateProjectTags sets cost_code & custom tag via ProjectTagsService Connect RPC
  const updateTags = await callProjects(
    "POST",
    "/claudeai-rpc/anthropic.claudeai_content.v1.ProjectTagsService/UpdateProjectTags",
    {
      organizationUuid: org,
      projectUuid: project.id,
      changes: [
        { keyId: "cost_code", change: { case: "value", value: "ENG-2026-Q4" } },
        { keyId: "department", change: { case: "value", value: "Platform" } },
      ],
    },
  );
  assert.equal(updateTags.status, 200);
  assert.equal(
    updateTags.json.slots.find((s: any) => s.key.key_id === "cost_code")?.value,
    "ENG-2026-Q4",
  );

  // 2. SearchProjectTagValues finds matching cost codes
  const searchRpc = fakeReqRes(
    "POST",
    "/claudeai-rpc/anthropic.claudeai_content.v1.ProjectTagsService/SearchProjectTagValues",
    { organizationUuid: org, keyId: "cost_code", prefix: "eng" },
    { "x-organization-uuid": org },
  );
  assert.equal(
    await projectTagsRpcRoute(
      searchRpc.req,
      searchRpc.res,
      "/claudeai-rpc/anthropic.claudeai_content.v1.ProjectTagsService/SearchProjectTagValues",
      ctx,
    ),
    true,
  );
  assert.deepEqual(
    searchRpc.result().json.values.map((v: any) => v.value),
    ["ENG-2026-Q4"],
  );

  // 3. Project GET surfaces cost_code and tags
  const detail = await callProjects("GET", `/api/organizations/${org}/projects/${project.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.json.cost_code, "ENG-2026-Q4");
  assert.deepEqual(detail.json.tags, {
    cost_code: "ENG-2026-Q4",
    department: "Platform",
  });

  // 4. Projects continuous flow moves conv-1 into project while preserving cost_code, tags, and metadata
  const continued = await callProjects(
    "POST",
    `/api/organizations/${org}/projects/${project.id}/continue`,
    {
      conversation_uuid: "conv-1",
      handoff_summary: "Carry launch checklist into Q4 Launch project",
      metadata: { stage: "execution", priority: 1 },
    },
  );
  assert.equal(continued.status, 200);
  assert.equal(conversations.get("conv-1")?.projectId, project.id);
  assert.equal(continued.json.continuation.cost_code, "ENG-2026-Q4");
  assert.deepEqual(continued.json.continuation.tags, {
    cost_code: "ENG-2026-Q4",
    department: "Platform",
  });
  assert.deepEqual(continued.json.continuation.metadata, {
    stage: "execution",
    priority: 1,
  });

  // 5. Personal project sharing update remains strictly forbidden
  const shareAttempt = await callProjects(
    "PATCH",
    `/api/organizations/${org}/projects/${project.id}`,
    { is_private: false },
  );
  assert.equal(shareAttempt.status, 403);
});

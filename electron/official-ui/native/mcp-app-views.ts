/**
 * Local MCP App Views host & sandboxed `claude-mcp-app:` protocol
 * (official 18.35363.2 `index.chunk-C8BB4mcN.js`).
 *
 * Exports:
 * - `mcpAppScheme`, `mcpAppPartition`, `mcpAppEipcPrefix`, `mcpAppSandboxResponseHeaders`
 * - `mcpAppViewUrl(label)`, `isMcpAppBridgeSender(senderFrame)`, `buildMcpAppSandboxHtml()`
 * - `registerMcpAppProtocol(session, isAuthorizedUrl)` (protocol wiring entrypoint)
 * - `McpAppViewManager` (pure lifecycle & security manager)
 * - `registerMcpAppViews(host, options?)` (EIPC registration entrypoint for `McpAppViews.*` & `McpAppViewBridge.*`)
 */
import path from "node:path";
import * as electron from "electron";
import type {
  BrowserWindow,
  Session,
  WebContents,
  WebContentsView,
} from "electron";
import { z } from "zod";
import type { NativeHost } from "./host";

export const mcpAppScheme = "claude-mcp-app";
export const mcpAppPartition = "mcp-app-widgets";
export const mcpAppEipcPrefix =
  "$eipc_message$_c7ffe15e-17f6-65bd-8514-a9166dbe74e3_$_claude.mcpAppView_$_";

export const MCP_APP_MAX_WIDGET_TO_HOST_BYTES = 262_144;
export const MCP_APP_MAX_HOST_TO_WIDGET_BYTES = 8_388_608;
export const MCP_APP_MAX_OPEN_VIEWS = 3;
export const MCP_APP_MAX_HEIGHT = 640;
export const MCP_APP_IDLE_TIMEOUT_MS = 60_000;
export const MCP_APP_SHOW_COOLDOWN_MS = 500;
export const MCP_APP_RESIZE_COOLDOWN_MS = 250;
export const MCP_APP_CAPTURE_COOLDOWN_MS = 250;
export const MCP_APP_BOUNDS_LIMIT = 1_000_000;
export const MCP_APP_UPSTREAM_RATE_BYTES_PER_SEC = 1_048_576;
export const MCP_APP_UPSTREAM_BURST_BYTES = 2 * MCP_APP_UPSTREAM_RATE_BYTES_PER_SEC;
export const MCP_APP_UPSTREAM_FRAME_OVERHEAD = 4096;

const LABEL_RE = /^[0-9a-f]{32}$/;
const AUTHORIZED_REQUEST_TTL_MS = 10_000;

export type McpAppOpenResult =
  | "ok"
  | "not_allowed"
  | "bad_label"
  | "already_open"
  | "not_closed"
  | "closed"
  | "no_window";

export type McpAppShowHow = "rest" | "act";

export type McpAppShowResult =
  | "shown"
  | "no_view"
  | "window_hidden"
  | "too_soon"
  | "bad_bounds"
  | "act_only";

export type McpAppGoneReason = "cap" | "idle" | "failed" | "off";

export type McpAppLeftReason =
  | "key"
  | "wheel"
  | "pointer"
  | "silent"
  | "other"
  | "keyboard";

export interface McpAppBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
}

export const mcpAppSandboxResponseHeaders: Readonly<Record<string, string>> =
  Object.freeze({
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": [
      "default-src 'none'",
      "script-src 'unsafe-inline' 'unsafe-eval' blob: data:",
      "style-src 'unsafe-inline'",
      "img-src data: blob:",
      "font-src data:",
      "media-src blob: data:",
      "connect-src blob: data:",
      "worker-src 'none'",
      "frame-src 'none'",
      "base-uri 'none'",
      "object-src 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join("; "),
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), fullscreen=(), clipboard-write=(), picture-in-picture=(), display-capture=(), usb=(), serial=(), hid=(), midi=(), screen-wake-lock=(), publickey-credentials-get=(), publickey-credentials-create=(), payment=(), clipboard-read=(), idle-detection=(), window-management=(), accelerometer=(), gyroscope=(), magnetometer=()",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });

export function mcpAppViewUrl(label: string): string | undefined {
  return LABEL_RE.test(label)
    ? `${mcpAppScheme}://${label}.localhost/mcp_apps`
    : undefined;
}

export function isMcpAppBridgeSender(
  senderFrame: { url?: string; parent?: unknown } | null | undefined,
): boolean {
  if (!senderFrame || !senderFrame.url || senderFrame.parent !== null) {
    return false;
  }
  try {
    return new URL(senderFrame.url).protocol === `${mcpAppScheme}:`;
  } catch {
    return false;
  }
}

/**
 * Self-contained MCP-UI proxy document served on `claude-mcp-app://<label>.localhost/mcp_apps`.
 * Hosts the widget HTML inside a double-sandboxed `<iframe sandbox="allow-scripts allow-forms">`
 * (opaque `null` origin) and relays JSON-RPC messages over `window.mcpAppBridge`.
 */
export function buildMcpAppSandboxHtml(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light dark" />
<meta name="viewport" content="initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<title>MCP App Sandbox</title>
<style>html,body{margin:0;height:100vh;width:100vw;overflow:hidden}body{display:flex;flex-direction:column}*{box-sizing:border-box}iframe{border:0;width:100%;height:100%;flex-grow:1;background:transparent}</style>
</head>
<body>
<script>
(function(){
  var inner = null;
  var innerReady = false;
  var queuedToInner = [];
  function sendToHost(payload) {
    try {
      if (window.mcpAppBridge && typeof window.mcpAppBridge.postMessage === "function") {
        window.mcpAppBridge.postMessage(typeof payload === "string" ? payload : JSON.stringify(payload));
      }
    } catch {}
  }
  function sendToInner(msg) {
    if (!inner || !inner.contentWindow || !innerReady) {
      if (queuedToInner.length < 64) queuedToInner.push(msg);
      return;
    }
    try { inner.contentWindow.postMessage(msg, "*"); } catch {}
  }
  function mountHtml(html) {
    if (inner) inner.remove();
    innerReady = false;
    var frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-forms");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.addEventListener("load", function() {
      innerReady = true;
      var batch = queuedToInner.splice(0, queuedToInner.length);
      for (var i = 0; i < batch.length; i++) sendToInner(batch[i]);
    });
    frame.srcdoc = html;
    document.body.appendChild(frame);
    inner = frame;
  }
  window.mcpAppBridgeReceive = function(raw) {
    var msg;
    try { msg = JSON.parse(raw); } catch (err) {
      sendToHost({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error", data: String(err && err.message || err) } });
      return;
    }
    if (msg && msg.method === "ui/notifications/sandbox-resource-ready" && msg.params && typeof msg.params.html === "string") {
      mountHtml(msg.params.html);
      return;
    }
    if (msg && msg.method === "ui/notifications/host-context-changed" && msg.params && (msg.params.theme === "light" || msg.params.theme === "dark")) {
      document.documentElement.style.colorScheme = msg.params.theme;
    }
    sendToInner(msg);
  };
  window.addEventListener("message", function(event) {
    if (!inner || event.source !== inner.contentWindow || event.origin !== "null") return;
    innerReady = true;
    sendToHost(event.data);
  });
  sendToHost({ jsonrpc: "2.0", method: "ui/notifications/sandbox-proxy-ready", params: {} });
})();
</script>
</body>
</html>`;
}

/**
 * Registers the isolated `claude-mcp-app:` protocol handler and strict session
 * lockdown on an Electron session partition (`mcp-app-widgets`).
 */
export function registerMcpAppProtocol(
  sess: Session,
  isAuthorizedUrl: (url: string, webContentsId?: number) => boolean,
  htmlProvider: () => string = buildMcpAppSandboxHtml,
) {
  if (sess.protocol.isProtocolHandled(mcpAppScheme)) return;

  sess.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false),
  );
  sess.setPermissionCheckHandler(() => false);
  sess.setDevicePermissionHandler(() => false);
  sess.setBluetoothPairingHandler((_details, callback) =>
    callback({ confirmed: false }),
  );
  sess.on("will-download", (event) => event.preventDefault());

  const authorizedLoads = new Map<string, number[]>();
  sess.webRequest.onBeforeRequest((details, callback) => {
    const allowed =
      details.resourceType === "mainFrame" &&
      details.webContentsId !== undefined &&
      isAuthorizedUrl(details.url, details.webContentsId);
    if (allowed) {
      const list = authorizedLoads.get(details.url) ?? [];
      list.push(Date.now() + AUTHORIZED_REQUEST_TTL_MS);
      authorizedLoads.set(details.url, list);
    }
    callback({ cancel: !allowed });
  });

  sess.protocol.handle(mcpAppScheme, (request) => {
    const now = Date.now();
    const deadlines = (authorizedLoads.get(request.url) ?? []).filter(
      (until) => until > now,
    );
    const ticket = deadlines.shift();
    if (deadlines.length > 0) authorizedLoads.set(request.url, deadlines);
    else authorizedLoads.delete(request.url);

    if (ticket === undefined) {
      return new Response(null, {
        status: 403,
        headers: mcpAppSandboxResponseHeaders,
      });
    }
    if (request.method !== "GET" || !isAuthorizedUrl(request.url)) {
      return new Response(null, {
        status: 404,
        headers: mcpAppSandboxResponseHeaders,
      });
    }
    return new Response(htmlProvider(), {
      status: 200,
      headers: mcpAppSandboxResponseHeaders,
    });
  });
}

export interface ManagedMcpAppViewSurface {
  readonly webContentsId: number;
  getUrl(): string;
  loadUrl(url: string): Promise<void>;
  sendToView(json: string): void;
  applyBounds(bounds: McpAppBounds): void;
  parkOffscreen(size: { width: number; height: number }): void;
  focus(): void;
  capturePng(): Promise<Uint8Array | null>;
  dispose(): void;
}

export interface McpAppViewFactoryContext {
  widgetId: string;
  url: string;
  size: { width: number; height: number };
  onWidgetMessage(json: string): void;
  onWidgetActed(): void;
  onWidgetFailed(reason: string): void;
}

export interface McpAppViewManagerOptions {
  allowed?: () => boolean;
  windowAvailable?: () => boolean;
  windowVisible?: () => boolean;
  windowContentWidth?: () => number;
  maxOpenViews?: number;
  idleTimeoutMs?: number;
  showCooldownMs?: number;
  resizeCooldownMs?: number;
  captureCooldownMs?: number;
  now?: () => number;
  createView(context: McpAppViewFactoryContext): Promise<ManagedMcpAppViewSurface> | ManagedMcpAppViewSurface;
  onMessage(widgetId: string, json: string): void;
  onActed(widgetId: string): void;
  onLeft(widgetId: string, reason: McpAppLeftReason): void;
  onGone(widgetId: string, reason: McpAppGoneReason): void;
}

interface ViewRecord {
  widgetId: string;
  url: string;
  surface: ManagedMcpAppViewSurface;
  state: "born" | "parked" | "live";
  size: { width: number; height: number };
  rect?: McpAppBounds;
  how?: McpAppShowHow;
  restedAt: number;
  shownAt: number;
  heardAt: number;
  resizedAt: number;
  picturedAt: number;
  upLeft: number;
  upAt: number;
  idleTimer?: ReturnType<typeof setTimeout>;
}

const openParamsSchema = z.object({
  widgetId: z.string().min(1).max(128),
  label: z.string().min(1).max(128),
  width: z.number().finite(),
  height: z.number().finite(),
});

const boundsSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  radius: z.number().finite().min(0).optional(),
});

const showParamsSchema = z.object({
  widgetId: z.string().min(1).max(128),
  bounds: boundsSchema,
  how: z.enum(["rest", "act"]),
});

const resizeParamsSchema = z.object({
  widgetId: z.string().min(1).max(128),
  width: z.number().finite(),
  height: z.number().finite(),
});

function sameRect(a: McpAppBounds, b: McpAppBounds): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height
  );
}

function clampDim(value: number, max: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(max, Math.max(1, Math.round(value)));
}

/**
 * Pure lifecycle, bounds, rate-limit, and flood-control manager for MCP App views.
 * Works identically in Electron (backed by `WebContentsView`) and in Node unit tests.
 */
export class McpAppViewManager {
  private readonly views = new Map<string, ViewRecord>();
  private readonly opening = new Set<string>();
  private readonly maxOpenViews: number;
  private readonly idleTimeoutMs: number;
  private readonly showCooldownMs: number;
  private readonly resizeCooldownMs: number;
  private readonly captureCooldownMs: number;
  private readonly now: () => number;

  constructor(private readonly options: McpAppViewManagerOptions) {
    this.maxOpenViews = options.maxOpenViews ?? MCP_APP_MAX_OPEN_VIEWS;
    this.idleTimeoutMs = options.idleTimeoutMs ?? MCP_APP_IDLE_TIMEOUT_MS;
    this.showCooldownMs = options.showCooldownMs ?? MCP_APP_SHOW_COOLDOWN_MS;
    this.resizeCooldownMs =
      options.resizeCooldownMs ?? MCP_APP_RESIZE_COOLDOWN_MS;
    this.captureCooldownMs =
      options.captureCooldownMs ?? MCP_APP_CAPTURE_COOLDOWN_MS;
    this.now = options.now ?? (() => Date.now());
  }

  isAuthorizedUrl(url: string, webContentsId?: number): boolean {
    for (const record of this.views.values()) {
      if (
        record.url === url &&
        (webContentsId === undefined ||
          record.surface.webContentsId === webContentsId)
      ) {
        return true;
      }
    }
    return false;
  }

  get openCount(): number {
    return this.views.size;
  }

  getViewState(widgetId: string): ViewRecord["state"] | undefined {
    return this.views.get(widgetId)?.state;
  }

  private clampSize(width: number, height: number) {
    const maxWidth = Math.max(1, Math.floor(this.options.windowContentWidth?.() ?? 1440));
    return {
      width: clampDim(width, maxWidth),
      height: clampDim(height, MCP_APP_MAX_HEIGHT),
    };
  }

  private armIdleTimer(record: ViewRecord) {
    clearTimeout(record.idleTimer);
    const remaining = Math.max(0, record.restedAt + this.idleTimeoutMs - this.now());
    record.idleTimer = setTimeout(() => {
      if (this.views.get(record.widgetId) === record && record.state !== "live") {
        this.terminate(record, "idle");
      }
    }, remaining);
    record.idleTimer.unref?.();
  }

  private parkRecord(record: ViewRecord, leftReason?: McpAppLeftReason) {
    const wasLive = record.state === "live";
    record.surface.parkOffscreen(record.size);
    if (wasLive) record.restedAt = this.now();
    record.state = "parked";
    record.how = undefined;
    record.rect = undefined;
    this.armIdleTimer(record);
    if (wasLive && leftReason !== undefined) {
      this.options.onLeft(record.widgetId, leftReason);
    }
  }

  private destroyRecord(record: ViewRecord) {
    if (this.views.get(record.widgetId) !== record) return;
    clearTimeout(record.idleTimer);
    this.views.delete(record.widgetId);
    try {
      record.surface.dispose();
    } catch {}
  }

  private terminate(record: ViewRecord, reason: McpAppGoneReason) {
    if (this.views.get(record.widgetId) !== record) return;
    this.destroyRecord(record);
    this.options.onGone(record.widgetId, reason);
  }

  receiveFromViewByWebContentsId(webContentsId: number, json: string): boolean {
    if (
      typeof json !== "string" ||
      json.length > MCP_APP_MAX_WIDGET_TO_HOST_BYTES
    ) {
      return false;
    }
    for (const record of this.views.values()) {
      if (record.surface.webContentsId === webContentsId) {
        this.handleWidgetMessage(record, json);
        return true;
      }
    }
    return false;
  }

  private handleWidgetMessage(record: ViewRecord, json: string) {
    if (this.views.get(record.widgetId) !== record) return;
    if (record.surface.getUrl() !== record.url) return;
    if (
      typeof json !== "string" ||
      json.length > MCP_APP_MAX_WIDGET_TO_HOST_BYTES
    ) {
      return;
    }
    const ts = this.now();
    const refilled =
      record.upLeft +
      ((ts - record.upAt) * MCP_APP_UPSTREAM_RATE_BYTES_PER_SEC) / 1000;
    record.upLeft = Math.min(MCP_APP_UPSTREAM_BURST_BYTES, refilled);
    record.upAt = ts;
    record.upLeft -= json.length + MCP_APP_UPSTREAM_FRAME_OVERHEAD;
    if (record.upLeft < 0) {
      this.terminate(record, "failed");
      return;
    }
    this.options.onMessage(record.widgetId, json);
  }

  async open(raw: unknown): Promise<McpAppOpenResult> {
    if (this.options.allowed && !this.options.allowed()) return "not_allowed";
    const parsed = openParamsSchema.safeParse(raw);
    if (!parsed.success) return "bad_label";
    const { widgetId, label, width, height } = parsed.data;
    const url = mcpAppViewUrl(label);
    if (!url) return "bad_label";
    if (this.opening.has(widgetId) || this.views.has(widgetId)) {
      return "already_open";
    }
    if (this.options.windowAvailable && !this.options.windowAvailable()) {
      return "no_window";
    }

    this.opening.add(widgetId);
    try {
      while (this.views.size >= this.maxOpenViews) {
        const candidate = [...this.views.values()]
          .filter((v) => v.state !== "live")
          .sort((a, b) => a.restedAt - b.restedAt)[0]
          ?? [...this.views.values()].sort((a, b) => a.restedAt - b.restedAt)[0];
        if (!candidate) break;
        this.terminate(candidate, "cap");
      }

      const size = this.clampSize(width, height);
      const ts = this.now();
      let record!: ViewRecord;
      const surface = await this.options.createView({
        widgetId,
        url,
        size,
        onWidgetMessage: (json) => {
          if (record) this.handleWidgetMessage(record, json);
        },
        onWidgetActed: () => {
          if (record && this.views.get(widgetId) === record && record.state === "live") {
            record.how = "act";
            this.options.onActed(widgetId);
          }
        },
        onWidgetFailed: () => {
          if (record) this.terminate(record, "failed");
        },
      });
      if (!this.opening.has(widgetId)) {
        surface.dispose();
        return "closed";
      }
      record = {
        widgetId,
        url,
        surface,
        state: "born",
        size,
        restedAt: ts,
        shownAt: 0,
        heardAt: 0,
        resizedAt: 0,
        picturedAt: 0,
        upLeft: MCP_APP_UPSTREAM_BURST_BYTES,
        upAt: ts,
      };
      this.views.set(widgetId, record);
      this.armIdleTimer(record);
      void surface.loadUrl(url).catch(() => {
        this.terminate(record, "failed");
      });
      return "ok";
    } finally {
      this.opening.delete(widgetId);
    }
  }

  post(widgetId: string, json: string): void {
    const record = this.views.get(widgetId);
    if (
      !record ||
      typeof json !== "string" ||
      json.length > MCP_APP_MAX_HOST_TO_WIDGET_BYTES
    ) {
      return;
    }
    record.surface.sendToView(json);
  }

  show(raw: unknown): McpAppShowResult {
    const parsed = showParamsSchema.safeParse(raw);
    if (!parsed.success) return "bad_bounds";
    const { widgetId, bounds, how } = parsed.data;
    const record = this.views.get(widgetId);
    if (!record) return "no_view";
    if (this.options.allowed && !this.options.allowed()) {
      this.closeAll("off");
      return "no_view";
    }
    if (
      ![bounds.x, bounds.y, bounds.width, bounds.height].every(
        (v) => Math.abs(v) <= MCP_APP_BOUNDS_LIMIT,
      )
    ) {
      return "bad_bounds";
    }
    if (record.state === "live" && record.rect) {
      if (sameRect(record.rect, bounds)) {
        if (how === "act" && record.how !== "act") {
          record.how = "act";
          record.surface.focus();
        }
        return "shown";
      }
      this.parkRecord(record, "silent");
      return "too_soon";
    }
    if (this.options.windowVisible && !this.options.windowVisible()) {
      return "window_hidden";
    }
    const ts = this.now();
    if (record.shownAt > 0 && ts - record.shownAt < this.showCooldownMs) {
      return "too_soon";
    }
    for (const other of [...this.views.values()]) {
      if (other !== record && other.state === "live") {
        this.parkRecord(other, "other");
      }
    }
    clearTimeout(record.idleTimer);
    const applied: McpAppBounds = {
      ...bounds,
      width: Math.min(bounds.width, record.size.width),
      height: Math.min(bounds.height, record.size.height),
    };
    record.surface.applyBounds(applied);
    record.state = "live";
    record.how = how;
    record.rect = bounds;
    record.shownAt = ts;
    record.heardAt = ts;
    if (how === "act") record.surface.focus();
    return "shown";
  }

  stillHere(widgetId: string, rawBounds: unknown): void {
    const record = this.views.get(widgetId);
    if (!record || record.state !== "live" || !record.rect) return;
    const parsed = boundsSchema.safeParse(rawBounds);
    if (!parsed.success) return;
    if (sameRect(record.rect, parsed.data)) {
      record.heardAt = this.now();
    } else {
      this.parkRecord(record, "silent");
    }
  }

  park(widgetId: string): void {
    const record = this.views.get(widgetId);
    if (record?.state === "live") {
      this.parkRecord(record);
    }
  }

  resize(raw: unknown): boolean {
    const parsed = resizeParamsSchema.safeParse(raw);
    if (!parsed.success) return false;
    const { widgetId, width, height } = parsed.data;
    const record = this.views.get(widgetId);
    const ts = this.now();
    if (
      !record ||
      record.state === "live" ||
      (record.resizedAt > 0 && ts - record.resizedAt < this.resizeCooldownMs)
    ) {
      return false;
    }
    record.resizedAt = ts;
    record.size = this.clampSize(width, height);
    record.surface.parkOffscreen(record.size);
    return true;
  }

  async capture(widgetId: string): Promise<Uint8Array | null> {
    const record = this.views.get(widgetId);
    if (!record) return null;
    const wait = record.picturedAt + this.captureCooldownMs - this.now();
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    if (this.views.get(widgetId) !== record) return null;
    try {
      const png = await record.surface.capturePng();
      record.picturedAt = this.now();
      if (png !== null && record.state === "born" && this.views.get(widgetId) === record) {
        this.parkRecord(record);
      }
      return png;
    } catch {
      record.picturedAt = this.now();
      return null;
    }
  }

  close(widgetId: string): void {
    this.opening.delete(widgetId);
    const record = this.views.get(widgetId);
    if (record) this.destroyRecord(record);
  }

  closeAll(reason: McpAppGoneReason): void {
    this.opening.clear();
    for (const record of [...this.views.values()]) {
      this.terminate(record, reason);
    }
  }
}

export interface RegisterMcpAppViewsOptions {
  getWindow?: () => BrowserWindow | undefined;
  preloadPath?: string;
  allowed?: () => boolean;
  eipcPrefix?: string;
  createView?: McpAppViewManagerOptions["createView"];
  maxOpenViews?: number;
  idleTimeoutMs?: number;
  showCooldownMs?: number;
  resizeCooldownMs?: number;
  captureCooldownMs?: number;
  now?: () => number;
}

function createElectronMcpAppViewFactory(
  getWindow: () => BrowserWindow | undefined,
  isAuthorizedUrl: (url: string, webContentsId?: number) => boolean,
  preloadPath: string | undefined,
  eipcPrefix: string,
): McpAppViewManagerOptions["createView"] {
  let widgetSession: Session | undefined;
  const receiveChannel = `${eipcPrefix}McpAppViewBridge_$_receive`;

  return (context: McpAppViewFactoryContext): ManagedMcpAppViewSurface => {
    const { WebContentsView: WCV, app, session } = electron;
    if (!widgetSession) {
      widgetSession = session.fromPartition(mcpAppPartition);
      registerMcpAppProtocol(widgetSession, isAuthorizedUrl);
    }
    const resolvedPreload =
      preloadPath ??
      path.join(app.getAppPath(), "dist-electron", "mcp-app-view-preload.cjs");
    const view: WebContentsView = new WCV({
      webPreferences: {
        session: widgetSession,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webSecurity: true,
        webviewTag: false,
        spellcheck: false,
        focusOnNavigation: false,
        backgroundThrottling: false,
        preload: resolvedPreload,
        additionalArguments: [`--mcp-app-eipc-prefix=${eipcPrefix}`],
      },
    });
    const wc: WebContents = view.webContents;
    wc.setAudioMuted(true);
    wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.on("will-navigate", (event, target) => {
      if (target !== context.url) event.preventDefault();
    });
    wc.on("will-redirect", (event, target) => {
      if (target !== context.url) event.preventDefault();
    });
    wc.on("will-attach-webview", (event) => event.preventDefault());
    wc.on("will-prevent-unload", (event) => event.preventDefault());
    wc.on("enter-html-full-screen", () => context.onWidgetFailed("fullscreen"));
    wc.on("preload-error", () => context.onWidgetFailed("preload_failed"));
    wc.on("render-process-gone", (_event, details) => {
      if (details.reason !== "clean-exit") {
        context.onWidgetFailed("process_gone");
      }
    });
    wc.on("unresponsive", () => context.onWidgetFailed("unresponsive"));

    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.contentView.addChildView(view);
      view.setBounds({
        x: -10_000 - context.size.width,
        y: -context.size.height,
        width: context.size.width,
        height: context.size.height,
      });
    }

    return {
      webContentsId: wc.id,
      getUrl: () => (wc.isDestroyed() ? "" : wc.getURL()),
      loadUrl: (url) => wc.loadURL(url),
      sendToView: (json) => {
        if (!wc.isDestroyed()) wc.send(receiveChannel, json);
      },
      applyBounds: (bounds) => {
        if (!wc.isDestroyed()) {
          view.setBounds({
            x: Math.round(bounds.x),
            y: Math.round(bounds.y),
            width: Math.max(1, Math.round(bounds.width)),
            height: Math.max(1, Math.round(bounds.height)),
          });
          if (typeof bounds.radius === "number") {
            view.setBorderRadius(Math.max(0, Math.round(bounds.radius)));
          }
        }
      },
      parkOffscreen: (size) => {
        if (!wc.isDestroyed()) {
          view.setBounds({
            x: -10_000 - size.width,
            y: -size.height,
            width: size.width,
            height: size.height,
          });
        }
      },
      focus: () => {
        if (!wc.isDestroyed()) wc.focus();
      },
      capturePng: async () => {
        if (wc.isDestroyed()) return null;
        const image = await wc.capturePage();
        if (image.isEmpty()) return null;
        return new Uint8Array(image.toPNG());
      },
      dispose: () => {
        try {
          const owner = getWindow();
          if (owner && !owner.isDestroyed()) {
            owner.contentView.removeChildView(view);
          }
        } catch {}
        if (!wc.isDestroyed()) wc.close();
      },
    };
  };
}

/**
 * Registers the `McpAppViews` and `McpAppViewBridge` EIPC domains on `host`.
 * Returns `{ manager, dispose }` for integration wiring and clean teardown.
 */
export function registerMcpAppViews(
  host: NativeHost,
  options: RegisterMcpAppViewsOptions = {},
) {
  const domain = "McpAppViews";
  const prefix = options.eipcPrefix ?? mcpAppEipcPrefix;
  const getWindow = options.getWindow ?? (() => undefined);

  let manager!: McpAppViewManager;
  const createView =
    options.createView ??
    createElectronMcpAppViewFactory(
      getWindow,
      (url, id) => manager.isAuthorizedUrl(url, id),
      options.preloadPath,
      prefix,
    );

  manager = new McpAppViewManager({
    allowed: options.allowed ?? (() => true),
    windowAvailable: () => {
      if (options.createView) return true;
      const win = getWindow();
      return !!win && !win.isDestroyed();
    },
    windowVisible: () => {
      if (options.createView) return true;
      const win = getWindow();
      return !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
    },
    windowContentWidth: () => {
      const win = getWindow();
      return win && !win.isDestroyed() ? win.getContentSize()[0] : 1440;
    },
    maxOpenViews: options.maxOpenViews,
    idleTimeoutMs: options.idleTimeoutMs,
    showCooldownMs: options.showCooldownMs,
    resizeCooldownMs: options.resizeCooldownMs,
    captureCooldownMs: options.captureCooldownMs,
    now: options.now,
    createView,
    onMessage: (widgetId, json) => host.emit(domain, "message", widgetId, json),
    onActed: (widgetId) => host.emit(domain, "acted", widgetId),
    onLeft: (widgetId, reason) => host.emit(domain, "left", widgetId, reason),
    onGone: (widgetId, reason) => host.emit(domain, "gone", widgetId, reason),
  });

  host
    .on(`${domain}.open`, (params: unknown) => manager.open(params))
    .on(`${domain}.post`, (widgetId: unknown, json: unknown) => {
      if (typeof widgetId === "string" && typeof json === "string") {
        manager.post(widgetId, json);
      }
    })
    .on(`${domain}.show`, (params: unknown) => manager.show(params))
    .on(`${domain}.stillHere`, (widgetId: unknown, bounds: unknown) => {
      if (typeof widgetId === "string") manager.stillHere(widgetId, bounds);
    })
    .on(`${domain}.park`, (widgetId: unknown) => {
      if (typeof widgetId === "string") manager.park(widgetId);
    })
    .on(`${domain}.resize`, (params: unknown) => manager.resize(params))
    .on(`${domain}.capture`, (widgetId: unknown) =>
      typeof widgetId === "string" ? manager.capture(widgetId) : null,
    )
    .on(`${domain}.close`, (widgetId: unknown) => {
      if (typeof widgetId === "string") manager.close(widgetId);
    });

  // Wire Electron ipcMain handler for sandboxed `claude-mcp-app:` view bridge when running in Electron.
  const bridgeChannel = `${prefix}McpAppViewBridge_$_post`;
  const ipcMain = electron?.ipcMain;
  let bridgeInstalled = false;
  if (ipcMain && typeof ipcMain.handle === "function") {
    try {
      ipcMain.removeHandler(bridgeChannel);
      ipcMain.handle(bridgeChannel, (event, json: unknown) => {
        if (!isMcpAppBridgeSender(event.senderFrame)) return;
        if (typeof json !== "string") return;
        manager.receiveFromViewByWebContentsId(event.sender.id, json);
      });
      bridgeInstalled = true;
    } catch {
      /* Non-Electron test runtime. */
    }
  }

  // Also expose `McpAppViewBridge.post` on host for unified dispatch/testing.
  host.on("McpAppViewBridge.post", (json: unknown, sender?: { senderFrame?: { url?: string; parent?: unknown }; webContentsId?: number }) => {
    if (sender && !isMcpAppBridgeSender(sender.senderFrame)) {
      throw new Error("MCP App bridge sender is not an authorized top-level widget frame.");
    }
    if (typeof json !== "string" || json.length > MCP_APP_MAX_WIDGET_TO_HOST_BYTES) {
      return false;
    }
    if (sender?.webContentsId !== undefined) {
      return manager.receiveFromViewByWebContentsId(sender.webContentsId, json);
    }
    return false;
  });

  const stopRetire = host.ctx.onAccountDeactivating?.(() => {
    manager.closeAll("off");
  });

  return {
    manager,
    dispose: () => {
      stopRetire?.();
      manager.closeAll("off");
      if (bridgeInstalled) {
        try {
          ipcMain.removeHandler(bridgeChannel);
        } catch {}
      }
    },
  };
}

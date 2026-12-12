/**
 * Companion Side Window & Local MCP Job Bridge (official 18.35363.2 `index.chunk-k3oXqcdi.js`).
 *
 * Exposes:
 * - `SideWindowJobHost` & `runSideWindowConnectorTool`: pure, unit-testable JSON
 *   protocol host matching `sideWindow.js`'s `window.claudeJobs` MessagePort bridge.
 * - Origin/navigation/request/permission policy guards.
 * - `createSideWindowController` / `openSideWindow` / `closeSideWindow` for Electron
 *   main-process wiring.
 */
import path from "node:path";
import * as electron from "electron";
import type {
  BrowserWindow,
  MessagePortMain,
  Session,
  WebContents,
} from "electron";
import { z } from "zod";

export const SIDE_WINDOW_PORT_CHANNEL = "side-window-port";
export const SIDE_WINDOW_PARTITION = "side-window";
export const SIDE_WINDOW_CONNECT_TIMEOUT_MS = 30_000;
export const SIDE_WINDOW_CALL_TIMEOUT_MS = 300_000;
export const SIDE_WINDOW_MAX_MESSAGE_LENGTH = 16_000;
export const SIDE_WINDOW_MAX_ARGS_KEYS = 8;
export const SIDE_WINDOW_MAX_RESULT_BYTES = 4_000_000;

const JOB_ID_RE = /^[0-9a-f]{6}$/;
const IDENTIFIER_RE = /^[a-z_]{1,64}$/;
const ARG_VALUE_RE =
  /^(?!\p{M}|.*\n\p{M}|.*\p{M}{4})(?:\n|[^\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}])+$/su;

const PROBLEM_UNREADABLE =
  "Nothing was sent, because something in this job can't be used. Fix it, then try again.";
const PROBLEM_UNKNOWN =
  "The job's result is unknown. Check before trying again.";
const PROBLEM_INTERRUPTED =
  "The job didn't finish, and its result is unknown. Check before trying again.";
const PROBLEM_BUSY =
  "Another job is still running. Stop it or wait for it to finish.";
const STEP_WORKING = "Working on it";

const jobStartPayloadSchema = z.strictObject({
  id: z.string().regex(JOB_ID_RE),
  tool: z.string().regex(IDENTIFIER_RE),
  args: z
    .record(
      z.string().regex(IDENTIFIER_RE),
      z.string().trim().min(1).regex(ARG_VALUE_RE),
    )
    .refine((value) => Object.keys(value).length <= SIDE_WINDOW_MAX_ARGS_KEYS),
});

const sideWindowCommandSchema = z.discriminatedUnion("method", [
  z.strictObject({
    method: z.literal("job.hello"),
    args: z.tuple([]),
  }),
  z.strictObject({
    method: z.literal("job.start"),
    args: z.tuple([jobStartPayloadSchema]),
  }),
  z.strictObject({
    method: z.literal("job.stop"),
    args: z.tuple([z.string().regex(JOB_ID_RE)]),
  }),
]);

const unreadableJobStartSchema = z.object({
  method: z.literal("job.start"),
  args: z.tuple([z.object({ id: z.string().regex(JOB_ID_RE) })]),
});

export type SideWindowJobRequest = z.infer<typeof jobStartPayloadSchema>;

export interface SideWindowJobOutcome {
  result?: Record<string, unknown>;
  problem?: string;
}

export type SideWindowOutboundMessage =
  | { door: boolean }
  | {
      job: {
        id: string;
        at: "work" | "done" | "failed" | "refused" | "stopped";
        step: string;
        result?: Record<string, unknown>;
        problem?: string;
      };
    };

export interface SideWindowConnectorToolResult {
  isError?: boolean;
  content?: Array<{ text?: string }>;
  structuredContent?: unknown;
}

export interface SideWindowConnectorBridge {
  settingsKnown(): Promise<boolean> | boolean;
  isConfigured(server: string): Promise<boolean> | boolean;
  connect(server: string, signal?: AbortSignal): Promise<boolean>;
  isTurnedOff(server: string, toolName: string): boolean;
  call(
    server: string,
    tool: string,
    args: Record<string, string>,
    meta: Record<string, boolean>,
    signal: AbortSignal,
  ): Promise<SideWindowConnectorToolResult>;
}

export interface SideWindowReach {
  page: string;
  server: string;
  mark: string;
  tools: Record<string, string>;
}

export interface SideWindowSignInPolicy {
  pages: string[];
  frames: string[];
  services?: string[];
}

export interface SideWindowConfig {
  title: string;
  reach: SideWindowReach;
  signIn?: SideWindowSignInPolicy;
  preloadPath?: string;
  width?: number;
  height?: number;
  allowMicrophone?: () => Promise<boolean>;
}

type ParsedCommand =
  | z.infer<typeof sideWindowCommandSchema>
  | { method: "job.unreadable"; id: string };

export function parseSideWindowCommand(raw: unknown): ParsedCommand | null {
  if (typeof raw !== "string" || raw.length > SIDE_WINDOW_MAX_MESSAGE_LENGTH) {
    return null;
  }
  try {
    const json: unknown = JSON.parse(raw);
    const parsed = sideWindowCommandSchema.safeParse(json);
    if (parsed.success) return parsed.data;
    const unreadable = unreadableJobStartSchema.safeParse(json);
    if (unreadable.success) {
      return { method: "job.unreadable", id: unreadable.data.args[0].id };
    }
    return null;
  } catch {
    return null;
  }
}

export function formatSideWindowToolResult(
  response: SideWindowConnectorToolResult,
): SideWindowJobOutcome {
  if (response.isError === true) {
    const firstText = Array.isArray(response.content)
      ? response.content[0]?.text
      : undefined;
    return {
      problem:
        typeof firstText === "string" && firstText !== ""
          ? firstText.slice(0, 200)
          : "The connector refused this and gave no reason.",
    };
  }
  const structured = response.structuredContent;
  if (
    typeof structured === "object" &&
    structured !== null &&
    !Array.isArray(structured)
  ) {
    const serialized = JSON.stringify(structured);
    if (Buffer.byteLength(serialized, "utf8") <= SIDE_WINDOW_MAX_RESULT_BYTES) {
      return { result: structured as Record<string, unknown> };
    }
  }
  return { problem: PROBLEM_UNKNOWN };
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Executes a validated Side Window job through a local MCP connector bridge,
 * enforcing connector config presence, user tool toggles, connect/call timeouts,
 * and the 4 MB structuredContent cap.
 */
export async function runSideWindowConnectorTool(
  job: SideWindowJobRequest,
  signal: AbortSignal,
  connector: SideWindowConnectorBridge,
  reach: Pick<SideWindowReach, "server" | "mark" | "tools">,
  timeouts: { connectMs?: number; callMs?: number } = {},
): Promise<SideWindowJobOutcome> {
  if (!(await connector.settingsKnown())) {
    return {
      problem:
        "The app can't read your connector settings yet, so nothing was sent. Check that you're signed in, then try again.",
    };
  }
  if (!(await connector.isConfigured(reach.server))) {
    return {
      problem:
        "The app can't find the connector, so nothing was sent. Check your connector settings, or ask your administrator.",
    };
  }
  const connectMs = timeouts.connectMs ?? SIDE_WINDOW_CONNECT_TIMEOUT_MS;
  const connected = await withTimeout(
    Promise.resolve(connector.connect(reach.server, signal)),
    connectMs,
    "the connector did not connect in time",
  ).catch(() => false);
  if (!connected) {
    return {
      problem: "The connector did not start, so nothing was sent. Try again.",
    };
  }
  const canonicalTool = reach.tools[job.tool] ?? job.tool;
  if (connector.isTurnedOff(reach.server, canonicalTool)) {
    return {
      problem: `The connector's ${canonicalTool} tool is off, so nothing was sent. Turn it on in your connector settings, then try again.`,
    };
  }
  signal.throwIfAborted();
  const callMs = timeouts.callMs ?? SIDE_WINDOW_CALL_TIMEOUT_MS;
  const timeoutAbort = new AbortController();
  const timer = setTimeout(() => timeoutAbort.abort("timed out"), callMs);
  timer.unref?.();
  try {
    const mergedSignal = AbortSignal.any([signal, timeoutAbort.signal]);
    const raw = await withTimeout(
      connector.call(
        reach.server,
        job.tool,
        job.args,
        { [reach.mark]: true },
        mergedSignal,
      ),
      callMs,
      "the connector did not answer in time",
    );
    return formatSideWindowToolResult(raw);
  } finally {
    clearTimeout(timer);
  }
}

export interface SideWindowJobHostOptions {
  say(message: SideWindowOutboundMessage): void;
  mayRun(tool: string): boolean;
  run(
    job: SideWindowJobRequest,
    signal: AbortSignal,
  ): Promise<SideWindowJobOutcome>;
  onError?: (error: unknown) => void;
}

/**
 * Pure protocol state machine for `window.claudeJobs` over the Side Window MessagePort.
 * Enforces single in-flight job concurrency, strict schema validation, and clean abort.
 */
export class SideWindowJobHost {
  private active:
    | { job: SideWindowJobRequest; stop: AbortController }
    | null = null;

  constructor(private readonly options: SideWindowJobHostOptions) {}

  get activeJobId(): string | null {
    return this.active?.job.id ?? null;
  }

  heard(raw: unknown): void {
    const command = parseSideWindowCommand(raw);
    if (!command) return;
    switch (command.method) {
      case "job.hello":
        this.options.say({ door: true });
        return;
      case "job.start":
        void this.start(command.args[0]).catch((error) =>
          this.options.onError?.(error),
        );
        return;
      case "job.unreadable":
        this.finish(command.id, "refused", { problem: PROBLEM_UNREADABLE });
        return;
      case "job.stop":
        if (this.active?.job.id === command.args[0]) {
          const id = this.active.job.id;
          this.close();
          this.finish(id, "stopped", { problem: PROBLEM_INTERRUPTED });
        }
        return;
    }
  }

  close(): void {
    this.active?.stop.abort();
    this.active = null;
  }

  private work(id: string, step: string) {
    this.options.say({ job: { id, at: "work", step } });
  }

  private finish(
    id: string,
    at: "done" | "failed" | "refused" | "stopped",
    outcome: SideWindowJobOutcome = {},
  ) {
    this.options.say({
      job: {
        id,
        at,
        step: "",
        result: outcome.result ?? {},
        problem: outcome.problem ?? "",
      },
    });
  }

  private async start(job: SideWindowJobRequest): Promise<void> {
    if (this.active !== null) {
      this.finish(job.id, "refused", { problem: PROBLEM_BUSY });
      return;
    }
    if (!this.options.mayRun(job.tool)) {
      this.finish(job.id, "refused", { problem: PROBLEM_UNREADABLE });
      return;
    }
    const entry = { job, stop: new AbortController() };
    this.active = entry;
    this.work(job.id, STEP_WORKING);
    const outcome = await this.options
      .run(job, entry.stop.signal)
      .catch((error): SideWindowJobOutcome => {
        if (!entry.stop.signal.aborted) this.options.onError?.(error);
        return { problem: PROBLEM_INTERRUPTED };
      });
    if (this.active === entry) {
      this.active = null;
      this.finish(
        job.id,
        outcome.problem === undefined ? "done" : "failed",
        outcome,
      );
    }
  }
}

export function normalizeSideWindowOrigin(rawUrl: string): string {
  try {
    return new URL(rawUrl.replace(/^wss:/, "https:")).origin;
  } catch {
    return "";
  }
}

function matchesSignInFrame(
  policy: SideWindowSignInPolicy | undefined,
  origin: string,
): boolean {
  if (!policy || !origin) return false;
  return policy.frames.some((pattern) =>
    pattern.startsWith("https://*.")
      ? origin.startsWith("https://") && origin.endsWith(pattern.slice(9))
      : pattern === origin,
  );
}

export function isAllowedSideWindowNavigation(
  pageOrigin: string,
  targetUrl: string,
  isMainFrame: boolean,
  signIn?: SideWindowSignInPolicy,
): boolean {
  const origin = normalizeSideWindowOrigin(targetUrl);
  if (!origin) return false;
  if (origin === pageOrigin) return true;
  return isMainFrame
    ? (signIn?.pages.includes(origin) ?? false)
    : matchesSignInFrame(signIn, origin);
}

export function isAllowedSideWindowRequest(
  pageOrigin: string,
  url: string,
  resourceType: string,
  initiatorOrigin: string,
  signIn?: SideWindowSignInPolicy,
): boolean {
  if (resourceType === "mainFrame" || resourceType === "subFrame") {
    return isAllowedSideWindowNavigation(
      pageOrigin,
      url,
      resourceType === "mainFrame",
      signIn,
    );
  }
  const origin = normalizeSideWindowOrigin(url);
  if (origin === pageOrigin) return true;
  const initiatorAllowed =
    (signIn?.pages.includes(initiatorOrigin) ?? false) ||
    matchesSignInFrame(signIn, initiatorOrigin);
  return initiatorAllowed && /^(https|wss):/.test(url);
}

export function isAllowedSideWindowPermission(
  pageOrigin: string,
  permission: string,
  requestingUrl: string,
  isMainFrame: boolean,
  mediaTypes?: string[],
): "allow" | "prompt-mic" | "deny" {
  if (!isMainFrame || normalizeSideWindowOrigin(requestingUrl) !== pageOrigin) {
    return "deny";
  }
  if (permission === "screen-wake-lock") return "allow";
  if (
    permission === "media" &&
    mediaTypes?.length === 1 &&
    mediaTypes[0] === "audio"
  ) {
    return "prompt-mic";
  }
  return "deny";
}

function configureSideWindowSession(
  sess: Session,
  pageOrigin: string,
  signIn: SideWindowSignInPolicy | undefined,
  allowMicrophone: () => Promise<boolean>,
) {
  const blockDownload = (event: Electron.Event) => event.preventDefault();
  sess.webRequest.onBeforeRequest((details, callback) => {
    const initiator = (() => {
      try {
        const frameOrigin = details.frame?.origin ?? "";
        const init = (details as { initiatorOrigin?: string }).initiatorOrigin;
        return !init || init === frameOrigin ? frameOrigin : "";
      } catch {
        return "";
      }
    })();
    const allowed = isAllowedSideWindowRequest(
      pageOrigin,
      details.url,
      details.resourceType,
      initiator,
      signIn,
    );
    callback({ cancel: !allowed });
  });
  sess.setPermissionCheckHandler((_wc, permission, origin, details) => {
    const mediaTypes =
      details.mediaType === undefined ? undefined : [details.mediaType];
    return (
      isAllowedSideWindowPermission(
        pageOrigin,
        permission,
        origin,
        details.isMainFrame,
        mediaTypes,
      ) !== "deny"
    );
  });
  sess.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const mediaTypes =
      "mediaTypes" in details && Array.isArray(details.mediaTypes)
        ? details.mediaTypes
        : undefined;
    const verdict = isAllowedSideWindowPermission(
      pageOrigin,
      permission,
      details.requestingUrl,
      details.isMainFrame,
      mediaTypes,
    );
    if (verdict === "allow") {
      callback(true);
      return;
    }
    if (verdict !== "prompt-mic") {
      callback(false);
      return;
    }
    void allowMicrophone()
      .then(async (ok) => {
        if (!ok) return false;
        if (process.platform === "darwin") {
          return electron.systemPreferences.askForMediaAccess("microphone");
        }
        return true;
      })
      .then(callback)
      .catch(() => callback(false));
  });
  sess.setDevicePermissionHandler(() => false);
  sess.setBluetoothPairingHandler((_details, callback) =>
    callback({ confirmed: false }),
  );
  sess.off("will-download", blockDownload);
  sess.on("will-download", blockDownload);
}

function lockSideWindowWebContents(
  wc: WebContents,
  pageOrigin: string,
  signIn: SideWindowSignInPolicy | undefined,
) {
  const guardNavigation = (
    event: Electron.Event,
    url: string,
    isMainFrame: boolean,
  ) => {
    if (!isAllowedSideWindowNavigation(pageOrigin, url, isMainFrame, signIn)) {
      event.preventDefault();
    }
  };
  wc.on("will-frame-navigate", (event) =>
    guardNavigation(event, event.url, event.isMainFrame),
  );
  wc.on("will-redirect", (event) =>
    guardNavigation(event, event.url, event.isMainFrame),
  );
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-prevent-unload", (event) => event.preventDefault());
  wc.on("will-attach-webview", (event) => event.preventDefault());
  wc.on("select-client-certificate", (event, _url, _list, callback) => {
    event.preventDefault();
    callback(undefined as unknown as Electron.Certificate);
  });
  wc.on("select-bluetooth-device", (event, _list, callback) => {
    event.preventDefault();
    callback("");
  });
  wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
}

function attachSideWindowBridge(
  win: BrowserWindow,
  wc: WebContents,
  reach: SideWindowReach,
  getConnector: () => Promise<SideWindowConnectorBridge> | SideWindowConnectorBridge,
): () => void {
  const pageOrigin = normalizeSideWindowOrigin(reach.page);
  let activePort: MessagePortMain | null = null;
  let activeHost: SideWindowJobHost | null = null;

  const detach = () => {
    const host = activeHost;
    const port = activePort;
    activeHost = null;
    activePort = null;
    host?.close();
    try {
      port?.close();
    } catch {}
  };

  wc.on("render-process-gone", () => {
    detach();
    if (!win.isDestroyed()) win.close();
  });

  wc.on("dom-ready", () => {
    detach();
    if (normalizeSideWindowOrigin(wc.getURL()) !== pageOrigin) return;
    const { port1, port2 } = new electron.MessageChannelMain();
    const host = new SideWindowJobHost({
      say: (message) => {
        if (activePort === port1) port1.postMessage(JSON.stringify(message));
      },
      mayRun: (tool) => Object.hasOwn(reach.tools, tool),
      run: async (job, signal) =>
        runSideWindowConnectorTool(job, signal, await getConnector(), reach),
    });
    activePort = port1;
    activeHost = host;
    port1.on("message", ({ data }) => host.heard(data));
    port1.on("close", () => {
      if (activePort === port1) detach();
    });
    port1.start();
    wc.mainFrame.postMessage(SIDE_WINDOW_PORT_CHANNEL, pageOrigin, [port2]);
  });

  return detach;
}

export interface SideWindowController {
  open(
    config: SideWindowConfig,
    getConnector: () =>
      | Promise<SideWindowConnectorBridge>
      | SideWindowConnectorBridge,
  ): BrowserWindow | null;
  close(): void;
  clearStorage(): Promise<void>;
  isOpen(): boolean;
  window(): BrowserWindow | null;
}

export function createSideWindowController(): SideWindowController {
  let current: BrowserWindow | null = null;
  let clearPending = false;
  let micPromptAbort = new AbortController();

  async function clearStorage() {
    const sess = electron.session?.fromPartition(SIDE_WINDOW_PARTITION);
    if (!sess) return;
    await Promise.all([
      sess.clearStorageData(),
      sess.clearCache(),
      sess.clearAuthCache(),
    ]);
    clearPending = false;
  }

  function close() {
    clearPending = true;
    if (current && !current.isDestroyed()) current.close();
    else void clearStorage().catch(() => undefined);
  }

  function open(
    config: SideWindowConfig,
    getConnector: () =>
      | Promise<SideWindowConnectorBridge>
      | SideWindowConnectorBridge,
  ): BrowserWindow | null {
    const pageOrigin = normalizeSideWindowOrigin(config.reach.page);
    if (!pageOrigin || !/^https?:\/\//.test(pageOrigin)) return null;
    if (current && !current.isDestroyed()) {
      current.show();
      current.focus();
      return current;
    }

    const { BrowserWindow: BW, app, dialog, session } = electron;
    const sess = session.fromPartition(SIDE_WINDOW_PARTITION);
    micPromptAbort = new AbortController();

    const askMic =
      config.allowMicrophone ??
      (async () => {
        if (!current || current.isDestroyed()) return false;
        const { response } = await dialog.showMessageBox(current, {
          signal: micPromptAbort.signal,
          type: "question",
          message: "Let this window use your microphone?",
          buttons: ["Don’t allow", "Allow"],
          defaultId: 0,
          cancelId: 0,
        });
        return response === 1 && !micPromptAbort.signal.aborted;
      });

    configureSideWindowSession(sess, pageOrigin, config.signIn, askMic);

    const preload =
      config.preloadPath ??
      path.join(app.getAppPath(), "dist-electron", "side-window-preload.cjs");
    const win = new BW({
      title: config.title,
      width: config.width ?? 1440,
      height: config.height ?? 900,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        disableDialogs: true,
        session: sess,
        preload,
        additionalArguments: [`--side-window-origin=${pageOrigin}`],
      },
    });
    win.on("page-title-updated", (event) => event.preventDefault());
    current = win;
    lockSideWindowWebContents(win.webContents, pageOrigin, config.signIn);
    const detach = attachSideWindowBridge(
      win,
      win.webContents,
      config.reach,
      getConnector,
    );
    win.on("closed", () => {
      if (current === win) current = null;
      micPromptAbort.abort();
      detach();
      void clearStorage().catch(() => undefined);
    });

    const load = async () => {
      if (clearPending) await clearStorage();
      await win.webContents.loadURL(config.reach.page);
    };
    void load().catch(() => {
      if (!win.isDestroyed()) win.close();
    });
    return win;
  }

  return {
    open,
    close,
    clearStorage,
    isOpen: () => current !== null && !current.isDestroyed(),
    window: () => (current && !current.isDestroyed() ? current : null),
  };
}

const defaultSideWindow = createSideWindowController();
export const openSideWindow = defaultSideWindow.open;
export const closeSideWindow = defaultSideWindow.close;
export const clearSideWindowStorage = defaultSideWindow.clearStorage;

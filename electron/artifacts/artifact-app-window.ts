import { createRequire } from "node:module";
import path from "node:path";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import type {
  ArtifactAppInstaller,
  InstalledArtifactApp,
} from "./artifact-app-installer";
import {
  normalizeArtifactAppCapability,
  normalizeArtifactAppUuid,
  type ArtifactAppCapability,
  type ArtifactAppDevicePermission,
  type ArtifactAppPermissionStore,
} from "./artifact-app-permissions";

const nodeRequire = createRequire(import.meta.url);
function loadElectron(): Partial<typeof import("electron")> {
  try {
    const mod = nodeRequire("electron");
    return mod && typeof mod === "object"
      ? (mod as typeof import("electron"))
      : {};
  } catch {
    return {};
  }
}

export const ARTIFACT_APP_LAUNCH_FLAG = "--artifact-app";
const NODE_APIS_CALL_CHANNEL = "artifact-app:node-apis-call";
const DRAG_REGIONS_CHANNEL = "artifact-app:drag-regions";

export interface ArtifactAppPageAbout {
  title: string;
  author?: {
    kind: "human" | "agent";
    name?: string;
    self: boolean;
    channel?: string;
  };
  when?: {
    kind: "updated" | "created";
    at: string;
  };
  notice?: "disclaimer" | "unpublished" | "by_author" | "by_agent";
}

export interface ArtifactAppPageState {
  artifactUuid: string;
  about?: ArtifactAppPageAbout;
  offered: boolean;
  working: boolean;
  asks: boolean;
  shellDialogOpen: boolean;
  titleRowMade: boolean;
  gone: boolean;
  dialogState?: { pick: number; state: "late" | "open" | "closed" };
}

export interface ArtifactAppWindowManagerOptions {
  /** Base origin serving the official UI artifact route (e.g. `http://127.0.0.1:<port>`). */
  readonly getOrigin: () => string;
  /** Path to compiled `artifact-app-preload.cjs`. */
  readonly preloadPath: string;
  /** Permission store enforcing default-deny capability & Electron 45 device permissions. */
  readonly permissions: ArtifactAppPermissionStore;
  /** Optional current organization UUID appended as `?org=<uuid>` to the artifact URL. */
  readonly getOrgUuid?: () => string | undefined;
  /** Interactive prompt when an artifact app requests a capability. */
  readonly promptCapability?: (
    artifactUuid: string,
    capability: ArtifactAppCapability,
    window: BrowserWindow,
  ) => Promise<boolean>;
  /** Interactive prompt when an artifact app requests a device permission (camera/mic/geo/display-capture). */
  readonly promptDevicePermission?: (
    artifactUuid: string,
    permission: ArtifactAppDevicePermission,
    origin: string,
    window: BrowserWindow,
  ) => Promise<boolean>;
  /** Show top bar chrome inside the standalone artifact app window. */
  readonly showBar?: boolean;
  /** Report title row layout to main process. */
  readonly titleRow?: boolean;
  /** Optional hook executed before loading the artifact URL (e.g. attach auth cookie & ArtifactAppPage IPC). */
  readonly beforeLoad?: (
    window: BrowserWindow,
    origin: string,
  ) => Promise<void> | void;
  /** Optional window factory override for testing. */
  readonly createWindow?: (
    options: Electron.BrowserWindowConstructorOptions,
  ) => BrowserWindow;
}

export interface LaunchArtifactAppDeps {
  readonly installer: ArtifactAppInstaller;
  readonly windowManager: ArtifactAppWindowManager;
  /** Must return true if the active account session is signed in and current. */
  readonly isCurrent?: () => boolean;
}

export type LaunchArtifactAppResult =
  | { readonly launched: true; readonly artifactUuid: string; readonly window: BrowserWindow }
  | {
      readonly launched: false;
      readonly reason:
        | "no_arg"
        | "invalid_uuid"
        | "not_installed"
        | "account_unavailable";
      readonly artifactUuid?: string;
    };

/**
 * Extracts and strictly validates `--artifact-app=<uuid>` (or `--artifact-app <uuid>`)
 * from process argv. Rejects malformed or path-traversal values.
 */
export function parseArtifactAppLaunchArg(
  argv: readonly string[],
): { found: false } | { found: true; valid: true; artifactUuid: string } | { found: true; valid: false } {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === ARTIFACT_APP_LAUNCH_FLAG) {
      const next = argv[i + 1];
      if (!next) return { found: true, valid: false };
      try {
        return {
          found: true,
          valid: true,
          artifactUuid: normalizeArtifactAppUuid(next),
        };
      } catch {
        return { found: true, valid: false };
      }
    }
    if (arg.startsWith(`${ARTIFACT_APP_LAUNCH_FLAG}=`)) {
      const raw = arg.slice(ARTIFACT_APP_LAUNCH_FLAG.length + 1);
      try {
        return {
          found: true,
          valid: true,
          artifactUuid: normalizeArtifactAppUuid(raw),
        };
      } catch {
        return { found: true, valid: false };
      }
    }
  }
  return { found: false };
}

/**
 * Builds the hardened Electron `BrowserWindowConstructorOptions` for a standalone
 * Artifact App window (`sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true`).
 */
export function buildArtifactAppWindowOptions(params: {
  app: InstalledArtifactApp;
  preloadPath: string;
  dark: boolean;
  floating?: boolean;
  showBar?: boolean;
  titleRow?: boolean;
}): Electron.BrowserWindowConstructorOptions {
  const additionalArguments = [
    `${ARTIFACT_APP_LAUNCH_FLAG}=${params.app.artifactUuid}`,
    ...(params.showBar ? ["--artifact-app-bar"] : []),
    ...(params.titleRow ? ["--artifact-app-title-row"] : []),
  ];
  return {
    show: false,
    width: 1080,
    height: 760,
    minWidth: 480,
    minHeight: 360,
    title: params.app.title,
    backgroundColor: params.dark ? "#181817" : "#f8f8f6",
    autoHideMenuBar: true,
    alwaysOnTop: Boolean(params.floating),
    webPreferences: {
      preload: params.preloadPath,
      partition: `persist:artifact-app-${params.app.artifactUuid}`,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      additionalArguments,
    },
  };
}

export function artifactAppUrl(
  origin: string,
  artifactUuid: string,
  orgUuid?: string,
): string {
  const safeUuid = normalizeArtifactAppUuid(artifactUuid);
  const url = new URL(`/code/artifact/${safeUuid}`, origin);
  if (orgUuid) {
    url.searchParams.set("org", normalizeArtifactAppUuid(orgUuid));
  }
  url.searchParams.set("standalone", "1");
  return url.href;
}

export class ArtifactAppWindowManager {
  private readonly windows = new Map<string, BrowserWindow>();
  private readonly pageStates = new Map<string, ArtifactAppPageState>();
  private readonly windowDisposers = new Map<string, () => void>();
  private readonly options: ArtifactAppWindowManagerOptions;

  constructor(options: ArtifactAppWindowManagerOptions) {
    this.options = options;
  }

  getWindow(rawUuid: string): BrowserWindow | undefined {
    try {
      const uuid = normalizeArtifactAppUuid(rawUuid);
      const win = this.windows.get(uuid);
      if (win && !win.isDestroyed()) return win;
      return undefined;
    } catch {
      return undefined;
    }
  }

  getOpenUuids(): string[] {
    return [...this.windows.entries()]
      .filter(([, win]) => !win.isDestroyed())
      .map(([uuid]) => uuid);
  }

  getPageState(rawUuid: string): ArtifactAppPageState | undefined {
    try {
      return this.pageStates.get(normalizeArtifactAppUuid(rawUuid));
    } catch {
      return undefined;
    }
  }

  updatePageState(
    rawUuid: string,
    updater: (state: ArtifactAppPageState) => void,
  ): ArtifactAppPageState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    let state = this.pageStates.get(artifactUuid);
    if (!state) {
      state = {
        artifactUuid,
        offered: false,
        working: false,
        asks: false,
        shellDialogOpen: false,
        titleRowMade: false,
        gone: false,
      };
      this.pageStates.set(artifactUuid, state);
    }
    updater(state);
    return state;
  }

  async open(app: InstalledArtifactApp): Promise<BrowserWindow> {
    const artifactUuid = normalizeArtifactAppUuid(app.artifactUuid);
    const existing = this.windows.get(artifactUuid);
    if (existing && !existing.isDestroyed()) {
      existing.show();
      existing.focus();
      return existing;
    }

    const origin = this.options.getOrigin();
    const orgUuid = app.orgUuid ?? this.options.getOrgUuid?.();
    const targetUrl = artifactAppUrl(origin, artifactUuid, orgUuid);
    const floatingGranted = this.options.permissions.isGranted(
      artifactUuid,
      "floatingWindow",
    );

    const electron = loadElectron();
    const winOptions = buildArtifactAppWindowOptions({
      app,
      preloadPath: path.resolve(this.options.preloadPath),
      dark: electron.nativeTheme?.shouldUseDarkColors ?? false,
      floating: floatingGranted,
      showBar: this.options.showBar,
      titleRow: this.options.titleRow,
    });

    const win = this.options.createWindow
      ? this.options.createWindow(winOptions)
      : (() => {
          if (!electron.BrowserWindow) {
            throw new Error("Electron BrowserWindow is unavailable.");
          }
          return new electron.BrowserWindow(winOptions);
        })();

    this.windows.set(artifactUuid, win);
    this.updatePageState(artifactUuid, (state) => {
      state.gone = false;
    });

    const detachPermissions = this.options.permissions.attachSessionPermissions(
      win.webContents.session,
      artifactUuid,
      {
        allowedOrigins: [origin],
        promptDevicePermission: this.options.promptDevicePermission
          ? (uuid, perm, reqOrigin) =>
              this.options.promptDevicePermission!(uuid, perm, reqOrigin, win)
          : undefined,
      },
    );

    const allowedOrigin = new URL(origin).origin;
    win.webContents.on("will-navigate", (event, nextUrl) => {
      try {
        if (new URL(nextUrl).origin !== allowedOrigin) {
          event.preventDefault();
        }
      } catch {
        event.preventDefault();
      }
    });

    win.webContents.setWindowOpenHandler(({ url }) => {
      try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:") {
          void loadElectron().shell?.openExternal(parsed.href);
        }
      } catch {
        // Deny invalid URLs.
      }
      return { action: "deny" };
    });

    const handleNodeApiCall = async (
      event: IpcMainInvokeEvent,
      rawCall: unknown,
    ): Promise<
      { ok: true; value: unknown } | { ok: false; error: { code: string; message: string } }
    > => {
      if (win.isDestroyed()) {
        return {
          ok: false,
          error: { code: "ECANCELED", message: "Artifact app window closed." },
        };
      }
      const senderUrl = event.senderFrame?.url ?? "";
      let senderOrigin: string | undefined;
      try {
        senderOrigin = new URL(senderUrl).origin;
      } catch {
        senderOrigin = undefined;
      }
      if (senderOrigin !== allowedOrigin) {
        return {
          ok: false,
          error: { code: "EACCES", message: "Untrusted frame origin." },
        };
      }
      if (
        !rawCall ||
        typeof rawCall !== "object" ||
        typeof (rawCall as { module?: unknown }).module !== "string" ||
        typeof (rawCall as { method?: unknown }).method !== "string"
      ) {
        return {
          ok: false,
          error: { code: "EINVAL", message: "Invalid desktop API call." },
        };
      }
      const { module: mod, method, args = [] } = rawCall as {
        module: string;
        method: string;
        args?: unknown[];
      };
      const gate = this.options.permissions.canInvokeNodeApi(
        artifactUuid,
        mod,
        method,
      );
      if (!gate.allowed) {
        return {
          ok: false,
          error: { code: "EACCES", message: gate.reason },
        };
      }
      try {
        const value = await this.executeNodeApi(
          win,
          artifactUuid,
          mod,
          method,
          Array.isArray(args) ? args : [],
        );
        return { ok: true, value };
      } catch (error) {
        return {
          ok: false,
          error: {
            code: "EIO",
            message:
              error instanceof Error ? error.message : "Desktop API call failed.",
          },
        };
      }
    };

    win.webContents.ipc.handle(NODE_APIS_CALL_CHANNEL, handleNodeApiCall);

    const dispose = () => {
      detachPermissions();
      if (!win.isDestroyed()) {
        try {
          win.webContents.ipc.removeHandler(NODE_APIS_CALL_CHANNEL);
        } catch {
          // Ignore teardown race.
        }
      }
      if (this.windows.get(artifactUuid) === win) {
        this.windows.delete(artifactUuid);
      }
      this.windowDisposers.delete(artifactUuid);
    };
    this.windowDisposers.set(artifactUuid, dispose);
    win.once("closed", dispose);

    await this.options.beforeLoad?.(win, origin);
    await win.loadURL(targetUrl);
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
    }
    return win;
  }

  private async executeNodeApi(
    win: BrowserWindow,
    artifactUuid: string,
    mod: string,
    method: string,
    args: unknown[],
  ): Promise<unknown> {
    if (mod === "permissions") {
      if (method === "declare") {
        this.options.permissions.declare(artifactUuid, args[0]);
        return this.options.permissions.getState(artifactUuid).capabilities;
      }
      if (method === "state") {
        const state = this.options.permissions.getState(artifactUuid);
        if (typeof args[0] === "string") {
          const cap = normalizeArtifactAppCapability(args[0]);
          return cap ? state.capabilities[cap] : "denied";
        }
        return state.capabilities;
      }
      if (method === "request") {
        const cap = normalizeArtifactAppCapability(args[0]);
        if (!cap) return "denied";
        const decision = await this.options.permissions.request(
          artifactUuid,
          cap,
          this.options.promptCapability
            ? (uuid, c) => this.options.promptCapability!(uuid, c, win)
            : undefined,
        );
        if (cap === "floatingWindow" && !win.isDestroyed()) {
          win.setAlwaysOnTop(decision === "granted");
        }
        return decision;
      }
      if (method === "manage") {
        return true;
      }
    }
    if (mod === "os") {
      if (method === "platform") return process.platform;
      if (method === "arch") return process.arch;
    }
    if (mod === "install") {
      if (method === "state") return "installed";
      if (method === "request") return "alreadyInstalled";
    }
    if (mod === "window") {
      if (method === "getBounds") return win.getBounds();
      if (method === "show") {
        win.show();
        return true;
      }
      if (method === "hide") {
        win.hide();
        return true;
      }
      if (method === "setDraggableRegions") {
        const regions = Array.isArray(args[0]) ? args[0].slice(0, 64) : [];
        win.webContents.send(DRAG_REGIONS_CHANNEL, regions);
        return true;
      }
      if (method === "setVisibleOnAllWorkspaces") {
        const visible = args[0] === true;
        win.setVisibleOnAllWorkspaces(visible);
        return true;
      }
      if (method === "setIgnoreMouseEvents") {
        const ignore = args[0] === true;
        win.setIgnoreMouseEvents(ignore, { forward: true });
        return true;
      }
      if (method === "setOptions" && args[0] && typeof args[0] === "object") {
        const opts = args[0] as { alwaysOnTop?: unknown; title?: unknown };
        if (typeof opts.title === "string" && opts.title.trim()) {
          win.setTitle(opts.title.trim().slice(0, 80));
        }
        if (typeof opts.alwaysOnTop === "boolean") {
          if (
            opts.alwaysOnTop &&
            !this.options.permissions.isGranted(artifactUuid, "floatingWindow")
          ) {
            throw new Error(
              'Permission "floatingWindow" is denied for this artifact app.',
            );
          }
          win.setAlwaysOnTop(opts.alwaysOnTop);
        }
        return true;
      }
      if (method === "getOptions") {
        return {
          title: win.getTitle(),
          alwaysOnTop: win.isAlwaysOnTop(),
          bounds: win.getBounds(),
        };
      }
    }
    if (mod === "screen") {
      const electronScreen = loadElectron().screen;
      if (!electronScreen) throw new Error("Electron screen API is unavailable.");
      if (method === "getCursorScreenPoint")
        return electronScreen.getCursorScreenPoint();
      if (method === "getAllDisplays") {
        return electronScreen.getAllDisplays().map((d) => ({
          id: d.id,
          bounds: d.bounds,
          workArea: d.workArea,
          scaleFactor: d.scaleFactor,
        }));
      }
    }
    if (mod === "notification" && method === "show") {
      const ElectronNotification = loadElectron().Notification;
      const payload =
        args[0] && typeof args[0] === "object"
          ? (args[0] as { title?: unknown; body?: unknown })
          : {};
      const title =
        typeof payload.title === "string" && payload.title.trim()
          ? payload.title.trim().slice(0, 120)
          : win.getTitle();
      const body =
        typeof payload.body === "string" ? payload.body.slice(0, 500) : "";
      if (ElectronNotification?.isSupported()) {
        new ElectronNotification({ title, body }).show();
        return true;
      }
      return false;
    }
    throw new Error(`Desktop API ${mod}.${method} is not available in this window.`);
  }

  close(rawUuid: string): boolean {
    let artifactUuid: string;
    try {
      artifactUuid = normalizeArtifactAppUuid(rawUuid);
    } catch {
      return false;
    }
    const win = this.windows.get(artifactUuid);
    const disposer = this.windowDisposers.get(artifactUuid);
    disposer?.();
    if (win && !win.isDestroyed()) {
      win.close();
      return true;
    }
    return false;
  }

  dispose() {
    for (const uuid of [...this.windows.keys()]) {
      this.close(uuid);
    }
    this.pageStates.clear();
  }
}

/**
 * Exported integration entrypoint for `electron/main.ts` boot & second-instance
 * handling: parses `--artifact-app=<uuid>`, validates install & account state,
 * and launches/focuses the standalone Artifact App window.
 */
export async function launchArtifactAppFromArgs(
  argv: readonly string[],
  deps: LaunchArtifactAppDeps,
): Promise<LaunchArtifactAppResult> {
  const parsed = parseArtifactAppLaunchArg(argv);
  if (!parsed.found) return { launched: false, reason: "no_arg" };
  if (!parsed.valid) return { launched: false, reason: "invalid_uuid" };
  if (deps.isCurrent && !deps.isCurrent()) {
    return {
      launched: false,
      reason: "account_unavailable",
      artifactUuid: parsed.artifactUuid,
    };
  }
  const installed = deps.installer.get(parsed.artifactUuid);
  if (!installed || !deps.installer.verifyInstalledRecord(installed)) {
    return {
      launched: false,
      reason: "not_installed",
      artifactUuid: parsed.artifactUuid,
    };
  }
  const window = await deps.windowManager.open(installed);
  return {
    launched: true,
    artifactUuid: installed.artifactUuid,
    window,
  };
}

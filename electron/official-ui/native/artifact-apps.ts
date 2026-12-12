import { createRequire } from "node:module";
import path from "node:path";
import type { BrowserWindow } from "electron";
import {
  ArtifactAppInstaller,
  type InstalledArtifactApp,
  type UpdateArtifactAppInput,
} from "../../artifacts/artifact-app-installer";
import {
  ArtifactAppPermissionStore,
  normalizeArtifactAppUuid,
} from "../../artifacts/artifact-app-permissions";
import {
  ArtifactAppWindowManager,
  type ArtifactAppPageAbout,
  type ArtifactAppPageState,
  type ArtifactAppWindowManagerOptions,
} from "../../artifacts/artifact-app-window";
import { organizationUuid } from "../api/context";
import type { NativeHost } from "./host";
import { sessionAccountScope } from "./session-account-scope";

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

/** Exact 18.35363.2 EIPC result union for `ArtifactApps.{installFromPage,requestInstall}`. */
export type ArtifactAppInstallResult =
  | "installed"
  | "alreadyInstalled"
  | "cancelled"
  | "notShown"
  | "noGesture"
  | "unavailable"
  | "failed";

export interface ArtifactAppMenuOffer {
  artifactUuid: string;
  label: string;
}

export interface ArtifactAppsNativeOptions {
  /** Override base directory storing registry & permissions (defaults to `app.getPath("userData")`). */
  readonly userDataDir?: string;
  /** Override host executable path written into `.app` / `.lnk` launchers (defaults to `process.execPath`). */
  readonly hostExecutablePath?: string;
  /** Override compiled `artifact-app-preload.cjs` path. */
  readonly preloadPath?: string;
  /** Override origin resolver (defaults to `() => host.origin`). */
  readonly getOrigin?: () => string;
  /** Optional hook executed before loading a standalone Artifact App window. */
  readonly beforeLoad?: ArtifactAppWindowManagerOptions["beforeLoad"];
  /** Injectable installer instance (primarily for tests or shared main-process boot). */
  readonly installer?: ArtifactAppInstaller;
  /** Injectable permission store instance. */
  readonly permissions?: ArtifactAppPermissionStore;
  /** Injectable standalone window manager instance. */
  readonly windowManager?: ArtifactAppWindowManager;
  /** Explicit user confirmation callback before installing a standalone artifact app. */
  readonly confirmInstall?: (
    artifactUuid: string,
    title: string,
    window: BrowserWindow | undefined,
  ) => Promise<boolean>;
  /** Resolve display title for an artifact UUID from local conversations/state. */
  readonly resolveTitle?: (artifactUuid: string) => Promise<string | undefined>;
  /** Require an attached caller window / gesture before installing (default true). */
  readonly requireCallerWindow?: boolean;
  /** Callback when renderer updates the list of installable artifacts offered in the app menu. */
  readonly onMenuOffersChanged?: (offers: readonly ArtifactAppMenuOffer[]) => void;
  /** Feature toggle (default true). */
  readonly enabled?: () => boolean;
}

export interface ArtifactAppsNativeController {
  readonly installer: ArtifactAppInstaller;
  readonly permissions: ArtifactAppPermissionStore;
  readonly windowManager: ArtifactAppWindowManager;
  listInstalled(): InstalledArtifactApp[];
  launch(artifactUuid: string): Promise<BrowserWindow | undefined>;
  update(
    artifactUuid: string,
    patch: UpdateArtifactAppInput,
  ): InstalledArtifactApp | undefined;
  uninstall(artifactUuid: string): boolean;
  pickFromMenu(artifactUuid: string): boolean;
  getMenuOffers(): readonly ArtifactAppMenuOffer[];
  openReport(window: BrowserWindow, pick: number): void;
  getPageState(artifactUuid: string): ArtifactAppPageState | undefined;
  dispose(): void;
}

const VALID_DIALOG_STATES = new Set(["late", "open", "closed"]);
const MAX_MENU_OFFERS = 20;

function tryUuid(raw: unknown): string | undefined {
  try {
    return normalizeArtifactAppUuid(raw);
  } catch {
    return undefined;
  }
}

function validateAbout(raw: unknown): ArtifactAppPageAbout | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== "string" || obj.title.length > 300) return undefined;
  const result: ArtifactAppPageAbout = { title: obj.title };
  if (obj.author !== undefined) {
    if (!obj.author || typeof obj.author !== "object" || Array.isArray(obj.author))
      return undefined;
    const a = obj.author as Record<string, unknown>;
    if (a.kind !== "human" && a.kind !== "agent") return undefined;
    if (a.name !== undefined && (typeof a.name !== "string" || a.name.length > 300))
      return undefined;
    if (typeof a.self !== "boolean") return undefined;
    if (
      a.channel !== undefined &&
      (typeof a.channel !== "string" || a.channel.length > 300)
    )
      return undefined;
    result.author = {
      kind: a.kind,
      self: a.self,
      ...(a.name !== undefined ? { name: a.name } : {}),
      ...(a.channel !== undefined ? { channel: a.channel } : {}),
    };
  }
  if (obj.when !== undefined) {
    if (!obj.when || typeof obj.when !== "object" || Array.isArray(obj.when))
      return undefined;
    const w = obj.when as Record<string, unknown>;
    if (w.kind !== "updated" && w.kind !== "created") return undefined;
    if (typeof w.at !== "string" || w.at.length > 300) return undefined;
    result.when = { kind: w.kind, at: w.at };
  }
  if (obj.notice !== undefined) {
    if (
      obj.notice !== "disclaimer" &&
      obj.notice !== "unpublished" &&
      obj.notice !== "by_author" &&
      obj.notice !== "by_agent"
    )
      return undefined;
    result.notice = obj.notice;
  }
  return result;
}

/**
 * Registers the official 18.35363.2 `ArtifactApps` (`claude.artifactApps`) and
 * `ArtifactAppPage` (`claude.artifactAppWindow`) EIPC handlers on `NativeHost`.
 */
export function registerArtifactAppsNative(
  host: NativeHost,
  options: ArtifactAppsNativeOptions = {},
): ArtifactAppsNativeController {
  const userDataDir =
    options.userDataDir ?? loadElectron().app?.getPath("userData") ?? host.ctx.root;
  const permissions =
    options.permissions ??
    new ArtifactAppPermissionStore(path.join(userDataDir, "artifact-apps"));
  const installer =
    options.installer ??
    new ArtifactAppInstaller({
      userDataDir,
      hostExecutablePath: options.hostExecutablePath ?? process.execPath,
      permissions,
    });
  const windowManager =
    options.windowManager ??
    new ArtifactAppWindowManager({
      getOrigin: options.getOrigin ?? (() => host.origin),
      preloadPath:
        options.preloadPath ??
        path.join(host.ctx.root, "build", "artifact-app-preload.cjs"),
      permissions,
      beforeLoad: options.beforeLoad,
      getOrgUuid: () => {
        const owner = host.ctx.account()?.id;
        return owner ? organizationUuid(owner) : undefined;
      },
    });

  let menuOffers: ArtifactAppMenuOffer[] = [];
  const pageStates = new Map<string, ArtifactAppPageState>();
  const requireCaller = options.requireCallerWindow ?? true;
  const isEnabled = options.enabled ?? (() => true);

  const scope = sessionAccountScope(host.ctx, () => {
    menuOffers = [];
    pageStates.clear();
    windowManager.dispose();
    options.onMenuOffersChanged?.([]);
  });

  const confirmInstall =
    options.confirmInstall ??
    (async (_uuid, title, win) => {
      const electronDialog = loadElectron().dialog;
      if (!electronDialog || !win || win.isDestroyed()) return false;
      const result = await electronDialog.showMessageBox(win, {
        type: "question",
        buttons: ["Cancel", "Install"],
        defaultId: 1,
        cancelId: 0,
        title: "Install Artifact App",
        message: `Install "${title}" as a standalone app?`,
        detail:
          "The app opens in its own window with all desktop permissions disabled by default.",
      });
      return result.response === 1;
    });

  const resolveTitle = async (artifactUuid: string): Promise<string> => {
    const offered = menuOffers.find((item) => item.artifactUuid === artifactUuid);
    if (offered?.label) return offered.label;
    const fromPage = pageStates.get(artifactUuid)?.about?.title;
    if (fromPage && fromPage.trim()) return fromPage.trim();
    const resolved = await options.resolveTitle?.(artifactUuid);
    if (resolved && resolved.trim()) return resolved.trim();
    try {
      const conversations = await host.ctx.listConversations?.();
      const match = conversations?.find(
        (c) => c.blankArtifact?.id.toLowerCase() === artifactUuid,
      );
      if (match?.title?.trim()) return match.title.trim();
    } catch {
      // Fallback to generic title.
    }
    return `Artifact ${artifactUuid.slice(0, 8)}`;
  };

  const performInstall = async (
    rawUuid: unknown,
    source: "page" | "request",
  ): Promise<ArtifactAppInstallResult> =>
    scope.run(async () => {
      if (!isEnabled() || host.ctx.readOnly || !host.ctx.account()?.id) {
        return "unavailable";
      }
      const artifactUuid = tryUuid(rawUuid);
      if (!artifactUuid) return "failed";
      if (installer.isInstalled(artifactUuid)) return "alreadyInstalled";

      const callerWindow = host.caller ?? host.window;
      if (requireCaller && (!callerWindow || callerWindow.isDestroyed())) {
        return source === "request" ? "noGesture" : "notShown";
      }

      const title = await scope.guard(() => resolveTitle(artifactUuid));
      const approved = await scope.guard(() =>
        confirmInstall(artifactUuid, title, callerWindow),
      );
      if (!approved) return "cancelled";

      const owner = host.ctx.account()?.id;
      if (!owner) return "unavailable";

      try {
        const result = installer.install({
          artifactUuid,
          title,
          orgUuid: organizationUuid(owner),
        });
        if (result.status === "alreadyInstalled") return "alreadyInstalled";
        host.emit("ArtifactApps", "installedChanged");
        return "installed";
      } catch {
        return "failed";
      }
    });

  const updateState = (
    artifactUuid: string,
    mutate: (state: ArtifactAppPageState) => void,
  ) => {
    let state = pageStates.get(artifactUuid);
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
      pageStates.set(artifactUuid, state);
    }
    mutate(state);
    windowManager.updatePageState(artifactUuid, mutate);
    return state;
  };

  // --- ArtifactApps domain (`claude.artifactApps`) ---
  host.on("ArtifactApps.isInstalled", (rawUuid: unknown): boolean =>
    scope.run(() => {
      if (!isEnabled() || !host.ctx.account()?.id) return false;
      const artifactUuid = tryUuid(rawUuid);
      return artifactUuid ? installer.isInstalled(artifactUuid) : false;
    }),
  );

  host.on(
    "ArtifactApps.installFromPage",
    (rawUuid: unknown): Promise<ArtifactAppInstallResult> =>
      performInstall(rawUuid, "page"),
  );

  host.on(
    "ArtifactApps.requestInstall",
    (rawUuid: unknown): Promise<ArtifactAppInstallResult> =>
      performInstall(rawUuid, "request"),
  );

  host.on("ArtifactApps.offerInMenu", (rawOffers: unknown): void =>
    scope.run(() => {
      if (!isEnabled() || !Array.isArray(rawOffers)) {
        menuOffers = [];
        options.onMenuOffersChanged?.([]);
        return;
      }
      const next: ArtifactAppMenuOffer[] = [];
      const seen = new Set<string>();
      for (const item of rawOffers) {
        if (next.length >= MAX_MENU_OFFERS) break;
        if (!item || typeof item !== "object") continue;
        const uuid = tryUuid((item as { artifactUuid?: unknown }).artifactUuid);
        const rawLabel = (item as { label?: unknown }).label;
        if (
          !uuid ||
          seen.has(uuid) ||
          typeof rawLabel !== "string" ||
          rawLabel.trim().length < 1 ||
          rawLabel.length > 80
        ) {
          continue;
        }
        seen.add(uuid);
        next.push({ artifactUuid: uuid, label: rawLabel.trim() });
      }
      menuOffers = next;
      options.onMenuOffersChanged?.(menuOffers);
    }),
  );

  // --- ArtifactAppPage domain (`claude.artifactAppWindow`) ---
  host.on(
    "ArtifactAppPage.reportAbout",
    (rawUuid: unknown, rawAbout: unknown): void =>
      scope.run(() => {
        const artifactUuid = tryUuid(rawUuid);
        const about = validateAbout(rawAbout);
        if (!artifactUuid || !about) return;
        updateState(artifactUuid, (state) => {
          state.about = about;
        });
        const win = windowManager.getWindow(artifactUuid);
        if (win && !win.isDestroyed() && about.title.trim()) {
          win.setTitle(about.title.trim().slice(0, 80));
        }
      }),
  );

  host.on(
    "ArtifactAppPage.reportArtifactGone",
    (rawUuid: unknown, rawGone: unknown): void =>
      scope.run(() => {
        const artifactUuid = tryUuid(rawUuid);
        if (!artifactUuid || typeof rawGone !== "boolean") return;
        updateState(artifactUuid, (state) => {
          state.gone = rawGone;
        });
      }),
  );

  host.on(
    "ArtifactAppPage.reportDialogState",
    (rawPick: unknown, rawState: unknown): void =>
      scope.run(() => {
        if (
          typeof rawPick !== "number" ||
          !Number.isFinite(rawPick) ||
          rawPick < 1 ||
          typeof rawState !== "string" ||
          !VALID_DIALOG_STATES.has(rawState)
        ) {
          return;
        }
        const typedState = rawState as "late" | "open" | "closed";
        for (const state of pageStates.values()) {
          state.dialogState = { pick: rawPick, state: typedState };
        }
      }),
  );

  host.on(
    "ArtifactAppPage.reportOffered",
    (rawUuid: unknown, rawOffered: unknown): void =>
      scope.run(() => {
        const artifactUuid = tryUuid(rawUuid);
        if (!artifactUuid || typeof rawOffered !== "boolean") return;
        updateState(artifactUuid, (state) => {
          state.offered = rawOffered;
        });
      }),
  );

  host.on("ArtifactAppPage.reportShellDialog", (rawOpen: unknown): void =>
    scope.run(() => {
      if (typeof rawOpen !== "boolean") return;
      for (const state of pageStates.values()) {
        state.shellDialogOpen = rawOpen;
      }
    }),
  );

  host.on(
    "ArtifactAppPage.reportTitleRow",
    (rawUuid: unknown, rawMade: unknown): void =>
      scope.run(() => {
        const artifactUuid = tryUuid(rawUuid);
        if (!artifactUuid || typeof rawMade !== "boolean") return;
        updateState(artifactUuid, (state) => {
          state.titleRowMade = rawMade;
        });
      }),
  );

  host.on(
    "ArtifactAppPage.reportWork",
    (rawUuid: unknown, rawWorking: unknown, rawAsks: unknown): void =>
      scope.run(() => {
        const artifactUuid = tryUuid(rawUuid);
        if (
          !artifactUuid ||
          typeof rawWorking !== "boolean" ||
          typeof rawAsks !== "boolean"
        ) {
          return;
        }
        updateState(artifactUuid, (state) => {
          state.working = rawWorking;
          state.asks = rawWorking && rawAsks;
        });
      }),
  );

  return {
    installer,
    permissions,
    windowManager,
    listInstalled: () => installer.list(),
    launch: async (rawUuid: string) => {
      const artifactUuid = tryUuid(rawUuid);
      if (!artifactUuid) return undefined;
      const installed = installer.get(artifactUuid);
      if (!installed || !installer.verifyInstalledRecord(installed)) {
        return undefined;
      }
      return windowManager.open(installed);
    },
    update: (rawUuid: string, patch: UpdateArtifactAppInput) => {
      const updated = installer.update(rawUuid, patch);
      if (updated) host.emit("ArtifactApps", "installedChanged");
      return updated;
    },
    uninstall: (rawUuid: string) => {
      const artifactUuid = tryUuid(rawUuid);
      if (!artifactUuid) return false;
      windowManager.close(artifactUuid);
      const removed = installer.uninstall(artifactUuid);
      if (removed) {
        pageStates.delete(artifactUuid);
        host.emit("ArtifactApps", "installedChanged");
      }
      return removed;
    },
    pickFromMenu: (rawUuid: string) => {
      const artifactUuid = tryUuid(rawUuid);
      if (!artifactUuid) return false;
      if (!menuOffers.some((offer) => offer.artifactUuid === artifactUuid)) {
        return false;
      }
      host.emit("ArtifactApps", "pickedInMenu", artifactUuid);
      return true;
    },
    getMenuOffers: () => [...menuOffers],
    openReport: (window: BrowserWindow, pick: number) => {
      if (typeof pick !== "number" || pick < 1) return;
      host.emitTo(window, "ArtifactAppPage", "openReport", pick);
    },
    getPageState: (rawUuid: string) => {
      const artifactUuid = tryUuid(rawUuid);
      return artifactUuid ? pageStates.get(artifactUuid) : undefined;
    },
    dispose: () => {
      menuOffers = [];
      pageStates.clear();
      windowManager.dispose();
    },
  };
}

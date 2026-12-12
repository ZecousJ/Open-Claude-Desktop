import type { BrowserWindow } from "electron";
import { z } from "zod";
import type { SessionPopouts } from "../../app/session-popouts";
import type {
  LayoutDispatchResult,
  WindowLayoutCommands,
} from "../../app/window-layout";
import {
  layoutResultSchema,
  openLayoutSchema,
} from "../../app/window-layout-input";
import type { LayoutCommand, OpenLayout, PopoutBounds } from "../../../shared/window-layout";
import type { NativeHost } from "./host";

export interface RestorableWindowFrame {
  bounds: PopoutBounds;
  maximized?: boolean;
  fullScreen?: boolean;
  minimized?: boolean;
  alwaysOnTop?: boolean;
}

export interface OpenSplitCodeSessionRequest {
  callerSessionId: string;
  targetSessionId: string;
  initiator?: "user" | "agent";
  callerPermissionMode?: "manual" | "default" | "acceptEdits" | "plan" | "auto" | "bypass" | "bypassPermissions";
}

export type OpenSplitCodeSessionResult =
  | { ok: true; paneIndex?: number; outcome: "done" | "noop" }
  | {
      ok: false;
      reason:
        | "invalid_session"
        | "not_found"
        | "permission_denied"
        | "no_window"
        | "not_listening"
        | "timeout"
        | "refused"
        | "failed";
      message?: string;
    };

export interface WindowLayoutIntegration {
  mainWindow(): BrowserWindow | undefined;
  sessions(
    window: BrowserWindow,
  ): Pick<SessionPopouts, "report" | "take"> | undefined;
  commands(
    window: BrowserWindow,
  ): Pick<WindowLayoutCommands, "setListening" | "report"> &
    Partial<Pick<WindowLayoutCommands, "dispatch">> | undefined;
  /** Optional window frame restoration hook for `SessionPopouts.restoreWindowFrame`. */
  restoreWindowFrame?: (windowId: string, saved: RestorableWindowFrame) => void;
  /** Optional confirmation hook when an agent requests split-view in Manual/Accept-edits/Plan modes. */
  confirmSplitViewOpen?: (request: {
    callerSessionId: string;
    targetSessionId: string;
    targetTitle?: string;
    permissionMode: string;
  }) => Promise<boolean> | boolean;
}

const accountUuidSchema = z.string().min(1).max(36).optional();
const layoutReportSchema = openLayoutSchema.safeExtend({
  accountUuid: accountUuidSchema,
});
const listeningSchema = z.boolean();
const localSessionIdSchema = z.string().regex(/^local_[A-Za-z0-9_-]{1,200}$/);
const boundsSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
});
const savedFrameSchema = z.object({
  bounds: boundsSchema,
  maximized: z.boolean().optional(),
  fullScreen: z.boolean().optional(),
  minimized: z.boolean().optional(),
  alwaysOnTop: z.boolean().optional(),
});
const openWindowsReportSchema = z.object({
  accountUuid: accountUuidSchema,
  windows: z.array(z.record(z.string(), z.unknown())).max(150),
});
const openSplitRequestSchema = z.object({
  callerSessionId: localSessionIdSchema,
  targetSessionId: localSessionIdSchema,
  initiator: z.enum(["user", "agent"]).optional(),
  callerPermissionMode: z
    .enum([
      "manual",
      "default",
      "acceptEdits",
      "plan",
      "auto",
      "bypass",
      "bypassPermissions",
    ])
    .optional(),
});

const SPLIT_ASK_MODES = new Set(["manual", "default", "acceptEdits", "plan"]);

function hasOpenWindows(layout: OpenLayout) {
  return Boolean(
    layout.popouts.length || layout.panes.length || layout.projects?.length,
  );
}

/**
 * Opens an existing local Code session in split-view via `WindowLayout.layoutCommand`.
 * When agent-initiated in Manual, Accept-edits, or Plan modes, asks for explicit
 * confirmation first (Claude Code 2.1.337 / Desktop 18.35363.2 parity).
 */
export async function openCodeSessionInSplitView(
  host: NativeHost,
  integration: WindowLayoutIntegration,
  rawRequest: OpenSplitCodeSessionRequest,
): Promise<OpenSplitCodeSessionResult> {
  const parsed = openSplitRequestSchema.safeParse(rawRequest);
  if (!parsed.success) {
    return { ok: false, reason: "invalid_session", message: "Invalid Code session identifier." };
  }
  const { callerSessionId, targetSessionId, initiator = "user", callerPermissionMode } = parsed.data;
  const owner = host.ctx.account()?.id;
  if (!owner || host.ctx.isCurrent?.() === false) {
    return { ok: false, reason: "refused", message: "The account session is no longer active." };
  }
  const main = integration.mainWindow();
  if (!main || main.isDestroyed()) {
    return { ok: false, reason: "no_window", message: "No main window is open." };
  }

  let targetTitle: string | undefined;
  let targetIsSsh = false;
  if (host.ctx.localLoadConversation) {
    const target = await host.ctx.localLoadConversation(targetSessionId.slice("local_".length));
    if (
      !target ||
      target.mode !== "code" ||
      target.archived ||
      target.incognito ||
      (target.sessionAuthors?.ownerAccountUuid &&
        target.sessionAuthors.ownerAccountUuid !== owner)
    ) {
      return { ok: false, reason: "not_found", message: "Code session not found." };
    }
    targetTitle = target.title;
    targetIsSsh = target.environment?.kind === "ssh";
  }

  const effectiveMode = callerPermissionMode ?? "manual";
  if (initiator === "agent" && SPLIT_ASK_MODES.has(effectiveMode)) {
    if (!integration.confirmSplitViewOpen) {
      return {
        ok: false,
        reason: "permission_denied",
        message: "Opening another session in split view requires confirmation in this permission mode.",
      };
    }
    const approved = await integration.confirmSplitViewOpen({
      callerSessionId,
      targetSessionId,
      targetTitle,
      permissionMode: effectiveMode,
    });
    if (!approved) {
      return {
        ok: false,
        reason: "permission_denied",
        message: "Opening the Code session in split view was declined.",
      };
    }
  }

  const commands = integration.commands(main);
  if (!commands?.dispatch) {
    return { ok: false, reason: "not_listening", message: "Split-view layout dispatch is unavailable." };
  }
  const dispatched: LayoutDispatchResult = await commands.dispatch(
    main.webContents,
    {
      kind: "open_in_split",
      callerSessionId,
      targetSessionId,
      ...(targetIsSsh ? { targetIsSsh: true } : {}),
      ...(targetTitle ? { targetTitle } : {}),
    },
    typeof main.isVisible === "function" ? !main.isVisible() : false,
    (command: LayoutCommand) => {
      host.emitTo(main, "WindowLayout", "layoutCommand", command);
    },
  );
  if (dispatched.kind !== "result") {
    return { ok: false, reason: dispatched.kind };
  }
  const { outcome, paneIndex, reason } = dispatched.result;
  if (outcome === "done" || outcome === "noop") {
    return { ok: true, outcome, ...(paneIndex !== undefined ? { paneIndex } : {}) };
  }
  return { ok: false, reason: outcome, ...(reason ? { message: reason } : {}) };
}

export function registerWindowLayout(
  host: NativeHost,
  integration: WindowLayoutIntegration,
) {
  const mainCaller = () => {
    const caller = host.caller;
    return caller && caller === integration.mainWindow() ? caller : undefined;
  };
  const sessionsFor = (window: BrowserWindow, accountUuid?: string) => {
    const owner = host.ctx.account()?.id;
    if (owner && (accountUuid === undefined || accountUuid === owner))
      return integration.sessions(window);
  };

  host.on("SessionPopouts.reportOpenLayout", (raw: unknown) => {
    const caller = mainCaller();
    if (!caller) return;
    const { accountUuid, ...layout } = layoutReportSchema.parse(raw);
    // Renderer teardown can send an empty report without the account UUID.
    if (
      accountUuid === undefined &&
      !hasOpenWindows(layout) &&
      !layout.handledPanes?.length &&
      !layout.handledProjects?.length
    )
      return;
    sessionsFor(caller, accountUuid)?.report(layout);
  });
  host.on("SessionPopouts.reportOpenPopouts", (raw: unknown) => {
    const caller = mainCaller();
    if (!caller) return;
    const popouts = openLayoutSchema.shape.popouts.parse(raw);
    sessionsFor(caller)?.report({ popouts, panes: [] });
  });
  host.on("SessionPopouts.takeRestorableLayout", (raw: unknown) => {
    const caller = mainCaller();
    if (!caller) return null;
    const layout = sessionsFor(caller, accountUuidSchema.parse(raw))?.take();
    return layout && hasOpenWindows(layout) ? layout : null;
  });
  host.on("SessionPopouts.takeRestorablePopouts", () => {
    const caller = mainCaller();
    const layout = caller && sessionsFor(caller)?.take();
    return layout?.popouts.length ? layout.popouts : null;
  });
  const storedWindows = new Map<string, Record<string, unknown>[]>();

  host.on("SessionPopouts.reportOpenWindows", (raw: unknown) => {
    const caller = mainCaller();
    if (!caller) return;
    const { accountUuid, windows } = openWindowsReportSchema.parse(raw);
    const owner = host.ctx.account()?.id;
    if (!owner || (accountUuid !== undefined && accountUuid !== owner)) return;
    storedWindows.set(owner, windows);
  });
  host.on("SessionPopouts.takeRestorableWindows", (raw: unknown) => {
    const caller = mainCaller();
    if (!caller) return null;
    const accountUuid = accountUuidSchema.parse(raw);
    const owner = host.ctx.account()?.id;
    if (!owner || (accountUuid !== undefined && accountUuid !== owner)) return null;
    const windows = storedWindows.get(owner);
    storedWindows.delete(owner);
    return windows?.length ? windows : null;
  });
  host.on("SessionPopouts.restoreWindowFrame", (rawSaved: unknown, rawWindowId: unknown) => {
    const caller = mainCaller();
    if (!caller) return;
    const saved = savedFrameSchema.parse(rawSaved);
    const windowId = z.string().min(1).max(200).parse(rawWindowId);
    integration.restoreWindowFrame?.(windowId, saved);
  });
  host.on("WindowLayout.setLayoutCommandListening", (raw: unknown) => {
    const caller = mainCaller();
    if (caller)
      integration
        .commands(caller)
        ?.setListening(caller.webContents, listeningSchema.parse(raw));
  });
  host.on("WindowLayout.reportLayoutCommandResult", (raw: unknown) => {
    const caller = mainCaller();
    if (caller)
      integration
        .commands(caller)
        ?.report(caller.webContents, layoutResultSchema.parse(raw));
  });
  host.on("WindowLayout.openCodeSessionInSplitView", (raw: unknown) =>
    openCodeSessionInSplitView(host, integration, raw as OpenSplitCodeSessionRequest),
  );
}

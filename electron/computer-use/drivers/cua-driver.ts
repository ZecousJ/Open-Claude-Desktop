/**
 * Cua Driver 0.73.3 (MIT, docs/computer-use.md): native Rust GUI driver run
 * directly in embedded stdio MCP mode (`cua-driver mcp --direct --embedded`),
 * inheriting Claudex's own macOS TCC grants and avoiding per-action PowerShell
 * spawning on Windows.
 *
 * Adapts Cua Driver's window-oriented MCP surface (`list_windows`,
 * `get_window_state`, `element_token`, `delivery_mode`, `hotkey`, etc.) behind
 * Claudex's `ComputerDriver` contract so `ComputerUseBroker` keeps full
 * ownership of grants, tiers, deny lists, and full-control gating.
 */
import type { ComputerUseToolResult } from "../../../shared/computer-use";
import type {
  ComputerDriver,
  DriverApp,
  DriverHost,
  DriverMode,
} from "../driver-host";
import { normalizeResult, parseAppList } from "./open-computer-use";

export interface CuaWindowEntry {
  pid: number;
  window_id: number;
  app_name?: string;
  title?: string;
  layer?: number;
  is_on_screen?: boolean;
  on_current_space?: boolean | null;
  z_index?: number | null;
  bounds?: { x?: number; y?: number; width?: number; height?: number };
}

interface CachedWindow {
  pid: number;
  windowId: number;
}

interface CachedSnapshot extends CachedWindow {
  snapshotId: string;
}

const ELEMENT_TOKEN_RE = /^s[0-9a-f]{8}:[0-9]+$/i;
const NESTED_MAC_HELPER_RE =
  /\.app\/Contents\/(?:Resources|Library|Frameworks|Helpers|XPCServices|PlugIns)\//i;
const nestedMacHelpers = new WeakSet<DriverApp>();

export function isNestedMacHelperApp(app: DriverApp): boolean {
  return nestedMacHelpers.has(app);
}

const SECONDARY_ACTION_MAP: Record<string, string> = {
  axpress: "press",
  press: "press",
  axshowmenu: "show_menu",
  showmenu: "show_menu",
  show_menu: "show_menu",
  axpick: "pick",
  pick: "pick",
  axconfirm: "confirm",
  confirm: "confirm",
  axcancel: "cancel",
  cancel: "cancel",
  axopen: "open",
  open: "open",
  axshowalternateui: "show_alternate_ui",
  show_alternate_ui: "show_alternate_ui",
  axshowdefaultui: "show_default_ui",
  show_default_ui: "show_default_ui",
};

const KEY_NAME_MAP: Record<string, string> = {
  return: "return",
  enter: "return",
  kp_enter: "return",
  escape: "escape",
  esc: "escape",
  backspace: "backspace",
  delete: "delete",
  del: "delete",
  tab: "tab",
  space: "space",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  home: "home",
  end: "end",
  page_up: "pageup",
  pageup: "pageup",
  prior: "pageup",
  page_down: "pagedown",
  pagedown: "pagedown",
  next: "pagedown",
};

/** Maps a macOS AX / broker secondary action name to Cua Driver's `click.action`. */
export function mapSecondaryAction(action: string): string {
  const trimmed = action.trim();
  return SECONDARY_ACTION_MAP[trimmed.toLowerCase()] ?? trimmed;
}

/**
 * Translates Claudex's xdotool-style key specification (e.g. `"Return"`,
 * `"super+s"`, `"ctrl+shift+Page_Down"`) into Cua Driver's `press_key` /
 * `hotkey` modifier + key tokens.
 */
export function parseCuaKey(
  raw: string,
  platform: NodeJS.Platform = process.platform,
): { key: string; modifiers: string[] } {
  const parts = raw
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  const modifiers: string[] = [];
  let key = "";
  const superName = platform === "darwin" ? "cmd" : "win";
  for (const part of parts) {
    const low = part.toLowerCase();
    if (
      low === "super" ||
      low === "meta" ||
      low === "cmd" ||
      low === "command" ||
      low === "win" ||
      low === "windows"
    ) {
      if (!modifiers.includes(superName)) modifiers.push(superName);
    } else if (low === "ctrl" || low === "control") {
      if (!modifiers.includes("ctrl")) modifiers.push("ctrl");
    } else if (low === "alt" || low === "option" || low === "opt") {
      if (!modifiers.includes("alt")) modifiers.push("alt");
    } else if (low === "shift") {
      if (!modifiers.includes("shift")) modifiers.push("shift");
    } else if (low === "fn") {
      if (!modifiers.includes("fn")) modifiers.push("fn");
    } else {
      key = KEY_NAME_MAP[low] ?? (part.length === 1 ? part.toLowerCase() : low);
    }
  }
  if (!key && modifiers.length === 1) {
    return { key: modifiers[0], modifiers: [] };
  }
  return { key: key || raw.trim().toLowerCase(), modifiers };
}

/** Parses `cua-driver`'s `list_apps` response (structuredContent preferred). */
export function parseCuaAppList(
  raw: any,
  platform: NodeJS.Platform = process.platform,
): DriverApp[] {
  const structured = raw?.structuredContent?.apps;
  if (Array.isArray(structured)) {
    const apps: DriverApp[] = [];
    for (const item of structured) {
      if (!item || typeof item !== "object") continue;
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const bundleId =
        typeof item.bundle_id === "string" ? item.bundle_id.trim() : "";
      const launchPath =
        typeof item.launch_path === "string" ? item.launch_path.trim() : "";
      let id = bundleId;
      if (platform === "win32") {
        const exeBase = launchPath
          ? launchPath.split(/[\\/]/).pop() ?? ""
          : "";
        const cleanExe = /\.exe$/i.test(exeBase)
          ? exeBase.replace(/\.exe$/i, "")
          : "";
        id = (cleanExe || bundleId || exeBase || name).replace(/\.exe$/i, "");
      } else if (!id) {
        id = name;
      }
      if (!name && !id) continue;
      const pid =
        typeof item.pid === "number" && Number.isFinite(item.pid)
          ? item.pid
          : undefined;
      const entry: DriverApp = {
        name: name || id,
        id: id || name,
        ...(pid !== undefined ? { pid } : {}),
        running:
          typeof item.running === "boolean"
            ? item.running
            : pid !== undefined,
        frontmost: Boolean(item.active ?? item.frontmost),
      };
      if (
        platform === "darwin" &&
        launchPath &&
        NESTED_MAC_HELPER_RE.test(launchPath)
      ) {
        nestedMacHelpers.add(entry);
      }
      apps.push(entry);
    }
    if (platform === "darwin") {
      apps.sort(
        (a, b) =>
          Number(nestedMacHelpers.has(a)) - Number(nestedMacHelpers.has(b)),
      );
    }
    return apps;
  }
  const text = normalizeResult(raw)
    .content.map((item) => (item.type === "text" ? item.text : ""))
    .join("\n");
  return parseAppList(text);
}

/** Picks the best main application window from `list_windows` results. */
export function pickCuaWindow(
  windows: CuaWindowEntry[],
): CuaWindowEntry | undefined {
  const valid = windows.filter(
    (win) =>
      win &&
      typeof win.pid === "number" &&
      Number.isFinite(win.pid) &&
      typeof win.window_id === "number" &&
      Number.isFinite(win.window_id),
  );
  if (!valid.length) return undefined;
  const score = (win: CuaWindowEntry) => {
    const w = win.bounds?.width ?? 0;
    const h = win.bounds?.height ?? 0;
    const area = Math.max(0, w) * Math.max(0, h);
    const normalLayer = win.layer === undefined || win.layer === 0 ? 1 : 0;
    const onScreen = win.is_on_screen === true ? 1 : 0;
    const currentSpace = win.on_current_space !== false ? 1 : 0;
    const sizable = w >= 40 && h >= 40 ? 1 : 0;
    const z = typeof win.z_index === "number" ? win.z_index : -1;
    return [normalLayer, onScreen, currentSpace, sizable, z, area];
  };
  let best = valid[0];
  let bestScore = score(best);
  for (let i = 1; i < valid.length; i++) {
    const candidate = valid[i];
    const s = score(candidate);
    for (let k = 0; k < s.length; k++) {
      if (s[k] !== bestScore[k]) {
        if (s[k] > bestScore[k]) {
          best = candidate;
          bestScore = s;
        }
        break;
      }
    }
  }
  return best;
}

/**
 * Removes Cua Driver's raw `element_token for row [N] = ...` helper line from
 * `get_window_state` text so models pass numeric `element_index` values as
 * documented in Claudex's tool schema.
 */
export function sanitizeWindowStateText(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !/^element_token for row \[N\] = /i.test(line.trim()))
    .join("\n")
    .trim();
}

function isAccessibilityDenied(raw: any, normalized: ComputerUseToolResult): boolean {
  const code = String(raw?.structuredContent?.code ?? raw?.structuredContent?.error_code ?? "").toLowerCase();
  const detail = [
    ...normalized.content
      .filter((item): item is { type: "text"; text: string } => item.type === "text")
      .map((item) => item.text),
    typeof raw?.structuredContent?.error === "string" ? raw.structuredContent.error : "",
    typeof raw?.structuredContent?.degraded_reason === "string"
      ? raw.structuredContent.degraded_reason
      : "",
  ].join("\n");
  if (!normalized.isError && !/ax_not_trusted|accessibility/i.test(code)) {
    return false;
  }
  return (
    code === "ax_not_trusted" ||
    /accessibility permission|not trusted for accessibility|enable accessibility|privacy.*accessibility/i.test(
      detail,
    )
  );
}

function extractSnapshotId(raw: any, normalized: ComputerUseToolResult): string | undefined {
  const direct = raw?.structuredContent?.snapshot_id;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  for (const item of normalized.content) {
    if (item.type !== "text") continue;
    const match = /\bsnapshot_id=(s[0-9a-f]{8})\b/i.exec(item.text);
    if (match) return match[1];
  }
  return undefined;
}

export class CuaDriver implements ComputerDriver {
  private windows = new Map<string, CachedWindow>();
  private snapshots = new Map<string, CachedSnapshot>();
  private appPidGroups = new Map<string, number[]>();
  private pidToAppId = new Map<number, string>();
  private lastMode?: DriverMode;

  constructor(
    private host: Pick<DriverHost, "request" | "stop">,
    private onAccessibilityDenied?: () => void,
    private platform: NodeJS.Platform = process.platform,
  ) {}

  private recordApps(apps: readonly DriverApp[]) {
    this.appPidGroups.clear();
    this.pidToAppId.clear();
    const addPid = (groupKey: string, pid: number, frontmost: boolean) => {
      if (!groupKey) return;
      let list = this.appPidGroups.get(groupKey);
      if (!list) {
        list = [];
        this.appPidGroups.set(groupKey, list);
      }
      if (list.includes(pid)) return;
      if (frontmost) list.unshift(pid);
      else list.push(pid);
    };
    for (const app of apps) {
      if (app.pid === undefined) continue;
      const idKey = app.id.trim().toLowerCase().replace(/\.exe$/, "");
      const nameKey = app.name.trim().toLowerCase().replace(/\.exe$/, "");
      if (idKey) this.pidToAppId.set(app.pid, idKey);
      addPid(idKey, app.pid, app.frontmost);
      addPid(nameKey, app.pid, app.frontmost);
    }
  }

  private snapshotKey(appTarget: string): string {
    const trimmed = appTarget.trim();
    if (/^\d+$/.test(trimmed)) {
      const mapped = this.pidToAppId.get(Number(trimmed));
      if (mapped) return mapped;
    }
    return trimmed.toLowerCase();
  }

  private syncMode(mode: DriverMode) {
    if (this.lastMode && this.lastMode !== mode) {
      // DriverHost restarts the process when DriverMode changes, invalidating
      // any in-memory snapshot_ids from the prior process.
      this.snapshots.clear();
    }
    this.lastMode = mode;
  }

  private async invoke(
    name: string,
    args: Record<string, unknown>,
    mode: DriverMode,
  ): Promise<{ raw: any; normalized: ComputerUseToolResult }> {
    this.syncMode(mode);
    const raw = await this.host.request(
      "tools/call",
      { name, arguments: args },
      mode,
    );
    const normalized = normalizeResult(raw);
    if (isAccessibilityDenied(raw, normalized)) {
      if (this.platform === "darwin") {
        this.onAccessibilityDenied?.();
        await this.stop();
        return {
          raw,
          normalized: {
            isError: true,
            content: [
              {
                type: "text",
                text: "macOS denied Accessibility for Claudex's computer use driver. In Claudex, go to Settings → System → Computer use and grant Accessibility before retrying.",
              },
            ],
          },
        };
      }
      if (this.platform === "win32") {
        return {
          raw,
          normalized: {
            isError: true,
            content: [
              {
                type: "text",
                text: "Windows UI Automation could not inspect or control this window. The target window may be running as Administrator or blocking UI Automation access.",
              },
            ],
          },
        };
      }
    }
    return { raw, normalized };
  }

  async listApps(mode: DriverMode): Promise<DriverApp[]> {
    const { raw, normalized } = await this.invoke("list_apps", {}, mode);
    if (normalized.isError)
      throw new Error(
        normalized.content.find((item) => item.type === "text")?.text ??
          "The computer use driver couldn't list apps.",
      );
    const apps = parseCuaAppList(raw, this.platform);
    this.recordApps(apps);
    return apps;
  }

  private async resolveWindow(
    appTarget: string,
    mode: DriverMode,
    refresh = false,
  ): Promise<CachedWindow | undefined> {
    const rawKey = appTarget.toLowerCase();
    if (!refresh) {
      const cached =
        this.windows.get(this.snapshotKey(appTarget)) ??
        this.windows.get(rawKey);
      if (cached) return cached;
    }
    const query: Record<string, unknown> = /^\d+$/.test(appTarget)
      ? { pid: Number(appTarget) }
      : { app: appTarget };
    let { raw } = await this.invoke("list_windows", query, mode);
    let windows: CuaWindowEntry[] = Array.isArray(raw?.structuredContent?.windows)
      ? [...raw.structuredContent.windows]
      : [];
    if (!windows.length && "pid" in query) {
      const targetPid = query.pid as number;
      let groupId = this.pidToAppId.get(targetPid);
      if (!groupId) {
        const listed = await this.invoke("list_apps", {}, mode);
        if (!listed.normalized.isError) {
          this.recordApps(parseCuaAppList(listed.raw, this.platform));
          groupId = this.pidToAppId.get(targetPid);
        }
      }
      if (groupId) {
        const siblingPids = this.appPidGroups.get(groupId) ?? [];
        for (const siblingPid of siblingPids) {
          if (siblingPid === targetPid) continue;
          const siblingRes = await this.invoke(
            "list_windows",
            { pid: siblingPid },
            mode,
          );
          if (Array.isArray(siblingRes.raw?.structuredContent?.windows)) {
            windows.push(...siblingRes.raw.structuredContent.windows);
          }
        }
        if (!windows.length) {
          const byAppRes = await this.invoke(
            "list_windows",
            { app: groupId },
            mode,
          );
          if (Array.isArray(byAppRes.raw?.structuredContent?.windows)) {
            windows.push(...byAppRes.raw.structuredContent.windows);
          }
        }
      }
    } else if (!windows.length) {
      const knownPids =
        this.appPidGroups.get(rawKey) ??
        this.appPidGroups.get(rawKey.replace(/\.exe$/, "")) ??
        [];
      for (const knownPid of knownPids) {
        const pidRes = await this.invoke(
          "list_windows",
          { pid: knownPid },
          mode,
        );
        if (Array.isArray(pidRes.raw?.structuredContent?.windows)) {
          windows.push(...pidRes.raw.structuredContent.windows);
        }
      }
    }
    const key = this.snapshotKey(appTarget);
    const picked = pickCuaWindow(windows);
    if (!picked) {
      this.windows.delete(key);
      this.windows.delete(rawKey);
      return undefined;
    }
    const resolved: CachedWindow = {
      pid: picked.pid,
      windowId: picked.window_id,
    };
    this.windows.set(key, resolved);
    return resolved;
  }

  private resolveElementToken(
    appTarget: string,
    rawIndex: unknown,
  ): string | undefined {
    const text = String(rawIndex ?? "").trim();
    if (!text) return undefined;
    if (ELEMENT_TOKEN_RE.test(text)) return text;
    const snap =
      this.snapshots.get(this.snapshotKey(appTarget)) ??
      this.snapshots.get(appTarget.toLowerCase());
    if (!snap) return undefined;
    return `${snap.snapshotId}:${text}`;
  }

  async call(
    tool: string,
    args: Record<string, unknown>,
    mode: DriverMode,
  ): Promise<ComputerUseToolResult> {
    const appTarget = typeof args.app === "string" ? args.app.trim() : "";
    const deliveryMode = mode === "fullControl" ? "foreground" : "background";

    if (tool === "list_apps") {
      const { normalized } = await this.invoke("list_apps", {}, mode);
      return normalized;
    }

    if (tool === "get_app_state") {
      const win = await this.resolveWindow(appTarget, mode, true);
      if (!win) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No open window found for ${appTarget}. Open or focus a window first.`,
            },
          ],
        };
      }
      const screenshotOnly =
        args.max_tree_nodes === 1 && args.max_tree_depth === 1;
      const callArgs: Record<string, unknown> = {
        pid: win.pid,
        window_id: win.windowId,
        include_screenshot: true,
        include_accessibility_tree: !screenshotOnly,
      };
      if (!screenshotOnly) {
        callArgs.tree_format = "markdown";
        if (typeof args.max_tree_nodes === "number")
          callArgs.max_elements = args.max_tree_nodes;
        if (typeof args.max_tree_depth === "number")
          callArgs.max_depth = args.max_tree_depth;
      }
      const { raw, normalized } = await this.invoke(
        "get_window_state",
        callArgs,
        mode,
      );
      if (!normalized.isError && !screenshotOnly) {
        const snapshotId = extractSnapshotId(raw, normalized);
        if (snapshotId) {
          this.snapshots.set(this.snapshotKey(appTarget), { ...win, snapshotId });
        }
      }
      return {
        ...normalized,
        content: normalized.content.map((item) =>
          item.type === "text"
            ? { type: "text", text: sanitizeWindowStateText(item.text) }
            : item,
        ),
      };
    }

    if (tool === "click") {
      const button = String(args.mouse_button ?? "left");
      const count = Number(args.click_count ?? 1);
      const hasElement = args.element_index !== undefined;
      let targetArgs: Record<string, unknown>;
      if (hasElement) {
        const token = this.resolveElementToken(appTarget, args.element_index);
        if (!token) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `No accessibility snapshot for ${appTarget} yet. Call get_app_state first.`,
              },
            ],
          };
        }
        targetArgs = { element_token: token, delivery_mode: deliveryMode };
      } else {
        const win = await this.resolveWindow(appTarget, mode);
        if (!win) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `No open window found for ${appTarget}. Call get_app_state first.`,
              },
            ],
          };
        }
        targetArgs = {
          pid: win.pid,
          window_id: win.windowId,
          x: args.x,
          y: args.y,
          delivery_mode: deliveryMode,
        };
      }

      if (button === "right" && count === 1) {
        return (await this.invoke("right_click", targetArgs, mode)).normalized;
      }
      if (button === "left" && count === 2) {
        return (await this.invoke("double_click", targetArgs, mode)).normalized;
      }
      const clickArgs: Record<string, unknown> = {
        ...targetArgs,
        button,
        ...(!hasElement && count > 1 ? { count } : {}),
      };
      return (await this.invoke("click", clickArgs, mode)).normalized;
    }

    if (tool === "perform_secondary_action") {
      const token = this.resolveElementToken(appTarget, args.element_index);
      if (!token) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No accessibility snapshot for ${appTarget} yet. Call get_app_state first.`,
            },
          ],
        };
      }
      return (
        await this.invoke(
          "click",
          {
            element_token: token,
            action: mapSecondaryAction(String(args.action ?? "press")),
            delivery_mode: deliveryMode,
          },
          mode,
        )
      ).normalized;
    }

    if (tool === "type_text") {
      const win = await this.resolveWindow(appTarget, mode);
      if (!win) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No open window found for ${appTarget}. Call get_app_state first.`,
            },
          ],
        };
      }
      return (
        await this.invoke(
          "type_text",
          {
            pid: win.pid,
            window_id: win.windowId,
            text: args.text,
            literal: true,
            delivery_mode: deliveryMode,
          },
          mode,
        )
      ).normalized;
    }

    if (tool === "press_key") {
      const win = await this.resolveWindow(appTarget, mode);
      if (!win) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No open window found for ${appTarget}. Call get_app_state first.`,
            },
          ],
        };
      }
      const parsed = parseCuaKey(String(args.key ?? ""), this.platform);
      if (parsed.modifiers.length > 0) {
        return (
          await this.invoke(
            "hotkey",
            {
              pid: win.pid,
              window_id: win.windowId,
              keys: [...parsed.modifiers, parsed.key],
              delivery_mode: deliveryMode,
            },
            mode,
          )
        ).normalized;
      }
      return (
        await this.invoke(
          "press_key",
          {
            pid: win.pid,
            window_id: win.windowId,
            key: parsed.key,
            delivery_mode: deliveryMode,
          },
          mode,
        )
      ).normalized;
    }

    if (tool === "set_value") {
      const token = this.resolveElementToken(appTarget, args.element_index);
      if (!token) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No accessibility snapshot for ${appTarget} yet. Call get_app_state first.`,
            },
          ],
        };
      }
      return (
        await this.invoke(
          "set_value",
          {
            element_token: token,
            value: args.value,
          },
          mode,
        )
      ).normalized;
    }

    if (tool === "scroll") {
      const token = this.resolveElementToken(appTarget, args.element_index);
      if (!token) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No accessibility snapshot for ${appTarget} yet. Call get_app_state first.`,
            },
          ],
        };
      }
      const pages =
        typeof args.pages === "number" && Number.isFinite(args.pages)
          ? args.pages
          : 1;
      const by = pages < 1 ? "line" : "page";
      const amount =
        by === "line"
          ? Math.max(1, Math.min(50, Math.round(pages * 10)))
          : Math.max(1, Math.min(50, Math.round(pages)));
      return (
        await this.invoke(
          "scroll",
          {
            element_token: token,
            direction: args.direction,
            by,
            amount,
            delivery_mode: deliveryMode,
          },
          mode,
        )
      ).normalized;
    }

    if (tool === "drag") {
      const win = await this.resolveWindow(appTarget, mode);
      if (!win) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No open window found for ${appTarget}. Call get_app_state first.`,
            },
          ],
        };
      }
      return (
        await this.invoke(
          "drag",
          {
            pid: win.pid,
            window_id: win.windowId,
            from_x: args.from_x,
            from_y: args.from_y,
            to_x: args.to_x,
            to_y: args.to_y,
            delivery_mode: deliveryMode,
          },
          mode,
        )
      ).normalized;
    }

    throw new Error(`The driver has no ${tool} tool.`);
  }

  async stop() {
    this.windows.clear();
    this.snapshots.clear();
    this.appPidGroups.clear();
    this.pidToAppId.clear();
    this.lastMode = undefined;
    await this.host.stop();
  }
}

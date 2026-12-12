/**
 * Sandboxed preload for Standalone Artifact App windows.
 *
 * Electron 45 compliance: strictly zero Node.js polyfill/shim imports
 * (`events`, `timers`, `url`, `Buffer`, `setImmediate`, `clearImmediate`, `fs`, `path`).
 * Uses only `electron` (`contextBridge`, `ipcRenderer`) and standard Web APIs.
 */
import { contextBridge, ipcRenderer } from "electron";

const ARG_BAR = "--artifact-app-bar";
const ARG_TITLE_ROW = "--artifact-app-title-row";
const ARG_ASKS_BEFORE_LEAVE = "--artifact-app-asks-before-leave";

const DRAG_REGIONS_CHANNEL = "artifact-app:drag-regions";
const NODE_APIS_CALL_CHANNEL = "artifact-app:node-apis-call";
const NODE_APIS_EVENT_CHANNEL = "artifact-app:node-apis-event";
const HOST_TOOLS_HELLO_CHANNEL = "claude-page:host-tools-hello";
const HOST_TOOLS_PORT_CHANNEL = "claude-page:host-tools-port";

const EIPC_PREFIX =
  "$eipc_message$_c7ffe15e-17f6-65bd-8514-a9166dbe74e3_$_claude.artifactAppWindow_$_";

const HOSTCAPS_WITH_COMMENTS =
  "desktop host-tools comment-mode comments-list report header device-camera device-microphone device-geolocation";
const HOSTCAPS_BAR =
  "desktop host-tools report header device-camera device-microphone device-geolocation";

const MANIFEST_SELECTOR =
  'script#claude-artifacts-manifest[type="application/json"]';
const REPORT_DIALOG_SELECTOR = "[data-frame-report]";
const SHELL_DIALOG_SELECTOR =
  '.consent, [data-frame-decision-surface], [data-cds="ConfirmationDialog"], [data-rename-input], [data-share-pop], #frame-content.ready[inert], :is([role="alertdialog"], [aria-modal="true"], [data-cds="Dialog"]):not([aria-modal="false"], [data-closed], [hidden])';

const ABOUT_MAX_STRING = 300;
const DRAG_POLL_MS = 2000;
const DRAG_DEBOUNCE_MS = 50;
const REPORT_LATE_MS = 3000;
const TITLE_ROW_HEIGHT = 52;
const BACKLOG_CAP = 2000;

type DialogState = "late" | "open" | "closed";

interface DragRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  drag: boolean;
}

interface NodeApiCallResult {
  ok: boolean;
  value?: unknown;
  error?: { message: string; code?: string };
}

interface NodeApiEventPayload {
  id: string;
  event: string;
  payload: unknown;
}

interface AboutPayload {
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clipString(value: unknown): string | undefined {
  return typeof value === "string" ? value.slice(0, ABOUT_MAX_STRING) : undefined;
}

const artifactAppPage = {
  reportArtifactGone(artifactUuid: string, gone: boolean) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportArtifactGone`,
      artifactUuid,
      gone,
    );
  },
  reportOffered(artifactUuid: string, offered: boolean) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportOffered`,
      artifactUuid,
      offered,
    );
  },
  reportDialogState(pick: number, state: DialogState) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportDialogState`,
      pick,
      state,
    );
  },
  reportShellDialog(open: boolean) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportShellDialog`,
      open,
    );
  },
  reportAbout(artifactUuid: string, about: AboutPayload) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportAbout`,
      artifactUuid,
      about,
    );
  },
  reportWork(artifactUuid: string, working: boolean, asks: boolean) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportWork`,
      artifactUuid,
      working,
      asks,
    );
  },
  reportTitleRow(artifactUuid: string, made: boolean) {
    return ipcRenderer.invoke(
      `${EIPC_PREFIX}ArtifactAppPage_$_reportTitleRow`,
      artifactUuid,
      made,
    );
  },
  onOpenReport(callback: (pick: number) => void) {
    const channel = `${EIPC_PREFIX}ArtifactAppPage_$_openReport`;
    const listener = (_event: Electron.IpcRendererEvent, pick: number) => {
      callback(pick);
    };
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  },
};

function sanitizeAbout(raw: Record<string, unknown>): AboutPayload {
  const aboutObj = isPlainRecord(raw.about) ? raw.about : undefined;
  const authorObj =
    aboutObj && isPlainRecord(aboutObj.author) ? aboutObj.author : undefined;
  const whenObj =
    aboutObj && isPlainRecord(aboutObj.when) ? aboutObj.when : undefined;
  const noticeObj = isPlainRecord(raw.notice) ? raw.notice : undefined;

  const authorKind =
    authorObj?.kind === "human" || authorObj?.kind === "agent"
      ? authorObj.kind
      : undefined;
  const whenKind =
    whenObj?.kind === "updated" || whenObj?.kind === "created"
      ? whenObj.kind
      : undefined;
  const whenAt = clipString(whenObj?.at);
  const noticeKind =
    noticeObj?.kind === "disclaimer" ||
    noticeObj?.kind === "unpublished" ||
    noticeObj?.kind === "by_author" ||
    noticeObj?.kind === "by_agent"
      ? noticeObj.kind
      : undefined;

  return {
    title: clipString(raw.title) ?? "",
    ...(authorKind
      ? {
          author: {
            kind: authorKind,
            name: clipString(authorObj?.name),
            self: authorObj?.self === true,
            channel: clipString(authorObj?.channel),
          },
        }
      : {}),
    ...(whenKind && whenAt !== undefined
      ? { when: { kind: whenKind, at: whenAt } }
      : {}),
    ...(noticeKind ? { notice: noticeKind } : {}),
  };
}

function setupFrameChromeStateBridge() {
  if (window.self !== window.top) return;
  let lastAboutSerialized = "";
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data;
    if (
      !isPlainRecord(data) ||
      data.__frame_chrome_state !== true ||
      typeof data.uuid !== "string"
    ) {
      return;
    }
    const uuid = data.uuid;
    if (data.state === "header" && data.v === 2) {
      const about = sanitizeAbout(data);
      const serialized = JSON.stringify([uuid, about]);
      if (serialized !== lastAboutSerialized) {
        lastAboutSerialized = serialized;
        void artifactAppPage.reportAbout(uuid, about).catch(() => undefined);
      }
    } else if (data.state === "access") {
      void artifactAppPage
        .reportOffered(uuid, data.canReport === true)
        .catch(() => undefined);
    } else if (data.state === "work") {
      const working = data.working === true;
      void artifactAppPage
        .reportWork(uuid, working, working && data.asks === true)
        .catch(() => undefined);
    } else if (
      data.state === "revealed" ||
      (data.state === "failed" && data.pane === "n")
    ) {
      void artifactAppPage
        .reportArtifactGone(uuid, data.state === "failed")
        .catch(() => undefined);
    }
  });
}

function setupOpenReportBridge() {
  if (window.self !== window.top) return;
  let disposeCurrentWatch: (() => void) | undefined;
  artifactAppPage.onOpenReport((pick) => {
    window.postMessage(
      { __frame_chrome: true, cmd: "open", dialog: "report" },
      window.location.origin,
    );
    disposeCurrentWatch?.();
    let isOpen = false;
    const report = (state: DialogState) => {
      void artifactAppPage.reportDialogState(pick, state).catch(() => undefined);
    };
    const lateTimer = window.setTimeout(() => report("late"), REPORT_LATE_MS);
    const check = () => {
      const present =
        document.querySelector(`${REPORT_DIALOG_SELECTOR}:not([data-closed])`) !==
        null;
      if (present !== isOpen) {
        if (isOpen) {
          stop();
          report("closed");
        } else {
          isOpen = true;
          window.clearTimeout(lateTimer);
          report("open");
        }
      }
    };
    const observer = new MutationObserver(check);
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(lateTimer);
    };
    disposeCurrentWatch = stop;
    observer.observe(document.documentElement, {
      attributeFilter: ["data-closed"],
      childList: true,
      subtree: true,
    });
    check();
  });
}

function setupShellDialogObserver() {
  if (window.self !== window.top) return;
  let open = false;
  const observer = new MutationObserver(() => {
    const next = document.querySelector(SHELL_DIALOG_SELECTOR) !== null;
    if (next !== open) {
      open = next;
      void artifactAppPage.reportShellDialog(open).catch(() => undefined);
    }
  });
  observer.observe(document, {
    attributes: true,
    childList: true,
    subtree: true,
  });
}

function setupTitleRowObserver() {
  if (window.self !== window.top || !process.argv.includes(ARG_TITLE_ROW)) {
    return;
  }
  let lastKey = "";
  const isTitleRowVisible = () =>
    [...document.querySelectorAll<HTMLElement>("#hdr, #hdr-degraded")].some(
      (el) =>
        el.offsetHeight === TITLE_ROW_HEIGHT &&
        Number.parseFloat(getComputedStyle(el).paddingLeft) >=
          Math.floor(window.innerWidth / 2) - 1,
    );
  const report = () => {
    const uuid = document.documentElement.dataset.frameUuid;
    if (!uuid) return;
    const made = isTitleRowVisible();
    const key = `${made} ${window.devicePixelRatio}`;
    if (key !== lastKey) {
      lastKey = key;
      void artifactAppPage.reportTitleRow(uuid, made).catch(() => {
        if (lastKey === key) lastKey = "";
      });
    }
  };
  window.addEventListener("resize", report);
  const bootObserver = new MutationObserver(() => {
    if (document.body && document.getElementById("hdr")) {
      bootObserver.disconnect();
      report();
      const attrObserver = new MutationObserver(report);
      const filter = ["class", "data-header-hidden"];
      attrObserver.observe(document.documentElement, {
        attributeFilter: filter,
      });
      attrObserver.observe(document.body, { attributeFilter: filter });
    }
  });
  bootObserver.observe(document, { childList: true, subtree: true });
}

function setupDragRegionOverlay() {
  if (window.self !== window.top) return;
  const overlay = document.createElement("div");
  let regions: DragRegion[] = [];
  const render = () => {
    const iframe =
      document.querySelector("iframe#frame-content") ??
      document.querySelector("#frame-slot > iframe");
    if (!iframe || regions.length === 0) {
      overlay.replaceChildren();
      overlay.remove();
      return;
    }
    const rect = iframe.getBoundingClientRect();
    overlay.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;overflow:hidden;pointer-events:none;z-index:2147483647`;
    const children: HTMLElement[] = [];
    for (const region of regions) {
      const w = Math.min(region.width, rect.width - region.x);
      const h = Math.min(region.height, rect.height - region.y);
      if (w <= 0 || h <= 0) continue;
      const box = document.createElement("div");
      box.style.cssText = `position:absolute;left:${region.x}px;top:${region.y}px;width:${w}px;height:${h}px;app-region:${region.drag ? "drag" : "no-drag"}`;
      children.push(box);
    }
    overlay.replaceChildren(...children);
    if (!overlay.isConnected) document.documentElement.append(overlay);
  };
  ipcRenderer.on(
    DRAG_REGIONS_CHANNEL,
    (_event, next: DragRegion[]) => {
      regions = Array.isArray(next) ? next : [];
      render();
    },
  );
  window.addEventListener("resize", render);
}

function setupTopFrameHostBridge() {
  if (window.self !== window.top) return;
  const hasBar = process.argv.includes(ARG_BAR);
  const asksBeforeLeave = process.argv.includes(ARG_ASKS_BEFORE_LEAVE);
  const baseCaps = hasBar ? HOSTCAPS_BAR : HOSTCAPS_WITH_COMMENTS;
  const hostcaps = process.argv.includes(ARG_TITLE_ROW)
    ? `${baseCaps} title-row`
    : baseCaps;

  contextBridge.exposeInMainWorld("claudeDesktopArtifactPane", {
    embedded: true,
    platform: "desktop",
    chrome: hasBar ? "bar" : "none",
    hostcaps,
    ...(asksBeforeLeave ? { asksBeforeLeave: true } : {}),
    opensSignIn: true,
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data;
    if (
      isPlainRecord(data) &&
      data.__frame_host === true &&
      data.kind === "hello" &&
      data.v === 1
    ) {
      ipcRenderer.send(HOST_TOOLS_HELLO_CHANNEL);
    }
  });

  ipcRenderer.on(HOST_TOOLS_PORT_CHANNEL, (event) => {
    const port = event.ports[0];
    if (port) {
      window.postMessage(
        { __frame_host: true, kind: "port", v: 1 },
        window.location.origin,
        [port],
      );
    }
  });

  if (!hasBar) {
    window.addEventListener(
      "keydown",
      (event) => {
        if (
          event.key.toLowerCase() === "c" &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey
        ) {
          event.stopImmediatePropagation();
        }
      },
      true,
    );
  }
}

function readManifestText(): Promise<string | null> {
  const grab = () =>
    document.querySelector(MANIFEST_SELECTOR)?.textContent ?? null;
  if (document.readyState === "loading") {
    return new Promise((resolve) => {
      document.addEventListener("DOMContentLoaded", () => resolve(grab()), {
        once: true,
      });
    });
  }
  return Promise.resolve(grab());
}

function collectDragRegions(): DragRegion[] {
  const selectors = new Set<string>(['[style*="app-region"]']);
  const walkRules = (rules: CSSRuleList, parentSelector?: string) => {
    for (const rule of Array.from(rules)) {
      let currentSelector = parentSelector;
      if (rule instanceof CSSStyleRule) {
        currentSelector = parentSelector
          ? rule.selectorText.replaceAll("&", () => `:is(${parentSelector})`)
          : rule.selectorText;
        if (rule.style.getPropertyValue("app-region")) {
          selectors.add(currentSelector);
        }
      }
      if ("styleSheet" in rule && rule.styleSheet instanceof CSSStyleSheet) {
        try {
          walkRules(rule.styleSheet.cssRules);
        } catch {
          // Cross-origin stylesheet; ignore.
        }
      } else if ("cssRules" in rule && rule.cssRules) {
        try {
          walkRules(rule.cssRules as CSSRuleList, currentSelector);
        } catch {
          // Ignore inaccessible rule list.
        }
      }
    }
  };
  for (const sheet of [
    ...Array.from(document.styleSheets),
    ...Array.from(document.adoptedStyleSheets ?? []),
  ]) {
    try {
      walkRules(sheet.cssRules);
    } catch {
      // Cross-origin stylesheet; ignore.
    }
  }
  const elements = new Set<Element>();
  for (const selector of selectors) {
    try {
      document.querySelectorAll(selector).forEach((el) => elements.add(el));
    } catch {
      // Invalid selector; skip.
    }
  }
  const regions: DragRegion[] = [];
  for (const el of elements) {
    const style = getComputedStyle(el);
    const value = style.getPropertyValue("app-region");
    if (
      (value !== "drag" && value !== "no-drag") ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      continue;
    }
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.round(rect.left));
    const y = Math.max(0, Math.round(rect.top));
    const width = Math.min(window.innerWidth, Math.round(rect.right)) - x;
    const height = Math.min(window.innerHeight, Math.round(rect.bottom)) - y;
    if (width > 0 && height > 0) {
      regions.push({ x, y, width, height, drag: value === "drag" });
    }
  }
  return regions.slice(0, 64);
}

function setupDirectSubframeDesktopBridge() {
  if (window.self === window.top || window.parent !== window.top) return;

  const invokeNodeApi = async (
    moduleName: string,
    methodName: string,
    ...args: unknown[]
  ): Promise<unknown> => {
    const res = (await ipcRenderer.invoke(NODE_APIS_CALL_CHANNEL, {
      module: moduleName,
      method: methodName,
      args,
    })) as NodeApiCallResult;
    if (!res?.ok) {
      const msg = res?.error?.code
        ? `${res.error.code}: ${res.error.message}`
        : res?.error?.message ?? "Desktop API call denied.";
      throw new Error(msg);
    }
    return res.value;
  };

  let declarationPending: Promise<unknown> | undefined = readManifestText()
    .then((manifest) => invokeNodeApi("permissions", "declare", manifest))
    .catch(() => undefined)
    .finally(() => {
      declarationPending = undefined;
    });

  const callApi = async (
    moduleName: string,
    methodName: string,
    ...args: unknown[]
  ) => {
    if (declarationPending) await declarationPending;
    return invokeNodeApi(moduleName, methodName, ...args);
  };

  const listeners = new Map<
    string,
    {
      handlers: Map<string, Set<(...args: unknown[]) => void>>;
      backlog: Map<string, NodeApiEventPayload[]>;
      ended: boolean;
    }
  >();
  const prefix = crypto
    .getRandomValues(new Uint32Array(1))[0]
    .toString(16)
    .padStart(8, "0");
  let nextId = 1;

  const allocChannel = (
    kind: string,
    initial: [string, (...args: unknown[]) => void][] = [],
  ) => {
    const id = `${prefix}-${kind}-${nextId++}`;
    listeners.set(id, {
      handlers: new Map(initial.map(([ev, fn]) => [ev, new Set([fn])])),
      backlog: new Map(),
      ended: false,
    });
    return id;
  };

  ipcRenderer.on(
    NODE_APIS_EVENT_CHANNEL,
    (_event, message: NodeApiEventPayload) => {
      const entry = listeners.get(message.id);
      if (!entry) return;
      const set = entry.handlers.get(message.event);
      if (set && set.size > 0) {
        for (const fn of [...set]) {
          try {
            fn(message.payload);
          } catch {
            // Isolate listener errors.
          }
        }
        if (message.event === "exit" || message.event === "error") {
          entry.ended = true;
        }
      } else {
        const queued = entry.backlog.get(message.event) ?? [];
        if (queued.length < BACKLOG_CAP) {
          queued.push(message);
          entry.backlog.set(message.event, queued);
        }
      }
      if (entry.ended && entry.backlog.size === 0) {
        listeners.delete(message.id);
      }
    },
  );

  const makeModule = (moduleName: string, methods: readonly string[]) =>
    Object.fromEntries(
      methods.map((methodName) => [
        methodName,
        (...args: unknown[]) => callApi(moduleName, methodName, ...args),
      ]),
    );

  const shortcutIds = new Map<string, string>();

  const bridge = {
    window: makeModule("window", [
      "setOptions",
      "getOptions",
      "place",
      "show",
      "hide",
      "getBounds",
      "setBounds",
      "print",
      "setIgnoreMouseEvents",
      "setVisibleOnAllWorkspaces",
    ]),
    notification: makeModule("notification", ["show"]),
    screen: makeModule("screen", ["getCursorScreenPoint", "getAllDisplays"]),
    install: makeModule("install", ["state", "request"]),
    os: makeModule("os", ["platform", "arch", "info"]),
    fs: makeModule("fs", [
      "readFile",
      "writeFile",
      "appendFile",
      "readdir",
      "stat",
      "lstat",
      "exists",
      "mkdir",
      "rm",
      "rmdir",
      "rename",
      "copyFile",
      "realpath",
    ]),
    shell: makeModule("shell", ["openPath", "showItemInFolder", "trashItem"]),
    app: {
      dock: {
        setIcon: (icon: unknown) => callApi("app", "setDockIcon", icon),
        setBadge: (badge: unknown) => callApi("app", "setDockBadge", badge),
        setProgress: async () => false,
        setMenu: async () => false,
      },
    },
    globalShortcut: {
      register: async (accelerator: string, onPress: () => void) => {
        const id = allocChannel("globalShortcut", [["pressed", () => onPress()]]);
        try {
          const ok = await callApi("globalShortcut", "register", id, accelerator);
          if (ok === true) {
            const old = shortcutIds.get(accelerator);
            if (old) listeners.delete(old);
            shortcutIds.set(accelerator, id);
          } else {
            listeners.delete(id);
          }
          return ok;
        } catch (error) {
          listeners.delete(id);
          throw error;
        }
      },
      unregister: async (accelerator: string) => {
        await callApi("globalShortcut", "unregister", accelerator);
        const old = shortcutIds.get(accelerator);
        if (old) listeners.delete(old);
        shortcutIds.delete(accelerator);
      },
      unregisterAll: async () => {
        await callApi("globalShortcut", "unregisterAll");
        for (const id of shortcutIds.values()) listeners.delete(id);
        shortcutIds.clear();
      },
    },
    tray: {
      set: (options: unknown) => callApi("tray", "set", options),
      remove: () => callApi("tray", "remove"),
    },
    permissions: {
      state: (capability?: string) =>
        capability === undefined
          ? callApi("permissions", "state")
          : callApi("permissions", "state", capability),
      request: (capability?: string) =>
        capability === undefined
          ? callApi("permissions", "request")
          : callApi("permissions", "request", capability),
      manage: () => callApi("permissions", "manage"),
    },
  };

  contextBridge.exposeInMainWorld("__claudeDesktop", bridge);
  contextBridge.exposeInMainWorld("claudeArtifacts", bridge);

  let lastRegions = "[]";
  let timer: number | undefined;
  const flushRegions = (force = false) => {
    timer = undefined;
    const next = collectDragRegions();
    const serialized = JSON.stringify(next);
    if (serialized !== lastRegions || (force && next.length > 0)) {
      lastRegions = serialized;
      void callApi("window", "setDraggableRegions", next).catch(() => undefined);
    }
  };
  const scheduleRegions = () => {
    if (timer === undefined) {
      timer = window.setTimeout(() => flushRegions(false), DRAG_DEBOUNCE_MS);
    }
  };
  for (const eventName of ["load", "resize", "transitionend", "animationend"]) {
    window.addEventListener(eventName, scheduleRegions);
  }
  window.addEventListener("scroll", scheduleRegions, {
    capture: true,
    passive: true,
  });
  window.setInterval(() => flushRegions(true), DRAG_POLL_MS);
  document.addEventListener("visibilitychange", () => flushRegions(true));
}

if (typeof window !== "undefined" && window.isSecureContext) {
  setupTopFrameHostBridge();
  setupDirectSubframeDesktopBridge();
  setupDragRegionOverlay();
  setupFrameChromeStateBridge();
  setupShellDialogObserver();
  setupTitleRowObserver();
  setupOpenReportBridge();
}

export const startupSections = ["sidebar", "header", "content", "composer"] as const;
export type StartupSection = typeof startupSections[number];

export interface StartupPaint {
  type: "claudex:official-boot-progress";
  ready: StartupSection[];
  sidebarWidth: number | null;
  composerTop: number | null;
}

export function readStartupPaint(
  document: Document,
  chat: boolean,
  collapsed: boolean,
  waitForSerifFont = true,
): StartupPaint {
  const shown = (element: Element | null) =>
    !!element?.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const sidebar = document.querySelector('[data-testid="sidebar"]');
  const header = document.querySelector('[data-testid="chat-header"], [data-testid="page-header"]');
  const composer = document.querySelector('[data-testid="chat-input"], [data-testid="code-prompt-input"]');
  const transcript = document.querySelector(
    '[data-testid="transcript-list"], [data-testid="conversation-loading-placeholder"], [data-testid="chat-message-skeleton"], [data-testid="transcript-rows"], [data-testid="epitaxy-virtual-transcript"]',
  );
  const fontReady =
    !waitForSerifFont ||
    !document.fonts?.check ||
    document.fonts.check("500 20px anthropic-serif");
  const ready: StartupSection[] = [];
  if (collapsed || (shown(sidebar) && shown(document.querySelector('[data-nav-item]')) &&
      fontReady)) ready.push("sidebar");
  if (!chat || shown(header)) ready.push("header");
  if (!chat || shown(transcript)) ready.push("content");
  if (shown(composer)) ready.push("composer");
  return {
    type: "claudex:official-boot-progress",
    ready,
    sidebarWidth: shown(sidebar) ? sidebar!.getBoundingClientRect().width
      : collapsed ? 0
      : shown(header) ? (header!.closest('[role="toolbar"]') ?? header!).getBoundingClientRect().left : null,
    composerTop: shown(composer) ? (composer!.closest('[data-cds-part="composer-card"], .rounded-composer') ?? composer!).getBoundingClientRect().top : null,
  };
}

export function isStartupPaint(value: unknown): value is StartupPaint {
  if (!value || typeof value !== "object" || !("type" in value) ||
      value.type !== "claudex:official-boot-progress" || !("ready" in value) ||
      !Array.isArray(value.ready) || !value.ready.every(part => startupSections.some(section => section === part))) return false;
  return ["sidebarWidth", "composerTop"].every(key =>
    key in value && (Reflect.get(value, key) === null ||
      typeof Reflect.get(value, key) === "number" && Number.isFinite(Reflect.get(value, key))));
}

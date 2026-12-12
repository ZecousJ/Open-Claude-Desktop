import { defaultClaudexServiceUrl } from "./claudex-service";

export const helpSlugs = [
  "skip-approvals-safety",
  "browser-safety",
  "cowork-safety",
  "memory",
  "personalization",
  "files-and-code",
  "code-security",
  "cloud-environments",
  "connector-review",
  "directory-terms",
  "usage-policy",
  "support",
  "location-metadata",
  "developer-docs",
] as const;

export type HelpSlug = (typeof helpSlugs)[number];

let configuredOrigin: string | undefined;

export function configureHelpOrigin(origin?: string) {
  if (!origin) return;
  const url = new URL(origin);
  if (/^https?:$/.test(url.protocol)) configuredOrigin = url.origin;
}

export function helpUrl(slug?: HelpSlug, serviceOrigin?: string): string {
  const location = globalThis.location;
  const origin =
    serviceOrigin ??
    configuredOrigin ??
    (location && /^https?:$/.test(location.protocol)
      ? location.origin
      : defaultClaudexServiceUrl);
  return new URL(`/help${slug ? `/${slug}` : ""}`, origin).href;
}

const vendorHelpHost =
  /^(?:[\w-]+\.)*(?:claude\.com|claude\.ai|anthropic\.com)$/i;

const supportArticleSlugs: readonly [RegExp, HelpSlug][] = [
  [/cowork-safely/i, "cowork-safety"],
  [/using-claude-in-chrome-safely/i, "browser-safety"],
  [/personalization/i, "personalization"],
  [/directory-terms/i, "directory-terms"],
  [/directory-policy/i, "connector-review"],
  [/usage-and-length-limits|usage-limit-best-practices/i, "usage-policy"],
];

function resolveOrigin(serviceOrigin?: string): string {
  const location = globalThis.location;
  return (
    serviceOrigin ??
    configuredOrigin ??
    (location && /^https?:$/.test(location.protocol)
      ? location.origin
      : defaultClaudexServiceUrl)
  );
}

/** Public help page for a vendor support or help link, without its query or credentials. */
export function officialExternalHelpUrl(
  target: URL,
  serviceOrigin?: string,
): string | undefined {
  if (!/^https?:$/i.test(target.protocol)) return;
  if (!vendorHelpHost.test(target.hostname)) return;
  const host = target.hostname.toLowerCase();
  const path = target.pathname.replace(/\/+$/, "") || "/";
  const origin = resolveOrigin(serviceOrigin);

  // Developer documentation portals (code.claude.com/docs, platform.claude.com/docs)
  if ((host === "code.claude.com" || host === "platform.claude.com") && (path === "/docs" || path.startsWith("/docs/"))) {
    if (host === "code.claude.com" && /\/security(?:\/|$)/i.test(path)) {
      return helpUrl("code-security", origin);
    }
    return helpUrl("developer-docs", origin);
  }

  // Privacy / legal portals
  if (/^privacy\.(?:anthropic|claude)\.com$/.test(host)) {
    return helpUrl("usage-policy", origin);
  }
  if (path === "/legal" || path.startsWith("/legal/")) {
    if (/^\/legal\/(?:aup|privacy)(?:\/|$)/i.test(path)) {
      return helpUrl("usage-policy", origin);
    }
    if (/terms/i.test(path)) {
      return new URL("/legal/terms", origin).href;
    }
    return helpUrl("usage-policy", origin);
  }

  // Vendor download pages -> Claudex downloads page
  if ((host === "claude.ai" || host === "claude.com" || host === "www.claude.com") && path === "/download") {
    return new URL("/downloads", origin).href;
  }

  // Support, status, docs subdomains and /help or /support paths
  const supportHost = /^(?:support|status|docs)\./.test(host);
  const helpPath =
    path === "/help" ||
    path.startsWith("/help/") ||
    path === "/support" ||
    path.startsWith("/support/");
  if (!supportHost && !helpPath) return;

  if (path.startsWith("/help/")) {
    const piece = path.slice("/help/".length).split("/")[0];
    if ((helpSlugs as readonly string[]).includes(piece)) {
      return helpUrl(piece as HelpSlug, origin);
    }
    return helpUrl(undefined, origin);
  }

  if (host.startsWith("support.")) {
    for (const [pattern, slug] of supportArticleSlugs) {
      if (pattern.test(path)) return helpUrl(slug, origin);
    }
  }

  const slug = supportHost || path.startsWith("/support") ? "support" : undefined;
  return helpUrl(slug, origin);
}

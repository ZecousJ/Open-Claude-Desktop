import fs from "node:fs";
import path from "node:path";
import { officialLocales } from "./locale";
import { officialSimplifiedChineseLocale } from "../../shared/official-appearance-capability";
import { sourceLocale } from "../../shared/locales";

/**
 * Reads the persisted UI locale from `profile/settings.json` and resolves it
 * against the official UI locale catalogs bundled under `root`, defaulting to
 * Simplified Chinese (`zh-Hans`) when available.
 */
export function savedOfficialLocale(profile: string, root: string): string {
  let saved: unknown;
  try {
    saved = JSON.parse(
      fs.readFileSync(path.join(profile, "settings.json"), "utf8"),
    ).locale;
  } catch {}
  const candidate =
    saved === undefined || saved === "zh-CN"
      ? officialSimplifiedChineseLocale
      : typeof saved === "string"
        ? saved
        : officialSimplifiedChineseLocale;
  const available = officialLocales(root);
  if (available.includes(candidate)) return candidate;
  if (available.includes(sourceLocale)) return sourceLocale;
  return sourceLocale;
}

/**
 * Whether an error from `startOfficialUiServer({ requireStablePort: true })`
 * represents a recoverable local port reservation / corrupt saved origin
 * condition (e.g. Windows Hyper-V/WSL excluded port `EACCES`, occupied port
 * `EADDRINUSE`, or corrupt `official-ui-origin.json`).
 */
export function isRecoverableStablePortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "EADDRINUSE" || code === "EACCES") return true;
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("The saved account interface origin");
}

/**
 * Converts a Chromium `session.resolveProxy()` string (e.g.
 * `"PROXY 127.0.0.1:7890; DIRECT"` or `"SOCKS5 127.0.0.1:1080"`) into an
 * Electron `session.setProxy({ proxyRules })` string. Returns `undefined` when
 * the resolved route is direct-only.
 */
export function proxyRulesFromResolved(resolved: string): string | undefined {
  const entries = resolved
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
  const rules: string[] = [];
  for (const entry of entries) {
    if (/^DIRECT$/i.test(entry)) continue;
    const match = /^(PROXY|HTTP|HTTPS|SOCKS|SOCKS4|SOCKS5)\s+(\S+)$/i.exec(
      entry,
    );
    if (!match) continue;
    const kind = match[1].toUpperCase();
    const hostPort = match[2];
    if (kind === "SOCKS5") rules.push(`socks5://${hostPort}`);
    else if (kind === "SOCKS4" || kind === "SOCKS")
      rules.push(`socks4://${hostPort}`);
    else if (kind === "HTTPS") rules.push(`https://${hostPort}`);
    else rules.push(`http://${hostPort}`);
  }
  return rules.length > 0 ? rules.join(",") : undefined;
}

/**
 * Connected-App / Office Add-in (`OfficeAddinFiles`) native EIPC adapter
 * (official 18.35363.2 `index.chunk-BPW3kp6O.js`).
 *
 * Claudex does NOT fake Anthropic's proprietary `pivot.claude.ai` Office cloud
 * add-in relay: `isFeatureEnabled` is honestly `false` and `connectedFilesState`
 * reports `{ files: [], isFeatureEnabled: false }`.
 *
 * For session-generated Office files (`.xlsx`, `.docx`, `.pptx`, `.csv`, etc.),
 * provides a safe, user-confirmed local "Open in default app" helper via
 * `openPorterSessionFile` and `probePorterOpenTarget` with strict filename,
 * extension, loopback-origin, and byte-limit enforcement.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import * as electron from "electron";
import { z } from "zod";
import type { NativeHost } from "./host";

export const supportedOfficeExtensions: ReadonlySet<string> = new Set([
  ".xlsx",
  ".xlsm",
  ".xlsb",
  ".xls",
  ".docx",
  ".pptx",
  ".csv",
]);

const MAX_OFFICE_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const WINDOWS_RESERVED_DEVICE_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

export interface PorterHandoffResult {
  queued: boolean;
  opened?: boolean;
  path?: string;
  reason?: string;
}

export interface PorterOpenTargetProbe {
  status: "available" | "unavailable" | "unknown";
  mode?: "default_app";
  extension?: string;
}

export interface OfficeAddinOptions {
  /** Overrides `host.origin` for pinning local session file downloads. */
  allowedOrigin?: string | (() => string);
  confirmOpen?: (filename: string) => Promise<boolean>;
  downloadSessionFile?: (url: string) => Promise<Buffer>;
  openLocalPath?: (filePath: string) => Promise<string>;
  downloadsDir?: () => string;
  probeAppAvailable?: (
    extension: string,
  ) => Promise<PorterOpenTargetProbe> | PorterOpenTargetProbe;
}

/**
 * Validates and sanitizes an Office document filename for local saving/opening.
 * Refuses path traversal, directory separators, control chars, Windows reserved
 * device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`), and non-Office extensions.
 */
export function sanitizeOfficeFilename(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return undefined;
  if (
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return undefined;
  }
  const base = path.basename(trimmed);
  if (!base || base === "." || base === ".." || base !== trimmed) {
    return undefined;
  }
  if (WINDOWS_RESERVED_DEVICE_RE.test(base)) return undefined;
  const ext = path.extname(base).toLowerCase();
  if (!supportedOfficeExtensions.has(ext)) return undefined;
  const cleaned = base.replace(/[<>:"|?*]/g, "_");
  if (!cleaned || WINDOWS_RESERVED_DEVICE_RE.test(cleaned)) return undefined;
  return cleaned;
}

/**
 * Allows downloading session files strictly from local loopback `/api/` URLs
 * served by Claudex's own local API server — never arbitrary remote origins,
 * `file://`, path traversal, or cross-port localhost services when `expectedOrigin` is set.
 */
export function isAllowedLoopbackSessionFileUrl(
  raw: unknown,
  expectedOrigin?: string,
): boolean {
  if (typeof raw !== "string" || raw.length > 4096) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (!ALLOWED_LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return false;

  if (expectedOrigin !== undefined) {
    let expected: URL;
    try {
      expected = new URL(expectedOrigin);
    } catch {
      return false;
    }
    if (
      !ALLOWED_LOOPBACK_HOSTS.has(expected.hostname.toLowerCase()) ||
      parsed.origin !== expected.origin
    ) {
      return false;
    }
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }
  if (
    !parsed.pathname.startsWith("/api/") ||
    !decodedPath.startsWith("/api/") ||
    decodedPath.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(decodedPath)
  ) {
    return false;
  }
  const segments = decodedPath.split("/");
  if (segments.some((seg) => seg === ".." || seg === ".")) return false;
  return true;
}

async function defaultDownloadSessionFile(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`Session file download failed with status ${response.status}.`);
  }
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_OFFICE_FILE_BYTES) {
    throw new Error("Session file exceeds the 50 MB open limit.");
  }
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_OFFICE_FILE_BYTES) {
        await reader.cancel();
        throw new Error("Session file exceeds the 50 MB open limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

async function defaultConfirmOpen(filename: string): Promise<boolean> {
  const dialog = electron?.dialog;
  if (!dialog || typeof dialog.showMessageBox !== "function") return false;
  const { response } = await dialog.showMessageBox({
    type: "question",
    message: `Open "${filename}" in your default application?`,
    detail:
      "The file will be saved locally and opened with your system's default app for this file type.",
    buttons: ["Cancel", "Open"],
    defaultId: 1,
    cancelId: 0,
  });
  return response === 1;
}

async function defaultOpenLocalPath(filePath: string): Promise<string> {
  const shell = electron?.shell;
  if (!shell || typeof shell.openPath !== "function") {
    return "System file opening is unavailable on this host.";
  }
  return shell.openPath(filePath);
}

function defaultDownloadsDir(): string {
  try {
    const dir = electron?.app?.getPath("temp");
    if (dir) return path.join(dir, "claudex-office-handoff");
  } catch {}
  return path.join(os.tmpdir(), "claudex-office-handoff");
}

const downloadHandoffRequestSchema = z.object({
  filename: z.string().min(1).max(200),
  url: z.string().min(1).max(4096),
});

export function registerOfficeAddinFiles(
  host: NativeHost,
  options: OfficeAddinOptions = {},
) {
  const domain = "OfficeAddinFiles";
  host.store(domain, "connectedFilesState", {
    files: [],
    isFeatureEnabled: false,
  });

  const confirmOpen = options.confirmOpen ?? defaultConfirmOpen;
  const downloadSessionFile =
    options.downloadSessionFile ?? defaultDownloadSessionFile;
  const openLocalPath = options.openLocalPath ?? defaultOpenLocalPath;
  const downloadsDir = options.downloadsDir ?? defaultDownloadsDir;
  const resolvePinnedOrigin = () =>
    typeof options.allowedOrigin === "function"
      ? options.allowedOrigin()
      : (options.allowedOrigin ?? host.origin);

  async function openInDefaultApp(
    rawFilename: unknown,
    rawUrl: unknown,
  ): Promise<PorterHandoffResult> {
    const filename = sanitizeOfficeFilename(rawFilename);
    if (!filename) {
      throw new Error("Choose a supported Office document filename.");
    }
    const pinnedOrigin = resolvePinnedOrigin();
    if (
      !pinnedOrigin ||
      !isAllowedLoopbackSessionFileUrl(rawUrl, pinnedOrigin)
    ) {
      throw new Error(
        "Only local Claudex session file URLs may be opened in a default app.",
      );
    }
    const approved = await confirmOpen(filename);
    if (!approved) {
      return { queued: false, opened: false, reason: "cancelled" };
    }
    const bytes = await downloadSessionFile(rawUrl as string);
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_OFFICE_FILE_BYTES) {
      throw new Error("Session file is empty or exceeds the maximum open size.");
    }
    const root = downloadsDir();
    const slotDir = path.join(root, randomUUID());
    fs.mkdirSync(slotDir, { recursive: true, mode: 0o700 });
    const targetPath = path.join(slotDir, filename);
    const tempPath = `${targetPath}.tmp`;
    fs.writeFileSync(tempPath, bytes, { mode: 0o600, flag: "wx" });
    fs.renameSync(tempPath, targetPath);

    const openError = await openLocalPath(targetPath);
    if (openError) {
      return {
        queued: false,
        opened: false,
        path: targetPath,
        reason: openError,
      };
    }
    return { queued: false, opened: true, path: targetPath };
  }

  host
    .on(`${domain}.isFeatureEnabled`, () => false)
    .on(`${domain}.getConnectedFiles`, () => [])
    .on(`${domain}.focusFile`, () => false)
    .on(`${domain}.selectFile`, () => false)
    .on(`${domain}.updateActiveConversationSummary`, () => undefined)
    .on(`${domain}.cancelPorterHandoff`, () => undefined)
    .on(
      `${domain}.queuePorterHandoff`,
      (): PorterHandoffResult => ({
        queued: false,
        reason: "office_addin_unavailable",
      }),
    )
    .on(
      `${domain}.probePorterOpenTarget`,
      async (filename?: unknown): Promise<PorterOpenTargetProbe> => {
        if (filename === undefined || filename === null || filename === "") {
          return { status: "unknown" };
        }
        const sanitized = sanitizeOfficeFilename(filename);
        if (!sanitized) return { status: "unavailable" };
        const extension = path.extname(sanitized).toLowerCase();
        if (options.probeAppAvailable) {
          return options.probeAppAvailable(extension);
        }
        return { status: "available", mode: "default_app", extension };
      },
    )
    .on(
      `${domain}.openPorterSessionFile`,
      (filename: unknown, url: unknown) => openInDefaultApp(filename, url),
    )
    .on(`${domain}.downloadAndQueuePorterHandoff`, (request: unknown) => {
      const parsed = downloadHandoffRequestSchema.safeParse(request);
      if (!parsed.success) {
        throw new Error("Choose a valid Office file handoff request.");
      }
      return openInDefaultApp(parsed.data.filename, parsed.data.url);
    });

  return {
    openInDefaultApp,
  };
}

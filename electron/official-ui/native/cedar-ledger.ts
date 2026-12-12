/**
 * CedarLedger (project/user instructions ledger: CLAUDE.md, AGENTS.md,
 * CLAUDE.local.md, .claude/rules/personal/instructions.md, ~/.claude/CLAUDE.md)
 * and CedarLeaf (session memory notes editor) aligned to Claude Desktop 18.35363.2.
 */
import { createHash, randomBytes } from "node:crypto";
import { isUtf8 } from "node:buffer";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type { NativeHost } from "./host";
import { sessionAccountScope } from "./session-account-scope";

export const CEDAR_MAX_BYTES = 524_288;
export const CEDAR_LEAF_MAX_BYTES = 1_048_576;
export const CEDAR_USER_FILE = "CLAUDE.md";
export const CEDAR_MEMORY_INDEX = "MEMORY.md";

const SHARED_CLAUDE_FILES = ["CLAUDE.md", ".claude/CLAUDE.md"] as const;
const SHARED_AGENTS_FILES = ["AGENTS.md", ".claude/AGENTS.md"] as const;
const PERSONAL_LOCAL_FILE = "CLAUDE.local.md";
const PERSONAL_RULES_DIR = ".claude/rules/personal";
const PERSONAL_INSTRUCTIONS_FILE = `${PERSONAL_RULES_DIR}/instructions.md`;
const PERSONAL_GITIGNORE_FILE = `${PERSONAL_RULES_DIR}/.gitignore`;
const UTF8_BOM = "\ufeff";

export type CedarLedgerScope = "shared" | "personal" | "user";
export type CedarLedgerLock =
  | "link"
  | "too_large"
  | "unreadable"
  | "tracked"
  | "read_only_folder"
  | "outside_allowed_folders"
  | "off_by_organization"
  | "off_in_settings"
  | "view_only";
export type CedarLedgerStatus =
  | "ok"
  | "outside_allowed_folders"
  | "unavailable"
  | "not_connected"
  | "not_trusted"
  | "no_sessions"
  | "no_answer";
export type CedarLedgerSaveStatus =
  | "ok"
  | "conflict"
  | "untrusted"
  | "denied"
  | "failed";
export type CedarLedgerDraftStatus =
  | "ok"
  | "nothing"
  | "untrusted"
  | "other_provider"
  | "reads_limited"
  | "signed_out"
  | "limit_reached"
  | "not_ready"
  | "unavailable"
  | "cancelled"
  | "failed";

export interface CedarLedgerFile {
  name: string;
  exists: boolean;
  contents: string;
  hash?: string;
  lock?: CedarLedgerLock;
  leadsTo?: string;
}

export interface CedarLedgerState {
  status: CedarLedgerStatus;
  folder?: string;
  trusted: boolean;
  shared?: CedarLedgerFile;
  personal?: CedarLedgerFile;
  user?: CedarLedgerFile;
  otherFiles: string[];
}

export interface CedarLedgerSaveResult {
  status: CedarLedgerSaveStatus;
  state: CedarLedgerState;
}

export interface CedarLedgerDraftResult {
  status: CedarLedgerDraftStatus;
  contents?: string;
}

export interface CedarLedgerOptions {
  /** Override `~/.claude` directory (primarily for deterministic tests). */
  userConfigDir?: () => string;
  /** Optional trust check override; falls back to `ctx.localCall("checkWorkspaceTrust", folder)`. */
  checkTrusted?: (folder: string) => Promise<boolean> | boolean;
  /** Optional allowed-folder check override. */
  isAllowedFolder?: (folder: string) => Promise<boolean> | boolean;
  /** Optional SSH remote CedarLedger reader for `CedarLedger.readOn`. */
  readRemote?: (
    remoteTarget: Record<string, unknown>,
    folder: string,
    pressed?: boolean,
  ) => Promise<CedarLedgerState>;
  /** Optional draft generator for `CedarLedger.draft`. */
  generateDraft?: (
    folder: string,
    scope: CedarLedgerScope,
    signal: AbortSignal,
  ) => Promise<CedarLedgerDraftResult>;
}

const folderSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine((v) => !v.includes("\0"), "Folder path contains invalid characters.");
const scopeSchema = z.enum(["shared", "personal", "user"]);
const nameSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine((v) => !v.includes("\0"), "File name contains invalid characters.");
const contentsSchema = z.string().max(CEDAR_MAX_BYTES * 2);
const hashSchema = z.string().min(1).max(256).optional();

export function cedarFileHash(root: string, bytes?: Buffer): string {
  const hash = createHash("sha256").update(root).update("\0");
  if (bytes !== undefined) hash.update("file\0").update(bytes);
  return hash.digest("hex");
}

function refusedState(status: CedarLedgerStatus): CedarLedgerState {
  return { status, trusted: false, otherFiles: [] };
}

function isInsideRoot(rootReal: string, candidateReal: string): boolean {
  const rel = path.relative(rootReal, candidateReal);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

type ConfinedPathCheck =
  | { ok: true; fullPath: string }
  | { ok: false; reason: "outside" | "link" | "not_dir" | "error" };

/**
 * Walks every path segment relative to `rootReal` with `lstat`, rejecting any
 * symlink (intermediate directory OR final file) and confirming `realpath` of
 * every existing ancestor stays strictly inside `rootReal`.
 */
async function verifyNoSymlinkSegments(
  rootReal: string,
  relPath: string,
): Promise<ConfinedPathCheck> {
  if (
    !relPath ||
    relPath.includes("\0") ||
    relPath.includes("\\") ||
    path.isAbsolute(relPath)
  ) {
    return { ok: false, reason: "outside" };
  }
  const normalized = path.posix.normalize(relPath);
  if (
    !normalized ||
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.startsWith("/")
  ) {
    return { ok: false, reason: "outside" };
  }
  const fullPath = path.resolve(rootReal, normalized);
  if (!isInsideRoot(rootReal, fullPath)) {
    return { ok: false, reason: "outside" };
  }
  const segments = normalized.split("/").filter(Boolean);
  let cursor = rootReal;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg === "." || seg === "..") {
      return { ok: false, reason: "outside" };
    }
    cursor = path.join(cursor, seg);
    let stat: fs.Stats;
    try {
      stat = await fsp.lstat(cursor);
    } catch (error: any) {
      if (error?.code === "ENOENT") {
        // Tail segments do not exist yet; verify the existing ancestor stays inside rootReal.
        try {
          const ancestorReal = await fsp.realpath(path.dirname(cursor));
          if (!isInsideRoot(rootReal, ancestorReal)) {
            return { ok: false, reason: "outside" };
          }
          return { ok: true, fullPath };
        } catch {
          return { ok: false, reason: "error" };
        }
      }
      if (error?.code === "ENOTDIR") {
        return { ok: false, reason: "not_dir" };
      }
      return { ok: false, reason: "error" };
    }
    if (stat.isSymbolicLink()) {
      return { ok: false, reason: "link" };
    }
    const isLast = i === segments.length - 1;
    if (!isLast && !stat.isDirectory()) {
      return { ok: false, reason: "not_dir" };
    }
    try {
      const realCursor = await fsp.realpath(cursor);
      if (!isInsideRoot(rootReal, realCursor)) {
        return { ok: false, reason: "outside" };
      }
    } catch {
      return { ok: false, reason: "error" };
    }
  }
  return { ok: true, fullPath };
}

function preserveLineEndingsAndBom(existingText: string, nextText: string): Buffer {
  const crlfCount = existingText.split("\r\n").length - 1;
  const lfCount = existingText.split("\n").length - 1;
  const preferCrlf = crlfCount * 2 > lfCount;
  const normalized = nextText.replaceAll("\r\n", "\n");
  const bom = existingText.startsWith(UTF8_BOM) ? UTF8_BOM : "";
  const formatted = preferCrlf
    ? normalized.replaceAll("\n", "\r\n")
    : normalized;
  return Buffer.from(bom + formatted, "utf8");
}

async function readConfinedFile(
  rootReal: string,
  relName: string,
  maxBytes = CEDAR_MAX_BYTES,
): Promise<{ file: CedarLedgerFile; loads: boolean }> {
  const check = await verifyNoSymlinkSegments(rootReal, relName);
  if (!check.ok) {
    if (check.reason === "link") {
      return {
        file: { name: relName, exists: true, contents: "", lock: "link" },
        loads: false,
      };
    }
    if (check.reason === "outside") {
      return {
        file: {
          name: relName,
          exists: false,
          contents: "",
          lock: "outside_allowed_folders",
        },
        loads: false,
      };
    }
    return {
      file: { name: relName, exists: false, contents: "", lock: "unreadable" },
      loads: false,
    };
  }
  const fullPath = check.fullPath;
  let lstat: fs.Stats;
  try {
    lstat = await fsp.lstat(fullPath);
  } catch (error: any) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      return {
        file: {
          name: relName,
          exists: false,
          contents: "",
          hash: cedarFileHash(rootReal),
        },
        loads: false,
      };
    }
    return {
      file: { name: relName, exists: false, contents: "", lock: "unreadable" },
      loads: false,
    };
  }

  if (lstat.isSymbolicLink()) {
    return {
      file: { name: relName, exists: true, contents: "", lock: "link" },
      loads: false,
    };
  }
  if (!lstat.isFile()) {
    return {
      file: { name: relName, exists: true, contents: "", lock: "unreadable" },
      loads: false,
    };
  }
  if (lstat.size > maxBytes) {
    return {
      file: { name: relName, exists: true, contents: "", lock: "too_large" },
      loads: false,
    };
  }

  try {
    const buf = await fsp.readFile(fullPath);
    if (buf.length > maxBytes) {
      return {
        file: { name: relName, exists: true, contents: "", lock: "too_large" },
        loads: false,
      };
    }
    if (!isUtf8(buf)) {
      return {
        file: { name: relName, exists: true, contents: "", lock: "unreadable" },
        loads: false,
      };
    }
    const raw = buf.toString("utf8").replaceAll("\r\n", "\n");
    const contents = raw.startsWith(UTF8_BOM) ? raw.slice(1) : raw;
    return {
      file: {
        name: relName,
        exists: true,
        contents,
        hash: cedarFileHash(rootReal, buf),
      },
      loads: contents.trim().length > 0,
    };
  } catch {
    return {
      file: { name: relName, exists: true, contents: "", lock: "unreadable" },
      loads: false,
    };
  }
}

async function readUserInstructionsFile(
  userConfigDir: string,
): Promise<CedarLedgerFile | undefined> {
  const full = path.join(userConfigDir, CEDAR_USER_FILE);
  let rootReal = userConfigDir;
  try {
    await fsp.mkdir(userConfigDir, { recursive: true });
    rootReal = await fsp.realpath(userConfigDir);
  } catch {
    return {
      name: full,
      exists: false,
      contents: "",
      lock: "read_only_folder",
    };
  }
  const { file } = await readConfinedFile(rootReal, CEDAR_USER_FILE);
  return { ...file, name: path.join(rootReal, CEDAR_USER_FILE) };
}

async function writeAtomicFile(
  targetPath: string,
  data: Buffer,
  mode = 0o644,
): Promise<void> {
  const dir = path.dirname(targetPath);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = `${targetPath}.cedar-${randomBytes(6).toString("hex")}.tmp`;
  try {
    await fsp.writeFile(tmp, data, { mode });
    await fsp.rename(tmp, targetPath);
  } catch (error) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw error;
  }
}

async function isGitFolder(rootReal: string): Promise<boolean> {
  let dir = rootReal;
  while (true) {
    try {
      await fsp.stat(path.join(dir, ".git"));
      return true;
    } catch {
      /* walk up */
    }
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

/** Read the CedarLedger state for a validated local workspace folder. */
export async function readLocalCedarLedger(
  folder: string,
  options: {
    userConfigDir: string;
    trusted: boolean;
    allOffLock?: CedarLedgerLock;
    allowed?: boolean;
  },
): Promise<CedarLedgerState> {
  if (!path.isAbsolute(folder) || folder.includes("\0")) {
    return refusedState("unavailable");
  }
  if (options.allowed === false) {
    return refusedState("outside_allowed_folders");
  }
  let rootReal: string;
  try {
    const stat = await fsp.stat(folder);
    if (!stat.isDirectory()) return refusedState("unavailable");
    rootReal = await fsp.realpath(folder);
  } catch {
    return refusedState("unavailable");
  }
  if (rootReal === path.dirname(rootReal)) {
    return refusedState("unavailable");
  }

  const allCandidates = [
    ...SHARED_CLAUDE_FILES,
    ...SHARED_AGENTS_FILES,
    PERSONAL_INSTRUCTIONS_FILE,
    PERSONAL_LOCAL_FILE,
  ];
  const results = await Promise.all(
    allCandidates.map((name) => readConfinedFile(rootReal, name)),
  );
  const byName = new Map(results.map((r) => [r.file.name, r]));
  const inGit = await isGitFolder(rootReal);

  const claudeLoaded = SHARED_CLAUDE_FILES.map((n) => byName.get(n)!).find(
    (r) => r.loads,
  );
  const claudeExisting = SHARED_CLAUDE_FILES.map((n) => byName.get(n)!).find(
    (r) => r.file.exists,
  );
  const agentsLoaded = SHARED_AGENTS_FILES.map((n) => byName.get(n)!).find(
    (r) => r.loads,
  );
  const agentsExisting = SHARED_AGENTS_FILES.map((n) => byName.get(n)!).find(
    (r) => r.file.exists,
  );

  const sharedEntry =
    claudeLoaded ??
    agentsLoaded ??
    claudeExisting ??
    agentsExisting ??
    byName.get("CLAUDE.md")!;

  const personalInstructions = byName.get(PERSONAL_INSTRUCTIONS_FILE)!;
  const personalLocal = byName.get(PERSONAL_LOCAL_FILE)!;
  const personalEntry = inGit
    ? personalInstructions.loads
      ? personalInstructions
      : personalLocal.loads || personalLocal.file.exists
        ? personalLocal
        : personalInstructions
    : undefined;

  const applyLock = (file: CedarLedgerFile): CedarLedgerFile => {
    const lock = file.lock ?? options.allOffLock;
    return lock ? { ...file, lock } : file;
  };

  const shared = applyLock(sharedEntry.file);
  const personal = personalEntry ? applyLock(personalEntry.file) : undefined;
  const userRaw = await readUserInstructionsFile(options.userConfigDir);
  const user =
    userRaw && !options.allOffLock ? userRaw : undefined;

  const otherFiles = options.allOffLock
    ? []
    : results
        .filter(
          (r) =>
            r.loads &&
            r.file.name !== shared.name &&
            r.file.name !== personal?.name,
        )
        .map((r) => path.join(rootReal, r.file.name));

  return {
    status: "ok",
    folder: rootReal,
    trusted: options.trusted,
    shared,
    ...(personal ? { personal } : {}),
    ...(user ? { user } : {}),
    otherFiles,
  };
}

/** Save a CedarLedger scope file with optimistic SHA-256 hash verification. */
export async function saveLocalCedarLedger(
  folder: string,
  scope: CedarLedgerScope,
  name: string,
  contents: string,
  expectedHash: string | undefined,
  options: {
    userConfigDir: string;
    trusted: boolean;
    allOffLock?: CedarLedgerLock;
    allowed?: boolean;
  },
): Promise<CedarLedgerSaveResult> {
  const before = await readLocalCedarLedger(folder, options);
  if (before.status !== "ok" || !before.folder) {
    return { status: "denied", state: before };
  }
  if (!before.trusted && scope !== "user") {
    return { status: "untrusted", state: before };
  }
  const slot = before[scope];
  if (
    !slot ||
    slot.lock !== undefined ||
    Buffer.byteLength(contents, "utf8") > CEDAR_MAX_BYTES
  ) {
    return { status: "denied", state: before };
  }
  if (slot.name !== name || slot.hash !== expectedHash) {
    return { status: "conflict", state: before };
  }

  try {
    if (scope === "user") {
      const userRoot = await fsp.realpath(options.userConfigDir);
      const userCheck = await verifyNoSymlinkSegments(userRoot, CEDAR_USER_FILE);
      if (!userCheck.ok) {
        return { status: "denied", state: before };
      }
      const target = userCheck.fullPath;
      const existingBytes = slot.exists
        ? await fsp.readFile(target).catch(() => undefined)
        : undefined;
      if (cedarFileHash(userRoot, existingBytes) !== expectedHash) {
        return {
          status: "conflict",
          state: await readLocalCedarLedger(folder, options),
        };
      }
      const nextBytes = existingBytes
        ? preserveLineEndingsAndBom(existingBytes.toString("utf8"), contents)
        : Buffer.from(contents.replaceAll("\r\n", "\n"), "utf8");
      if (nextBytes.length > CEDAR_MAX_BYTES) {
        return { status: "denied", state: before };
      }
      await writeAtomicFile(target, nextBytes, 0o644);
    } else {
      const rootReal = before.folder;
      const targetCheck = await verifyNoSymlinkSegments(rootReal, slot.name);
      if (!targetCheck.ok) {
        return { status: "denied", state: before };
      }
      const target = targetCheck.fullPath;
      if (slot.name === PERSONAL_INSTRUCTIONS_FILE) {
        const gitignoreCheck = await verifyNoSymlinkSegments(
          rootReal,
          PERSONAL_GITIGNORE_FILE,
        );
        if (!gitignoreCheck.ok) {
          return { status: "denied", state: before };
        }
        const gitignorePath = gitignoreCheck.fullPath;
        await fsp.mkdir(path.dirname(gitignorePath), { recursive: true });
        const afterMkdirCheck = await verifyNoSymlinkSegments(
          rootReal,
          PERSONAL_GITIGNORE_FILE,
        );
        if (!afterMkdirCheck.ok) {
          return { status: "denied", state: before };
        }
        try {
          await fsp.writeFile(gitignorePath, "*\n", { flag: "wx", mode: 0o644 });
        } catch (error: any) {
          if (error?.code !== "EEXIST") throw error;
          const existingIgnore = await fsp.readFile(gitignorePath, "utf8");
          if (!/^\*\n?$/.test(existingIgnore)) {
            return { status: "denied", state: before };
          }
        }
      }
      const existingBytes = slot.exists
        ? await fsp.readFile(target).catch(() => undefined)
        : undefined;
      if (cedarFileHash(rootReal, existingBytes) !== expectedHash) {
        return {
          status: "conflict",
          state: await readLocalCedarLedger(folder, options),
        };
      }
      const nextBytes = existingBytes
        ? preserveLineEndingsAndBom(existingBytes.toString("utf8"), contents)
        : Buffer.from(contents.replaceAll("\r\n", "\n"), "utf8");
      if (nextBytes.length > CEDAR_MAX_BYTES) {
        return { status: "denied", state: before };
      }
      const preWriteCheck = await verifyNoSymlinkSegments(rootReal, slot.name);
      if (!preWriteCheck.ok) {
        return { status: "denied", state: before };
      }
      await writeAtomicFile(target, nextBytes, 0o644);
    }
    const after = await readLocalCedarLedger(folder, options);
    return { status: "ok", state: after };
  } catch (error: any) {
    const after = await readLocalCedarLedger(folder, options);
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      return { status: "conflict", state: after };
    }
    return { status: "failed", state: after };
  }
}

/* -------------------------------------------------------------------------- */
/* CedarLeaf helpers (LocalSessions.*CedarLeaf* session memory notes editor)  */
/* -------------------------------------------------------------------------- */

const FORBIDDEN_LEAF_SEGMENT =
  /^(?:\.git|\.claude|agents|commands|hooks|output-styles|rules|skills|(?:agents|claude|claude\.local|skill)\.md)$/i;

const removedLeafStash = new Map<
  string,
  { content: Buffer; droppedIndexLines: string }
>();

export interface CedarLeafSummary {
  name: string;
  path: string;
  description?: string;
  modifiedMs: number;
  index?: boolean;
  team?: boolean;
}

export interface CedarLeafListResult {
  status: "ok" | "off" | "unavailable" | "not_running" | "moved" | "failed";
  setBy?: "organization" | "project" | "other";
  elsewhere?: boolean;
  notes?: CedarLeafSummary[];
}

export interface CedarLeafOperationResult {
  status: "ok" | "changed" | "gone" | "blocked" | "too_large" | "not_running" | "failed";
  text?: string;
  hash?: string;
  editable?: boolean;
}

function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function cedarLeafHash(dirReal: string, bytes: Buffer): string {
  return `${sha256Hex(dirReal)}:${sha256Hex(bytes)}`;
}

function isForbiddenLeafName(dirReal: string, leafName: string): boolean {
  if (
    !leafName ||
    leafName.includes("\0") ||
    leafName.includes("\\") ||
    path.isAbsolute(leafName) ||
    !/\.md$/i.test(leafName)
  ) {
    return true;
  }
  const normalized = path.posix.normalize(leafName);
  if (normalized.startsWith("..") || normalized.startsWith("/")) return true;
  const parts = normalized.split("/");
  if (parts.some((seg) => !seg || seg === "." || seg === ".." || FORBIDDEN_LEAF_SEGMENT.test(seg))) {
    return true;
  }
  const dirParts = dirReal.split(path.sep);
  const claudeIdx = dirParts.lastIndexOf(".claude");
  if (claudeIdx !== -1 && dirParts[claudeIdx + 1] !== "projects") {
    return true;
  }
  return false;
}

function extractMarkdownDescription(text: string): string | undefined {
  const fm = /^---\s*\n([\s\S]*?)\n---/.exec(text);
  if (fm) {
    const desc = /^\s*description\s*:\s*(.+)$/m.exec(fm[1]!);
    if (desc) return desc[1]!.trim().replace(/^["']|["']$/g, "").slice(0, 500);
  }
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t === "---") continue;
    return t.replace(/^#+\s*/, "").slice(0, 500);
  }
  return undefined;
}

export async function listCedarLeavesForDir(
  memoryDir: string,
): Promise<CedarLeafListResult> {
  let realDir: string;
  try {
    const stat = await fsp.stat(memoryDir);
    if (!stat.isDirectory()) return { status: "unavailable" };
    realDir = await fsp.realpath(memoryDir);
  } catch (error: any) {
    if (error?.code === "ENOENT") return { status: "ok", notes: [] };
    return { status: "unavailable" };
  }

  const notes: CedarLeafSummary[] = [];
  const walk = async (relPrefix: string, depth: number) => {
    if (depth > 3 || notes.length >= 1000) return;
    const current = relPrefix ? path.join(realDir, relPrefix) : realDir;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (notes.length >= 1000) break;
      if (entry.isSymbolicLink()) continue;
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (FORBIDDEN_LEAF_SEGMENT.test(entry.name)) continue;
        await walk(rel, depth + 1);
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        if (isForbiddenLeafName(realDir, rel)) continue;
        const full = path.join(realDir, rel);
        try {
          const stat = await fsp.stat(full);
          let description: string | undefined;
          if (stat.size <= 32_768) {
            const raw = await fsp.readFile(full, "utf8");
            description = extractMarkdownDescription(raw);
          }
          notes.push({
            name: rel,
            path: full,
            ...(description ? { description } : {}),
            modifiedMs: Math.round(stat.mtimeMs),
            ...(rel === CEDAR_MEMORY_INDEX ? { index: true } : {}),
            ...(rel.toLowerCase().startsWith("team/") ? { team: true } : {}),
          });
        } catch {
          /* skip unreadable entry */
        }
      }
    }
  };
  await walk("", 0);
  notes.sort((a, b) => (a.index ? -1 : b.index ? 1 : b.modifiedMs - a.modifiedMs));
  return { status: "ok", notes };
}

export async function readCedarLeafInDir(
  memoryDir: string,
  name: string,
): Promise<CedarLeafOperationResult> {
  let realDir: string;
  try {
    realDir = await fsp.realpath(memoryDir);
  } catch {
    return { status: "gone" };
  }
  if (isForbiddenLeafName(realDir, name)) return { status: "blocked" };
  const check = await verifyNoSymlinkSegments(realDir, name);
  if (!check.ok) return { status: "blocked" };
  const full = check.fullPath;

  try {
    const lstat = await fsp.lstat(full);
    if (lstat.isSymbolicLink() || !lstat.isFile()) return { status: "blocked" };
    if (lstat.size > CEDAR_LEAF_MAX_BYTES) return { status: "too_large" };
    const buf = await fsp.readFile(full);
    if (buf.length > CEDAR_LEAF_MAX_BYTES) return { status: "too_large" };
    const utf8 = isUtf8(buf);
    const isTeam = name.toLowerCase().startsWith("team/");
    return {
      status: "ok",
      text: buf.toString("utf8"),
      ...(!isTeam
        ? { hash: cedarLeafHash(realDir, buf), editable: utf8 }
        : { editable: false }),
    };
  } catch (error: any) {
    if (error?.code === "ENOENT") return { status: "gone" };
    return { status: "failed" };
  }
}

export async function writeCedarLeafInDir(
  memoryDir: string,
  name: string,
  text: string,
  expectedHash: string,
): Promise<CedarLeafOperationResult> {
  let realDir: string;
  try {
    realDir = await fsp.realpath(memoryDir);
  } catch {
    return { status: "gone" };
  }
  if (isForbiddenLeafName(realDir, name) || name.toLowerCase().startsWith("team/")) {
    return { status: "blocked" };
  }
  if (Buffer.byteLength(text, "utf8") > CEDAR_LEAF_MAX_BYTES) {
    return { status: "too_large" };
  }
  const check = await verifyNoSymlinkSegments(realDir, name);
  if (!check.ok) return { status: "blocked" };
  const full = check.fullPath;
  if (!expectedHash.startsWith(`${sha256Hex(realDir)}:`)) {
    return { status: "failed" };
  }

  try {
    const lstat = await fsp.lstat(full);
    if (lstat.isSymbolicLink() || !lstat.isFile()) return { status: "blocked" };
    const current = await fsp.readFile(full);
    const currentHash = cedarLeafHash(realDir, current);
    if (currentHash !== expectedHash) {
      return { status: "changed", hash: currentHash };
    }
    const next = Buffer.from(text, "utf8");
    const preWriteCheck = await verifyNoSymlinkSegments(realDir, name);
    if (!preWriteCheck.ok) return { status: "blocked" };
    await writeAtomicFile(full, next, lstat.mode & 0o777);
    return {
      status: "ok",
      text,
      hash: cedarLeafHash(realDir, next),
      editable: true,
    };
  } catch (error: any) {
    if (error?.code === "ENOENT") return { status: "gone" };
    return { status: "failed" };
  }
}

export async function removeCedarLeafInDir(
  memoryDir: string,
  name: string,
  expectedHash: string,
): Promise<CedarLeafOperationResult> {
  let realDir: string;
  try {
    realDir = await fsp.realpath(memoryDir);
  } catch {
    return { status: "gone" };
  }
  if (
    isForbiddenLeafName(realDir, name) ||
    name === CEDAR_MEMORY_INDEX ||
    name.toLowerCase().startsWith("team/")
  ) {
    return { status: "blocked" };
  }
  const check = await verifyNoSymlinkSegments(realDir, name);
  if (!check.ok) return { status: "blocked" };
  const full = check.fullPath;
  try {
    const lstat = await fsp.lstat(full);
    if (lstat.isSymbolicLink() || !lstat.isFile()) return { status: "blocked" };
    const current = await fsp.readFile(full);
    const currentHash = cedarLeafHash(realDir, current);
    if (currentHash !== expectedHash) {
      return { status: "changed", hash: currentHash };
    }
    let droppedIndexLines = "";
    const indexCheck = await verifyNoSymlinkSegments(realDir, CEDAR_MEMORY_INDEX);
    const indexPath = indexCheck.ok ? indexCheck.fullPath : undefined;
    try {
      if (indexPath) {
        const indexStat = await fsp.lstat(indexPath);
        if (indexStat.isFile() && !indexStat.isSymbolicLink()) {
          const indexText = await fsp.readFile(indexPath, "utf8");
          const targetNorm = path.posix.normalize(name).toLowerCase();
          const kept: string[] = [];
          const dropped: string[] = [];
          for (const line of indexText.split(/(?<=\n)/)) {
            const links = [...line.matchAll(/\]\(([^()\n]+?\.md)\)/gi)].filter(
              ([, href]) => path.posix.normalize(href!.trim()).toLowerCase() === targetNorm,
            );
            if (links.length > 0 && links.length === line.split("](").length - 1) {
              dropped.push(line);
            } else {
              kept.push(line);
            }
          }
          if (dropped.length > 0) {
            droppedIndexLines = dropped.join("");
            await writeAtomicFile(
              indexPath,
              Buffer.from(kept.join(""), "utf8"),
              indexStat.mode & 0o777,
            );
          }
        }
      }
    } catch {
      /* MEMORY.md optional */
    }
    const preRemoveCheck = await verifyNoSymlinkSegments(realDir, name);
    if (!preRemoveCheck.ok) return { status: "blocked" };
    await fsp.rm(full);
    removedLeafStash.set(`${realDir}\0${name}`, {
      content: current,
      droppedIndexLines,
    });
    return { status: "ok" };
  } catch (error: any) {
    if (error?.code === "ENOENT") return { status: "gone" };
    return { status: "failed" };
  }
}

export async function restoreCedarLeafInDir(
  memoryDir: string,
  name: string,
): Promise<CedarLeafOperationResult> {
  let realDir: string;
  try {
    realDir = await fsp.realpath(memoryDir);
  } catch {
    return { status: "gone" };
  }
  if (isForbiddenLeafName(realDir, name)) return { status: "blocked" };
  const check = await verifyNoSymlinkSegments(realDir, name);
  if (!check.ok) return { status: "blocked" };
  const key = `${realDir}\0${name}`;
  const stashed = removedLeafStash.get(key);
  if (!stashed) return { status: "gone" };
  const full = check.fullPath;
  try {
    await fsp.mkdir(path.dirname(full), { recursive: true });
    const postMkdirCheck = await verifyNoSymlinkSegments(realDir, name);
    if (!postMkdirCheck.ok) return { status: "blocked" };
    await fsp.writeFile(full, stashed.content, { flag: "wx", mode: 0o644 });
    if (stashed.droppedIndexLines) {
      const indexCheck = await verifyNoSymlinkSegments(realDir, CEDAR_MEMORY_INDEX);
      if (indexCheck.ok) {
        try {
          const currentIndex = await fsp.readFile(indexCheck.fullPath, "utf8");
          const suffix =
            currentIndex && !currentIndex.endsWith("\n") ? "\n" : "";
          await writeAtomicFile(
            indexCheck.fullPath,
            Buffer.from(currentIndex + suffix + stashed.droppedIndexLines, "utf8"),
          );
        } catch {
          /* ignore if index missing */
        }
      }
    }
    removedLeafStash.delete(key);
    return {
      status: "ok",
      text: stashed.content.toString("utf8"),
      hash: cedarLeafHash(realDir, stashed.content),
      editable: isUtf8(stashed.content),
    };
  } catch (error: any) {
    if (error?.code === "EEXIST") return { status: "changed" };
    return { status: "failed" };
  }
}

/* -------------------------------------------------------------------------- */
/* Native IPC Registration (`registerCedarLedgerNative`)                      */
/* -------------------------------------------------------------------------- */

/**
 * Registers the `CedarLedger` EIPC domain (`read`, `readOn`, `wake`, `save`,
 * `draft`, `cancelDraft`, `canDraft`, `discard`) on a `NativeHost`.
 * Exported cleanly for final integration wiring in `native/index.ts`.
 */
export function registerCedarLedgerNative(
  host: NativeHost,
  options: CedarLedgerOptions = {},
): () => void {
  const { ctx } = host;
  let activeDraft: AbortController | undefined;
  const discardedFolders = new Set<string>();
  const scope = sessionAccountScope(ctx, () => {
    activeDraft?.abort();
    activeDraft = undefined;
    discardedFolders.clear();
  });

  const userConfigDir = () =>
    options.userConfigDir?.() ?? path.join(os.homedir(), ".claude");

  const ensureActive = () => {
    scope.sync();
    if (!ctx.account()?.id || ctx.isCurrent?.() === false) {
      throw new Error("This account window has retired.");
    }
  };

  const resolveTrust = async (folder: string): Promise<boolean> => {
    if (options.checkTrusted) {
      return Boolean(await scope.guard(() => Promise.resolve(options.checkTrusted!(folder))));
    }
    if (ctx.localCall) {
      try {
        const trust = (await scope.guard(() =>
          ctx.localCall!("checkWorkspaceTrust", folder),
        )) as { trusted?: boolean } | undefined;
        return trust?.trusted === true;
      } catch {
        return false;
      }
    }
    return false;
  };

  const resolveAllowed = async (folder: string): Promise<boolean> => {
    if (options.isAllowedFolder) {
      return Boolean(await scope.guard(() => Promise.resolve(options.isAllowedFolder!(folder))));
    }
    return true;
  };

  const resolveAllOffLock = (): CedarLedgerLock | undefined => {
    const envFlag = process.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS?.trim();
    if (envFlag && /^(1|true|yes|on)$/i.test(envFlag)) {
      return "off_in_settings";
    }
    const rawSettings = ctx.settings?.() as unknown as Record<string, unknown> | undefined;
    if (rawSettings?.disableClaudeMd === true) {
      return "off_in_settings";
    }
    return undefined;
  };

  host.on("CedarLedger.read", (rawFolder: unknown) =>
    scope.run(async () => {
      ensureActive();
      const folder = folderSchema.parse(rawFolder);
      const allowed = await resolveAllowed(folder);
      const trusted = allowed ? await resolveTrust(folder) : false;
      return readLocalCedarLedger(folder, {
        userConfigDir: userConfigDir(),
        trusted,
        allowed,
        allOffLock: resolveAllOffLock(),
      });
    }),
  );

  host.on(
    "CedarLedger.readOn",
    (rawTarget: unknown, rawFolder: unknown, rawPressed?: unknown) =>
      scope.run(async () => {
        ensureActive();
        const folder = folderSchema.parse(rawFolder);
        const pressed = z.boolean().optional().parse(rawPressed);
        const target = z.record(z.string(), z.unknown()).parse(rawTarget);
        if (options.readRemote) {
          return scope.guard(() => options.readRemote!(target, folder, pressed));
        }
        if (ctx.localCall) {
          try {
            const remote = (await scope.guard(() =>
              ctx.localCall!("officialCedarReadOn", target, folder, pressed),
            )) as CedarLedgerState | undefined;
            if (remote && typeof remote === "object" && typeof remote.status === "string") {
              return remote;
            }
          } catch {
            return refusedState("not_connected");
          }
        }
        return refusedState("not_connected");
      }),
  );

  host.on("CedarLedger.wake", (rawDistro: unknown, rawFolder: unknown) =>
    scope.run(async () => {
      ensureActive();
      z.string().min(1).max(256).parse(rawDistro);
      folderSchema.parse(rawFolder);
    }),
  );

  host.on(
    "CedarLedger.save",
    (
      rawFolder: unknown,
      rawScope: unknown,
      rawName: unknown,
      rawContents: unknown,
      rawExpectedHash: unknown,
    ) =>
      scope.run(async () => {
        ensureActive();
        if (ctx.readOnly) {
          return { status: "denied", state: refusedState("unavailable") };
        }
        const folder = folderSchema.parse(rawFolder);
        const targetScope = scopeSchema.parse(rawScope);
        const name = nameSchema.parse(rawName);
        const contents = contentsSchema.parse(rawContents);
        const expectedHash = hashSchema.parse(rawExpectedHash);
        const allowed = await resolveAllowed(folder);
        const trusted = allowed ? await resolveTrust(folder) : false;
        const result = await saveLocalCedarLedger(
          folder,
          targetScope,
          name,
          contents,
          expectedHash,
          {
            userConfigDir: userConfigDir(),
            trusted,
            allowed,
            allOffLock: resolveAllOffLock(),
          },
        );
        if (result.status === "ok") discardedFolders.delete(folder);
        return result;
      }),
  );

  host.on("CedarLedger.canDraft", (rawFolder: unknown) =>
    scope.run(async () => {
      ensureActive();
      if (ctx.readOnly) return false;
      const folder = folderSchema.parse(rawFolder);
      if (discardedFolders.has(folder)) return false;
      const allowed = await resolveAllowed(folder);
      if (!allowed) return false;
      return resolveTrust(folder);
    }),
  );

  host.on("CedarLedger.draft", (rawFolder: unknown, rawScope: unknown) =>
    scope.run(async (): Promise<CedarLedgerDraftResult> => {
      ensureActive();
      if (ctx.readOnly) return { status: "unavailable" };
      const folder = folderSchema.parse(rawFolder);
      const targetScope = scopeSchema.parse(rawScope);
      const allowed = await resolveAllowed(folder);
      if (!allowed) return { status: "reads_limited" };
      const trusted = await resolveTrust(folder);
      if (!trusted && targetScope !== "user") return { status: "untrusted" };

      activeDraft?.abort();
      const controller = new AbortController();
      activeDraft = controller;
      try {
        if (options.generateDraft) {
          return await scope.guard(() =>
            options.generateDraft!(folder, targetScope, controller.signal),
          );
        }
        return { status: "unavailable" };
      } catch (error: any) {
        if (controller.signal.aborted || error?.name === "AbortError") {
          return { status: "cancelled" };
        }
        return { status: "failed" };
      } finally {
        if (activeDraft === controller) activeDraft = undefined;
      }
    }),
  );

  host.on("CedarLedger.cancelDraft", () => {
    activeDraft?.abort();
    activeDraft = undefined;
  });

  host.on("CedarLedger.discard", (rawFolder: unknown) =>
    scope.run(() => {
      ensureActive();
      const folder = folderSchema.parse(rawFolder);
      discardedFolders.add(folder);
      activeDraft?.abort();
      activeDraft = undefined;
    }),
  );

  return () => {
    activeDraft?.abort();
    activeDraft = undefined;
    discardedFolders.clear();
  };
}

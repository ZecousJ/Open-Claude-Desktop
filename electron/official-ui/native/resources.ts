/** Account-scoped Resources reads. Focus is navigation state, never a folder grant. */
import { lstat, mkdir, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { preference } from "../../../shared/settings-extras";
import type { MentionFile } from "../../../shared/composer-api";
import { mentionSkippedFolders } from "../../engine/composer-files";
import { sameEnvironment } from "../../engine/engine-types";
import {
  projectSearchMaxResults,
  type ProjectSearchOptions,
  type ProjectSearchResult,
} from "../../../shared/project-files";
import type { NativeHost } from "./host";
import { sessionAccountScope } from "./session-account-scope";
import { readNativeSshCommands } from "./slash-commands";
import { listWslDistros, wslWorkspace } from "../../wsl/wsl";
import type { DirectoryListing } from "../../ssh/remote-scripts";
import type { SshHost, SshStatus } from "../../../shared/ssh-api";
import type { WorkspaceTrust } from "../../../shared/workspace-trust-api";
import type { Conversation, EnvironmentRef } from "../../../shared/types";
import { wslEnvironmentInput } from "../../workspace/workspace-fs";
import { checkHostPath } from "../../ssh/remote-workspace";
import { localCodeDirectory, remoteCodeDirectory, resolveLocalCodeDirectory } from "../../workspace/code-additional-folder";

type RemoteEnvironment = Extract<EnvironmentRef, { kind: "ssh" | "wsl" }>;
type Focus = { folder: string; environment?: RemoteEnvironment };

const sshConnected = ({ state }: SshStatus) =>
  state === "ready" || state === "installing" || state === "starting";

const relativePath = (value: unknown): value is string => typeof value === "string" &&
  value.length > 0 && value.length <= 4096 && !/[\0\r\n]/.test(value) &&
  !path.isAbsolute(value) && !/^[A-Za-z]:/.test(value) &&
  !value.split(/[\\/]/).some((part) => part === ".." || part === "." || !part);
const text = (value: unknown, max: number) => {
  if (typeof value !== "string" || value.length > max || value.includes("\0"))
    throw Error("Invalid file search query.");
  return value;
};

export function registerResources(host: NativeHost) {
  const { ctx } = host;
  type WindowFocus = {
    draft?: Focus;
    sessionId?: string;
    sessionMode?: "code" | "cowork";
    revision: number;
    listingVersion: number;
    lastListing?: { paths: string; version: string };
    files: Map<string, string>;
  };
  const defaultFocusKey: object = {};
  const focusByWindow = new Map<object, WindowFocus>();
  const callerKey = (): object =>
    (host.caller as { webContents?: object } | undefined)?.webContents ??
    host.caller ??
    (host.window as { webContents?: object } | undefined)?.webContents ??
    host.window ??
    defaultFocusKey;
  const stateFor = (key: object = callerKey()): WindowFocus => {
    let entry = focusByWindow.get(key);
    if (!entry) {
      entry = { revision: 0, listingVersion: 0, files: new Map() };
      focusByWindow.set(key, entry);
    }
    return entry;
  };
  const changed = (entry: WindowFocus) => {
    entry.files.clear();
    entry.lastListing = undefined;
    entry.revision++;
  };
  const reset = () => {
    for (const entry of focusByWindow.values()) {
      entry.draft = undefined;
      entry.sessionId = undefined;
      entry.sessionMode = undefined;
      changed(entry);
    }
    focusByWindow.clear();
  };
  const scope = sessionAccountScope(ctx, reset);
  const current = () => {
    if (ctx.readOnly || !scope.sync().owner || ctx.isCurrent?.() === false)
      throw Error("The file resource account is no longer active.");
  };
  const on = (name: string, fn: (...args: any[]) => unknown) =>
    host.on(name, (...args) => scope.run(async () => { current(); return fn(...args); }));
  const resolveSsh = (target: unknown) => scope.guard(() =>
    ctx.localCall!("officialSshTarget", target)) as Promise<{ kind: "ssh"; hostId: string }>;
  const sshState = (hostId: string, connect = false) => scope.guard(() =>
    ctx.localCall!(connect ? "sshConnect" : "sshStatus", hostId)) as Promise<SshStatus>;
  const snapshot = () => {
    current();
    const entry = stateFor();
    const version = entry.revision;
    const check = () => {
      current();
      if (entry.revision !== version) throw Error("The focused folder changed during this read. Retry.");
    };
    return {
      entry,
      draft: entry.draft,
      sessionId: entry.sessionId,
      sessionMode: entry.sessionMode,
      check,
    };
  };
  const read = async <T>(check: () => void, fn: () => Promise<T>) => {
    check();
    const result = await scope.guard(fn);
    check();
    return result;
  };
  const sameOwner = (c: Conversation) =>
    !c.sessionAuthors ||
    (c.sessionAuthors.ownerAccountUuid === ctx.account()?.id &&
      c.sessionAuthors.viewerAccountUuid === ctx.account()?.id);
  const owned = (c: Conversation, id: string) =>
    c.id === id &&
    c.mode === "code" &&
    !c.cloudHosted &&
    !c.cloudEnvironmentId &&
    sameOwner(c);
  const ownedFocusConversation = (c: Conversation, id: string) =>
    c.id === id &&
    (c.mode === "code" || c.mode === "cowork") &&
    !c.cloudHosted &&
    !c.cloudEnvironmentId &&
    sameOwner(c);
  const focused = async (s: ReturnType<typeof snapshot>): Promise<Focus | undefined> => {
    const id = s.sessionId;
    if (!id) return s.draft;
    if (!ctx.localLoadConversation) return;
    const c = await read(s.check, () => ctx.localLoadConversation!(id));
    if (!c || !ownedFocusConversation(c, id) || c.environment?.kind === "space") return;
    const folder = c.worktree?.state === "deleted" ? c.worktree.origin : c.cwd;
    if (!folder) return c.mode === "cowork" ? s.draft : undefined;
    const environment = c.environment?.kind === "local" ? undefined : c.environment;
    return { folder, environment };
  };
  const localTarget = async (s: ReturnType<typeof snapshot>, folder: string) => {
    if (s.sessionId && s.sessionMode !== "cowork") return s.sessionId;
    if (!ctx.localListConversations || !ctx.localLoadConversation || !ctx.localCall)
      throw Error("Local project file reads are unavailable.");
    const rows = await read(s.check, () => ctx.localListConversations!());
    const candidate = rows.find(c => c.cwd === folder && (c.environment?.kind ?? "local") === "local" && owned(c, c.id));
    if (!candidate) return { cwd: folder };
    const c = await read(s.check, () => ctx.localLoadConversation!(candidate.id));
    if (!c || !owned(c, candidate.id) || c.cwd !== folder || (c.environment?.kind ?? "local") !== "local")
      throw Error("The project no longer belongs to this local session.");
    return c.id;
  };
  const versioned = (entry: WindowFocus, paths: string) => {
    if (entry.lastListing?.paths !== paths)
      entry.lastListing = { paths, version: String(++entry.listingVersion) };
    return entry.lastListing;
  };
  const listing = async () => {
    const s = snapshot();
    const focus = await focused(s);
    if (!focus) return null;
    const { folder, environment } = focus;
    if (environment) {
      const entries = await read(s.check, () => ctx.localCall!("officialSessionFile", {
        operation: "index", cwd: folder, environment, path: "",
      })) as MentionFile[];
      return versioned(s.entry, entries.filter(entry => relativePath(entry.path))
        .map(entry => entry.path + (entry.kind === "folder" ? "/" : "")).sort().join("\n"));
    }
    const target = await localTarget(s, folder);
    const queue = [""]; const found: string[] = []; const seen = new Set<string>();
    let bytes = 0;
    for (let i = 0; i < queue.length; i++) {
      if (i >= 2000) throw Error("Project index exceeds the folder limit; no partial index was returned.");
      const parent = queue[i];
      const result = await read(s.check, () => ctx.localCall!("listProjectFolder", target, parent)) as any;
      if (!result || !Array.isArray(result.entries) || typeof result.truncated !== "boolean")
        throw Error("Invalid project folder response.");
      if (result.truncated) throw Error("Project folder listing is truncated; no partial index was returned.");
      for (const entry of result.entries) {
        if (!relativePath(entry?.path) || !["file", "folder"].includes(entry.kind) ||
          entry.path.includes("\\") || path.posix.dirname(entry.path) !== (parent || ".") || seen.has(entry.path))
          throw Error("Invalid project entry path.");
        if (entry.kind === "folder" && mentionSkippedFolders.includes(path.posix.basename(entry.path)))
          continue;
        seen.add(entry.path);
        if (seen.size > 20000 || entry.path.split("/").length > 32)
          throw Error("Project index exceeds its safe limit; no partial index was returned.");
        bytes += Buffer.byteLength(entry.path) + 2;
        if (bytes > 4 * 1024 * 1024) throw Error("Project index is too large.");
        found.push(entry.path + (entry.kind === "folder" ? "/" : ""));
        if (entry.kind === "folder" && !entry.symlink) queue.push(entry.path);
      }
    }
    found.sort();
    const paths = found.join("\n");
    if (Buffer.byteLength(paths) > 4 * 1024 * 1024) throw Error("Project index is too large.");
    s.check();
    return versioned(s.entry, paths);
  };
  on("FileSystem.browseFolder", async (title?: string, _restrictToHomeDir?: boolean, _coworkMount?: boolean, wslDistro?: string) => {
    const caller = host.caller;
    const folder = await scope.guard(() => ctx.localCall!("chooseFolder", title, wslDistro ?? undefined));
    if (typeof folder === "string" && !wslDistro) host.recordFolderSelection(caller, [folder]);
    return folder;
  });
  on("FileSystem.getSystemPath", async () => {
    const s = snapshot();
    const environment = (await focused(s))?.environment;
    if (environment?.kind === "wsl")
      return read(s.check, () => wslWorkspace(environment.distro).homeDirectory());
    return os.homedir();
  });
  on("FileSystem.browseFile", async (title: unknown, rawFolder?: unknown) => {
    const caller = host.caller;
    if (!caller) throw Error("Choose a file in this account window.");
    const { dialog } = await import("electron");
    const folder = rawFolder === undefined
      ? undefined
      : resolveLocalCodeDirectory(localCodeDirectory.parse(rawFolder));
    const result = await scope.guard(() => dialog.showOpenDialog(caller, {
      title: text(title, 200),
      properties: ["openFile"],
      ...(folder && { defaultPath: folder }),
    }));
    if (result.canceled || result.filePaths.length !== 1) return null;
    const file = await scope.guard(() => realpath(result.filePaths[0]));
    if (!localCodeDirectory.safeParse(file).success ||
        !(await scope.guard(() => stat(file))).isFile()) return null;
    const parent = path.dirname(file);
    const relative = folder && path.relative(folder, file);
    const relPath = relative && relative !== ".." &&
      !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)
      ? relative : undefined;
    current();
    host.recordFolderSelection(caller, [parent]);
    return { folder: parent, name: path.basename(file), ...(relPath && { relPath }) };
  });
  on("FileSystem.listDirectory", async (raw: unknown) => {
    const unavailable = { directories: [], error: "Couldn't open that folder. Check the path and try again." };
    const s = snapshot();
    try {
      const focus = await focused(s);
      if (focus?.environment?.kind === "wsl") {
        const folder = remoteCodeDirectory.parse(raw);
        const workspace = wslWorkspace(focus.environment.distro);
        const listing = await read(s.check, () => workspace.listDirectory(folder));
        return {
          resolvedPath: listing.path,
          directories: listing.entries.filter(entry => entry.kind === "folder").map(entry => entry.name),
        };
      }
      if (focus?.environment) return unavailable;
      const folder = localCodeDirectory.parse(raw);
      const resolvedPath = resolveLocalCodeDirectory(folder);
      const entries = await read(s.check, () => readdir(resolvedPath, { withFileTypes: true }));
      return {
        resolvedPath,
        directories: entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort(),
      };
    } catch {
      current();
      return unavailable;
    }
  });
  on("LocalSessions.listWslDistros", () => scope.guard(listWslDistros));
  on("LocalSessions.canStartWslSession", async (distro: unknown) =>
    typeof distro === "string" && (await scope.guard(listWslDistros)).some(
      ({ name, version }) => version === 2 && name.toLowerCase() === distro.toLowerCase(),
    ));
  on("LocalSessions.checkRemoteTargetTrust", (target: unknown, cwd: unknown) =>
    scope.guard(() => ctx.localCall!("officialWslTrust", target, cwd)));
  on("LocalSessions.saveRemoteTargetTrust", async (target: unknown, cwd: unknown) => {
    if (target && typeof target === "object" && "kind" in target && target.kind === "ssh") {
      const place = await resolveSsh(target);
      const state = await sshState(place.hostId, true);
      if (!sshConnected(state)) throw Error("Connect to the SSH host before trusting the folder.");
      await scope.guard(() => ctx.localCall!("sshChooseFolder", place.hostId, cwd));
      await scope.guard(() => ctx.localCall!("saveWorkspaceTrust", cwd, place));
      return;
    }
    await scope.guard(() => ctx.localCall!("officialWslTrust", target, cwd, true));
  });
  on("LocalSessions.getSSHConfigs", async () => {
    const { hosts } = await scope.guard(() => ctx.localCall!("sshListHosts")) as { hosts: SshHost[] };
    return hosts.map(host => ({
      id: host.id, name: host.label, sshHost: host.destination,
      sshPort: host.port, sshIdentityFile: host.identityFile, remoteCwd: host.defaultFolder,
      source: "desktop",
    }));
  });
  on("LocalSessions.getSSHDraftCommandNames", async (hostId: unknown, cwd?: unknown) => {
    if (typeof hostId !== "string") return null;
    const list = await readNativeSshCommands((name, ...args) =>
      scope.guard(() => ctx.localCall!(name, ...args)),
    { kind: "draft", hostId, cwd: typeof cwd === "string" ? cwd : undefined });
    return list?.commands.map(({ name, description }) => ({ name, description })) ?? null;
  });
  on("LocalSessions.setSSHConfigs", (configs: unknown) =>
    scope.guard(() => ctx.localCall!("officialSetSshConfigs", configs)));
  const testSSHConnection = async (target: unknown, interactive: boolean) => {
    try {
      const draft = z.object({
        id: z.string().optional(),
        sshHost: z.string(),
        sshPort: z.number().optional(),
        sshIdentityFile: z.string().optional(),
      }).parse(target);
      const result = z.object({
        ok: z.boolean(),
        code: z.string().optional(),
        error: z.string().optional(),
        details: z.string().optional(),
      }).parse(await scope.guard(() => ctx.localCall!("sshTestHost", {
        id: draft.id,
        destination: draft.sshHost,
        port: draft.sshPort,
        identityFile: draft.sshIdentityFile,
      }, interactive)));
      return result.ok ? { valid: true } : {
        valid: false,
        error: result.error ?? "SSH host is not connected.",
        ...(!interactive && result.code === "auth-failed" ? {
          failureReason: /Host key verification failed/i.test(result.details ?? "")
            ? "hostkey_confirm_needed" : "auth_sign_in_needed",
        } : {}),
        ...(result.details ? { diagnostic: result.details } : {}),
      };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
  on("LocalSessions.testSSHConnection", (target: unknown) => testSSHConnection(target, true));
  on("LocalSessions.probeSSHConnection", (target: unknown) => testSSHConnection(target, false));
  on("LocalSessions.listSSHDirectory", async (target: unknown, folder?: string, options?: { automatic?: boolean }) => {
    try {
      const { hostId } = await resolveSsh(target);
      const state = await sshState(hostId, options?.automatic !== true);
      if (!sshConnected(state)) return { entries: [], error: "SSH host is not connected.", notConnected: true };
      const listing = await scope.guard(() => ctx.localCall!("sshListDirectory", hostId, folder)) as DirectoryListing;
      return {
        resolvedPath: listing.path,
        entries: listing.entries.map(entry => ({
          name: entry.name, path: path.posix.join(listing.path, entry.name), isDirectory: entry.kind === "folder",
        })),
      };
    } catch (error) {
      return { entries: [], error: error instanceof Error ? error.message : String(error) };
    }
  });
  on("LocalSessions.checkRemoteTrust", async (target: unknown, folder: string) => {
    const place = await resolveSsh(target);
    const trust = await scope.guard(() => ctx.localCall!("checkWorkspaceTrust", folder, place, false)) as WorkspaceTrust;
    if (trust.trusted && folder)
      await scope.guard(() => ctx.localCall!("sshChooseFolder", place.hostId, folder));
    return trust;
  });
  on("LocalSessions.resolveSSHSettings", async (target: unknown, folder?: unknown, options?: unknown) => {
    const { hostId } = await resolveSsh(target);
    return scope.guard(() => ctx.localCall!("officialResolveSshSettings", hostId, folder, options));
  });
  on("FileSystem.browseFolders", async (title?: string) => {
    const caller = host.caller;
    const folders = await scope.guard(() => ctx.localCall!("chooseFolders", title));
    if (Array.isArray(folders) && folders.every(folder => typeof folder === "string"))
      host.recordFolderSelection(caller, folders);
    return folders;
  });
  const isInsideReal = (rootDir: string, candidate: string) => {
    const rel = path.relative(rootDir, candidate);
    return (
      rel === "" ||
      (!rel.startsWith(".." + path.sep) && rel !== ".." && !path.isAbsolute(rel))
    );
  };
  const collectAuthorizedRoots = async (
    s: ReturnType<typeof snapshot>,
    rawSessionId: unknown,
    includeAutoMemory: boolean,
  ) => {
    const candidates = new Set<string>();
    if (
      typeof rawSessionId === "string" &&
      rawSessionId.startsWith("local_") &&
      ctx.localLoadConversation
    ) {
      const id = rawSessionId.slice(6);
      const c = await read(s.check, () => ctx.localLoadConversation!(id));
      if (
        c &&
        ownedFocusConversation(c, id) &&
        (c.environment?.kind ?? "local") === "local" &&
        !c.linkedToComputer &&
        !c.chatDeviceBinding
      ) {
        if (c.cwd && path.isAbsolute(c.cwd)) candidates.add(c.cwd);
        if (
          c.worktree?.state !== "deleted" &&
          c.worktree?.path &&
          path.isAbsolute(c.worktree.path)
        ) {
          candidates.add(c.worktree.path);
        }
        for (const extra of c.additionalFolders ?? []) {
          if (typeof extra === "string" && path.isAbsolute(extra)) {
            candidates.add(extra);
          }
        }
      }
    }
    const settingsObj = ctx.settings() as unknown as Record<string, unknown>;
    const prefTrusted = preference(
      ctx.settings(),
      "localAgentModeTrustedFolders" as any,
    );
    for (const list of [
      prefTrusted,
      settingsObj.localAgentModeTrustedFolders,
      settingsObj.coworkTrustedFolders,
    ]) {
      if (Array.isArray(list)) {
        for (const item of list) {
          if (typeof item === "string" && path.isAbsolute(item)) {
            candidates.add(item);
          }
        }
      }
    }
    if (includeAutoMemory) {
      candidates.add(path.join(os.homedir(), ".claude", "projects"));
      const stateDir = ctx.stateDirectory?.();
      if (stateDir && path.isAbsolute(stateDir)) {
        candidates.add(path.join(stateDir, "projects"));
        candidates.add(path.join(stateDir, "cowork-memory"));
        candidates.add(path.join(stateDir, "cowork-memory-spaces"));
      }
    }
    const resolvedRoots: string[] = [];
    for (const candidate of candidates) {
      try {
        const real = await read(s.check, () => realpath(candidate));
        resolvedRoots.push(real);
      } catch {
        if (includeAutoMemory) {
          resolvedRoots.push(path.resolve(candidate));
        }
      }
    }
    return resolvedRoots;
  };
  const isFolderAuthorized = async (
    s: ReturnType<typeof snapshot>,
    rawFolder: string,
    realFolder: string,
    roots: readonly string[],
  ) => {
    if (roots.some((root) => isInsideReal(root, realFolder))) return true;
    const caller = host.caller ?? host.window;
    if (
      host.hasFolderSelection(caller, rawFolder) ||
      host.hasFolderSelection(caller, realFolder)
    )
      return true;
    if (ctx.localCall) {
      try {
        const access = (await read(s.check, () =>
          ctx.localCall!("coworkFolderAccess", realFolder),
        )) as { state?: string } | null;
        if (access?.state === "trusted") return true;
      } catch {}
    }
    return false;
  };
  on(
    "FileSystem.listFilesInFolder",
    async (rawSessionId: unknown, rawFolderPath: unknown) => {
      if (
        typeof rawFolderPath !== "string" ||
        !path.isAbsolute(rawFolderPath) ||
        rawFolderPath.length > 4096 ||
        rawFolderPath.includes("\0")
      )
        return [];
      const s = snapshot();
      let realFolder: string;
      try {
        realFolder = await read(s.check, () => realpath(rawFolderPath));
        const info = await read(s.check, () => stat(realFolder));
        if (!info.isDirectory()) return [];
      } catch {
        current();
        return [];
      }
      const roots = await collectAuthorizedRoots(s, rawSessionId, false);
      if (!(await isFolderAuthorized(s, rawFolderPath, realFolder, roots)))
        return [];
      try {
        const entries = await read(s.check, () =>
          readdir(realFolder, { withFileTypes: true }),
        );
        const out: { name: string; path: string; isDirectory: boolean }[] = [];
        for (const entry of entries) {
          if (entry.name === ".DS_Store") continue;
          if (out.length >= 5000) break;
          let isDirectory = entry.isDirectory();
          if (entry.isSymbolicLink()) {
            try {
              const targetReal = await read(s.check, () =>
                realpath(path.join(realFolder, entry.name)),
              );
              if (isInsideReal(realFolder, targetReal)) {
                isDirectory = (
                  await read(s.check, () => stat(targetReal))
                ).isDirectory();
              } else {
                continue;
              }
            } catch {
              continue;
            }
          }
          out.push({
            name: entry.name,
            path: path.join(rawFolderPath, entry.name),
            isDirectory,
          });
        }
        out.sort((a, b) =>
          a.isDirectory === b.isDirectory
            ? a.name.localeCompare(b.name)
            : a.isDirectory
              ? -1
              : 1,
        );
        return out;
      } catch {
        current();
        return [];
      }
    },
  );
  on(
    "FileSystem.writeLocalFile",
    async (
      rawSessionId: unknown,
      rawEncodedPath: unknown,
      rawContent: unknown,
    ) => {
      if (
        typeof rawSessionId !== "string" ||
        !/^local_[A-Za-z0-9_.-]{1,500}$/.test(rawSessionId)
      )
        throw Error("Choose an active local session before saving files.");
      if (typeof rawEncodedPath !== "string" || rawEncodedPath.length > 8192)
        throw Error("Invalid file path.");
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawEncodedPath);
      } catch {
        throw Error("Invalid encoded file path.");
      }
      if (
        !path.isAbsolute(decodedPath) ||
        decodedPath.length > 4096 ||
        decodedPath.includes("\0")
      )
        throw Error("File path must be an absolute local path.");
      if (
        typeof rawContent !== "string" ||
        Buffer.byteLength(rawContent, "utf8") > 2 * 1024 * 1024
      )
        throw Error("File content exceeds the 2 MiB editor limit.");
      const normalized = path.resolve(decodedPath);
      const parts = normalized.split(path.sep);
      const lowerExt = path.extname(normalized).toLowerCase();
      if (
        parts.some((segment) =>
          [".git", ".husky", ".githooks", ".lefthook"].includes(
            segment.toLowerCase(),
          ),
        ) ||
        path.basename(normalized).toLowerCase() === "package.json" ||
        [
          ".exe",
          ".dll",
          ".so",
          ".dylib",
          ".app",
          ".bat",
          ".cmd",
          ".com",
          ".msi",
          ".scr",
          ".vbs",
          ".ps1",
          ".sh",
          ".zsh",
          ".bash",
          ".command",
          ".pkg",
          ".dmg",
          ".bin",
          ".wasm",
          ".node",
        ].includes(lowerExt)
      )
        throw Error("Writing protected repository configuration files is denied.");
      const s = snapshot();
      const roots = await collectAuthorizedRoots(s, rawSessionId, true);
      let existingAncestor = normalized;
      const missingSegments: string[] = [];
      let realAncestor: string | undefined;
      while (true) {
        try {
          const lst = await read(s.check, () => lstat(existingAncestor));
          if (lst.isSymbolicLink())
            throw Error("Writing through symbolic links is denied.");
          realAncestor = await read(s.check, () => realpath(existingAncestor));
          break;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
          const parent = path.dirname(existingAncestor);
          if (parent === existingAncestor)
            throw Error("Target path has no existing parent directory.");
          missingSegments.unshift(path.basename(existingAncestor));
          existingAncestor = parent;
        }
      }
      const prospectiveTarget = path.join(realAncestor!, ...missingSegments);
      const inAuthorizedRoot =
        roots.some(
          (root) =>
            isInsideReal(root, prospectiveTarget) && prospectiveTarget !== root,
        ) ||
        (await isFolderAuthorized(
          s,
          path.dirname(normalized),
          path.dirname(prospectiveTarget),
          [],
        ));
      if (!inAuthorizedRoot)
        throw Error("File path is outside authorized workspace folders.");
      if (missingSegments.length === 0) {
        const info = await read(s.check, () => lstat(prospectiveTarget));
        if (info.isSymbolicLink() || !info.isFile())
          throw Error("Target path is not a regular local file.");
      } else {
        await read(s.check, () =>
          mkdir(path.dirname(prospectiveTarget), { recursive: true }),
        );
      }
      const tempPath = `${prospectiveTarget}.${randomUUID()}.tmp`;
      try {
        await read(s.check, () => writeFile(tempPath, rawContent, "utf8"));
        await read(s.check, () => rename(tempPath, prospectiveTarget));
      } finally {
        await rm(tempPath, { force: true }).catch(() => {});
      }
      return true;
    },
  );
  const setDraft = (focus: Focus | undefined) => {
    const entry = stateFor();
    const clearedSession = focus !== undefined && entry.sessionId !== undefined;
    if (focus !== undefined) {
      entry.sessionId = undefined;
      entry.sessionMode = undefined;
    }
    if (
      !clearedSession &&
      entry.draft?.folder === focus?.folder &&
      sameEnvironment(entry.draft?.environment, focus?.environment)
    )
      return;
    entry.draft = focus;
    changed(entry);
  };
  on("Resources.setFocusedCwd", (folder: unknown) => {
    if (folder !== null && (typeof folder !== "string" || !path.isAbsolute(folder) || folder.length > 4096 || /[\0\r\n]/.test(folder)))
      throw Error("Invalid focused folder.");
    setDraft(folder ? { folder } : undefined);
  });
  on("Resources.setFocusedSshTarget", (folder: unknown, hostId: unknown) => {
    setDraft(folder === null || hostId === null ? undefined : {
      folder: checkHostPath(folder),
      environment: { kind: "ssh", hostId: z.string().regex(/^[A-Za-z0-9_.:-]{1,200}$/).parse(hostId) },
    });
  });
  on("Resources.setFocusedRemoteTarget", (folder: unknown, target: unknown) => {
    setDraft(folder === null || target === null ? undefined : {
      folder: checkHostPath(folder), environment: wslEnvironmentInput.parse(target),
    });
  });
  on("LocalSessions.listRemoteDirectory", async (target: unknown, folder: unknown, directory: unknown) => {
    try {
      const environment = wslEnvironmentInput.parse(target);
      const answer = await scope.guard(() => ctx.localCall!("officialSessionFile", {
        operation: "list", cwd: folder, path: directory, environment,
      })) as { status: string; entries?: unknown[]; resolvedPath?: string };
      if (answer.status !== "ok") return { entries: [], error: answer.status };
      return { entries: answer.entries, resolvedPath: answer.resolvedPath };
    } catch (error) {
      return { entries: [], error: error instanceof Error ? error.message : String(error) };
    }
  });
  on("Resources.fetchMentionOptions", async (query: unknown, filter?: string) => {
    const q = text(query, 300); const s = snapshot();
    if (filter && filter !== "files") throw Error("This mention resource category is unavailable.");
    const focus = await focused(s);
    if (!focus) return [];
    const { folder, environment } = focus;
    const result = await read(s.check, () => environment
      ? ctx.localCall!("officialSessionFile", { operation: "mention", cwd: folder, environment, path: q })
      : ctx.call("mentionFiles", { folder }, q)) as MentionFile[];
    if (!Array.isArray(result) || result.length > 50 || result.some(f => !relativePath(f?.path) || !["file", "folder"].includes(f.kind)))
      throw Error("Invalid mention file response.");
    return result.map(file => {
      const paths = environment ? path.posix : path;
      const id = `file-${paths.join(folder, file.path)}`;
      if (s.entry.files.size >= 2000) s.entry.files.clear();
      s.entry.files.set(id, paths.basename(file.path));
      return { id, label: file.path, icon: file.kind === "folder" ? "directory" : "file", category: "Files",
        metadata: JSON.stringify({ path: file.path, isDirectory: file.kind === "folder" }) };
    });
  });
  on("Resources.handleMentionSelect", (id: string) => {
    const known = stateFor().files.get(id);
    if (!known) throw Error("This file suggestion expired. Search again.");
    return { chipText: known };
  });
  on("Resources.getProjectFileList", async () => (await listing())?.paths ?? null);
  on("Resources.getProjectFileListIfChanged", async (known?: string) => {
    if (known !== undefined) text(known, 4096);
    const result = await listing();
    return result && known !== undefined && result.version === known
      ? { version: result.version, paths: null }
      : result;
  });
  const search = async (
    query: unknown,
    maxResults: number,
    options?: Pick<ProjectSearchOptions, "matchCase" | "wholeWord" | "regexp">,
    explicitSessionId?: string,
  ) => {
    const q = text(query, 1000);
    if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > projectSearchMaxResults)
      throw Error("Invalid content search result limit.");
    const s = snapshot();
    let focus: Focus | undefined;
    if (explicitSessionId !== undefined) {
      if (explicitSessionId.startsWith("local_") && ctx.localLoadConversation) {
        const id = explicitSessionId.slice(6);
        const c = await read(s.check, () => ctx.localLoadConversation!(id));
        if (c && ownedFocusConversation(c, id) && c.environment?.kind !== "space") {
          const folder = c.worktree?.state === "deleted" ? c.worktree.origin : c.cwd;
          if (folder) {
            focus = {
              folder,
              environment: c.environment?.kind === "local" ? undefined : c.environment,
            };
          }
        }
      }
      if (!focus) focus = await focused(s);
    } else {
      focus = await focused(s);
    }
    if (!focus || focus.environment?.kind === "ssh")
      return { matches: [], patternRefused: false };
    const { folder, environment } = focus;
    const target = environment ? { cwd: folder, environment } : await localTarget(s, folder);
    const result = await read(s.check, () => ctx.localCall!("searchProjectFiles", target, q, {
      ...options, strict: true, maxResults, filesPane: true,
    })) as ProjectSearchResult;
    if (!result || !Array.isArray(result.matches) || result.matches.length > maxResults || typeof result.truncated !== "boolean")
      throw Error("Invalid content search response.");
    if (result.truncated && result.matches.length < maxResults)
      throw Error("Content search was truncated. Narrow the query and retry.");
    const matches = result.matches.map((m) => {
      if (!relativePath(m?.path) || !Number.isInteger(m.line) || m.line < 1 || typeof m.preview !== "string" ||
          m.preview.length > 1000 || m.column === undefined || !Number.isInteger(m.column) || m.column < 1)
        throw Error("Invalid content search match.");
      return { relativePath: m.path, absPath: (environment ? path.posix : path).join(folder, m.path), line: m.line,
        column: m.column, preview: m.preview, ...(m.previewMatches ? { previewMatches: m.previewMatches } : {}) };
    });
    return { matches, patternRefused: result.patternRefused === true };
  };
  on("Resources.searchFileContents", async (query: unknown, maxResults = 200) =>
    (await search(query, maxResults)).matches,
  );
  on("Resources.searchFileContentsWithOptions", (raw: unknown) => {
    const input = z.object({
      query: z.string().max(1000),
      maxResults: z.number().int().min(1).max(projectSearchMaxResults).default(200),
      options: z.object({
        matchCase: z.boolean().optional(),
        wholeWord: z.boolean().optional(),
        regexp: z.boolean().optional(),
      }).strict().optional(),
    }).strict().parse(raw);
    return search(input.query, input.maxResults, input.options);
  });
  on("Resources.searchContents", (raw: unknown) => {
    const input = z.object({
      query: z.string().max(1000),
      sessionId: z.string().max(512).optional(),
      maxResults: z.number().int().min(1).max(projectSearchMaxResults).default(200),
      options: z.object({
        matchCase: z.boolean().optional(),
        wholeWord: z.boolean().optional(),
        regexp: z.boolean().optional(),
      }).strict().optional(),
    }).strict().parse(raw);
    return search(input.query, input.maxResults, input.options, input.sessionId);
  });
  const setFocusedSession = (
    id?: string | null,
    mode: "code" | "cowork" = "code",
  ) => {
    scope.sync();
    const entry = stateFor();
    const next =
      typeof id === "string" && id.startsWith("local_")
        ? id.slice(6)
        : undefined;
    const nextMode = next ? mode : undefined;
    if (entry.sessionId === next && entry.sessionMode === nextMode) return;
    entry.sessionId = next;
    entry.sessionMode = nextMode;
    changed(entry);
  };
  host.on("LocalAgentModeSessions.setFocusedSession", (id?: unknown) => {
    setFocusedSession(
      typeof id === "string" || id === null ? id : undefined,
      "cowork",
    );
  });
  return (id?: string | null) => setFocusedSession(id, "code");
}

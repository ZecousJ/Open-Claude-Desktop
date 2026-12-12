import fs from "node:fs";
import path from "node:path";

const DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD";
const BATCH_EXT_RE = /\.(?:cmd|bat)$/i;
const EXECUTABLE_EXT_RE = /\.(?:exe|com|cmd|bat)$/i;
const CMD_SHIM_RE = /node_modules[\\/]\.bin[\\/][^\\/]+\.(?:cmd|bat)$/i;
const CMD_META_CHARS_RE = /([()\][%!^"`<>&|;, *?])/g;
const BATCH_CONTROL_CHARS_RE = /[\0\r\n]/;

export interface PreparedSpawn {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  cwd?: string;
  windowsHide: true;
  shell: false;
  windowsVerbatimArguments?: boolean;
}

export function mergeSpawnEnv(
  base: NodeJS.ProcessEnv,
  override?: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  if (platform !== "win32") {
    return override ? { ...base, ...override } : { ...base };
  }
  const result: NodeJS.ProcessEnv = {};
  const canonical = new Map<string, string>();
  const apply = (source?: Record<string, string | undefined>) => {
    if (!source) return;
    for (const [key, value] of Object.entries(source)) {
      const lower = key.toLowerCase();
      if (value === undefined) {
        const existing = canonical.get(lower);
        if (existing) {
          delete result[existing];
          canonical.delete(lower);
        }
        continue;
      }
      if (lower === "path") {
        const existing = canonical.get("path");
        if (existing && existing !== "Path") delete result[existing];
        canonical.set("path", "Path");
        result.Path = value;
      } else {
        const target = canonical.get(lower) ?? key;
        canonical.set(lower, target);
        result[target] = value;
      }
    }
  };
  apply(base);
  apply(override);
  return result;
}

export function deleteSpawnEnvKey(
  env: NodeJS.ProcessEnv,
  key: string,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== "win32") {
    delete env[key];
    return;
  }
  const target = key.toLowerCase();
  for (const existing of Object.keys(env)) {
    if (existing.toLowerCase() === target) delete env[existing];
  }
}

export function setSpawnEnvKey(
  env: NodeJS.ProcessEnv,
  key: string,
  value: string,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform === "win32") deleteSpawnEnvKey(env, key, "win32");
  env[key.toLowerCase() === "path" && platform === "win32" ? "Path" : key] = value;
}

function getEnvCaseInsensitive(
  env: NodeJS.ProcessEnv,
  key: string,
): string | undefined {
  const target = key.toLowerCase();
  for (const [name, value] of Object.entries(env)) {
    if (name.toLowerCase() === target && typeof value === "string") return value;
  }
  return undefined;
}

function isRegularFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function joinWin32OrPosix(dir: string, entry: string): string {
  if (dir.startsWith("/") && !dir.includes("\\") && !entry.includes("\\")) {
    return path.posix.join(dir, entry);
  }
  return path.win32.join(dir, entry);
}

function hasPathSeparator(command: string): boolean {
  return /[\\/]/.test(command) || /^[A-Za-z]:/.test(command);
}

function parsePathExtensions(raw: string | undefined): string[] {
  const source = raw && raw.trim() ? raw : DEFAULT_PATHEXT;
  const seen = new Set<string>();
  const extensions: string[] = [];
  for (const token of source.split(";")) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const normalized = trimmed.startsWith(".") ? trimmed : `.${trimmed}`;
    for (const variant of [normalized.toLowerCase(), normalized, normalized.toUpperCase()]) {
      if (!seen.has(variant)) {
        seen.add(variant);
        extensions.push(variant);
      }
    }
  }
  return extensions;
}

function probeExecutable(basePath: string, extensions: readonly string[]): string | undefined {
  const lower = basePath.toLowerCase();
  const hasKnownExecExt =
    EXECUTABLE_EXT_RE.test(lower) ||
    extensions.some((ext) => lower.endsWith(ext.toLowerCase()));
  if (hasKnownExecExt && isRegularFile(basePath)) return basePath;
  for (const ext of extensions) {
    const candidate = `${basePath}${ext}`;
    if (isRegularFile(candidate)) return candidate;
  }
  const explicitExt = path.win32.extname(basePath);
  if (explicitExt && isRegularFile(basePath)) return basePath;
  return undefined;
}

export function resolveWin32Command(
  command: string,
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
  } = {},
): string | undefined {
  const trimmed = command.trim();
  if (!trimmed) return undefined;
  const env = options.env ?? process.env;
  const extensions = parsePathExtensions(getEnvCaseInsensitive(env, "PATHEXT"));

  if (hasPathSeparator(trimmed)) {
    const isAbsolute =
      path.win32.isAbsolute(trimmed) ||
      (trimmed.startsWith("/") && !trimmed.includes("\\"));
    const basePath =
      !isAbsolute && options.cwd
        ? joinWin32OrPosix(options.cwd, trimmed)
        : trimmed;
    return probeExecutable(basePath, extensions);
  }

  const searchDirs: string[] = [];
  if (options.cwd) searchDirs.push(options.cwd);
  const pathValue = getEnvCaseInsensitive(env, "Path") ?? "";
  for (const rawDir of pathValue.split(";")) {
    const cleaned = rawDir.trim().replace(/^"+|"+$/g, "");
    if (cleaned) searchDirs.push(cleaned);
  }

  for (const dir of searchDirs) {
    const found = probeExecutable(joinWin32OrPosix(dir, trimmed), extensions);
    if (found) return found;
  }
  return undefined;
}

function escapeWin32BatchCommand(commandPath: string): string {
  const normalized =
    commandPath.startsWith("/") && !commandPath.includes("\\")
      ? commandPath
      : path.win32.normalize(commandPath);
  return normalized.replace(CMD_META_CHARS_RE, "^$1");
}

function escapeWin32BatchArgument(arg: string, doubleEscape: boolean): string {
  let escaped = arg
    .replace(/(\\*)"/g, '$1$1\\"')
    .replace(/(\\+)$/, "$1$1");
  escaped = `"${escaped}"`;
  escaped = escaped.replace(CMD_META_CHARS_RE, "^$1");
  if (doubleEscape) {
    escaped = escaped.replace(CMD_META_CHARS_RE, "^$1");
  }
  return escaped;
}

export function prepareCrossPlatformSpawn(
  command: string,
  args: readonly string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
  } = {},
): PreparedSpawn {
  const platform = options.platform ?? process.platform;
  const env = mergeSpawnEnv(options.env ?? process.env, undefined, platform);

  if (platform !== "win32") {
    return {
      command,
      args: [...args],
      env,
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      windowsHide: true,
      shell: false,
    };
  }

  const resolved = resolveWin32Command(command, { cwd: options.cwd, env });
  const target = resolved ?? command;

  if (BATCH_EXT_RE.test(target)) {
    if (
      BATCH_CONTROL_CHARS_RE.test(target) ||
      args.some((arg) => BATCH_CONTROL_CHARS_RE.test(arg))
    ) {
      throw new Error("Windows batch arguments cannot contain NUL, CR, or LF.");
    }
    const comspec =
      getEnvCaseInsensitive(env, "ComSpec") ||
      getEnvCaseInsensitive(process.env, "ComSpec") ||
      "C:\\Windows\\System32\\cmd.exe";
    const doubleEscape = CMD_SHIM_RE.test(target);
    const escapedCommand = escapeWin32BatchCommand(target);
    const escapedArgs = args.map((arg) =>
      escapeWin32BatchArgument(arg, doubleEscape),
    );
    const commandLine = [escapedCommand, ...escapedArgs].join(" ");
    return {
      command: comspec,
      args: ["/d", "/s", "/c", `"${commandLine}"`],
      env,
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      windowsHide: true,
      shell: false,
      windowsVerbatimArguments: true,
    };
  }

  return {
    command: target,
    args: [...args],
    env,
    ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
    windowsHide: true,
    shell: false,
  };
}

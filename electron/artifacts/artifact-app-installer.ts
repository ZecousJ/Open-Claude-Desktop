import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import {
  normalizeArtifactAppUuid,
  type ArtifactAppPermissionStore,
} from "./artifact-app-permissions";

const nodeRequire = createRequire(import.meta.url);

export type ArtifactAppPlatform = "darwin" | "win32" | "linux";

export interface InstalledArtifactApp {
  readonly artifactUuid: string;
  readonly installId: string;
  readonly title: string;
  readonly platform: ArtifactAppPlatform;
  readonly bundleId: string;
  /** macOS `.app` bundle path, or Windows app manifest directory. */
  readonly installPath: string;
  /** Shortcut paths (Windows `.lnk` Start Menu / Desktop shortcuts). */
  readonly shortcutPaths: readonly string[];
  readonly iconPath?: string;
  readonly orgUuid?: string;
  readonly version: number;
  readonly installedAt: number;
  readonly updatedAt: number;
}

export interface InstallArtifactAppInput {
  readonly artifactUuid: string;
  readonly title: string;
  readonly orgUuid?: string;
  /** Optional raw icon bytes (`.icns`/`.png` on macOS, `.ico` on Windows, max 2 MiB). */
  readonly iconBytes?: Buffer;
  /** Windows shortcut destinations (defaults to `["startMenu"]`). */
  readonly places?: readonly ("startMenu" | "desktop")[];
  /** Replace existing installation if already installed. */
  readonly replace?: boolean;
}

export interface UpdateArtifactAppInput {
  readonly title?: string;
  readonly orgUuid?: string;
  readonly iconBytes?: Buffer;
  readonly places?: readonly ("startMenu" | "desktop")[];
}

export interface WindowsShortcutLinkOptions {
  target: string;
  args: string;
  description: string;
  icon?: string;
  iconIndex?: number;
  appUserModelId: string;
}

export type ShortcutLinkWriter = (
  shortcutPath: string,
  operation: "create" | "update" | "replace",
  options: WindowsShortcutLinkOptions,
) => boolean;

export interface ArtifactAppInstallerOptions {
  /** Base directory for Claudex userData (e.g. `app.getPath("userData")`). */
  readonly userDataDir: string;
  /** Path to the Claudex host executable (e.g. `process.execPath`). */
  readonly hostExecutablePath: string;
  /** Target OS platform (defaults to `process.platform`). */
  readonly platform?: ArtifactAppPlatform;
  /** Override macOS apps directory (defaults to `~/Applications/Claudex Apps`). */
  readonly macAppsDir?: string;
  /** Override Windows Start Menu Programs folder (defaults to `%APPDATA%/Microsoft/Windows/Start Menu/Programs/Claudex Apps`). */
  readonly windowsStartMenuDir?: string;
  /** Override Windows Desktop folder (defaults to `~/Desktop`). */
  readonly windowsDesktopDir?: string;
  /** Injectable Windows `.lnk` writer (defaults to Electron `shell.writeShortcutLink`). */
  readonly writeShortcutLink?: ShortcutLinkWriter;
  /** Linked permission store whose grants are wiped on uninstall. */
  readonly permissions?: ArtifactAppPermissionStore;
  /** Optional host app icon file to copy into generated `.app` bundles when no custom icon is provided. */
  readonly fallbackIconPath?: string;
  /** Clock provider for deterministic tests. */
  readonly now?: () => number;
}

export const ARTIFACT_APP_BUNDLE_ID_PREFIX =
  "dev.claudex.desktop.artifact-app.";
export const ARTIFACT_APP_REGISTRY_FILENAME = "registry.json";
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const MAX_TITLE_LENGTH = 80;
const RESERVED_WINDOWS_NAMES = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;
const BIDI_AND_CONTROL_RE =
  /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;

interface RegistryFile {
  version: 1;
  apps: Record<string, InstalledArtifactApp>;
}

/** Escapes XML entities for Apple `Info.plist` string values. */
export function escapePlistXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Safe POSIX single-quote escaping for `/bin/sh` wrapper scripts. */
export function shellSingleQuote(value: string): string {
  if (value.includes("\0")) {
    throw new Error("Executable path contains a NUL byte.");
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/** Sanitizes an artifact app display title. */
export function sanitizeArtifactAppTitle(rawTitle: unknown): string {
  if (typeof rawTitle !== "string") {
    throw new Error("Artifact app title must be a string.");
  }
  const cleaned = rawTitle
    .replace(BIDI_AND_CONTROL_RE, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TITLE_LENGTH);
  if (!cleaned) {
    throw new Error("Artifact app title cannot be empty.");
  }
  return cleaned;
}

/** Produces a filesystem-safe bundle/shortcut stem with no traversal or reserved device names. */
export function sanitizeArtifactAppFilename(
  title: string,
  artifactUuid: string,
): string {
  const stem = title
    .replace(BIDI_AND_CONTROL_RE, "")
    .replace(/[<>:"/\\|?*]+/g, " ")
    .replace(/\.+/g, ".")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 64);
  if (
    !stem ||
    stem === "." ||
    stem === ".." ||
    RESERVED_WINDOWS_NAMES.test(stem)
  ) {
    return `Artifact-${artifactUuid.slice(0, 8)}`;
  }
  return stem;
}

/** Verifies `targetPath` resolves strictly inside `rootDir` with no symlink escape. */
export function assertContainedPath(rootDir: string, targetPath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  const prefix = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : resolvedRoot + path.sep;
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(prefix)) {
    throw new Error("Artifact app path escapes its managed directory.");
  }
  if (fs.existsSync(resolvedRoot)) {
    const realRoot = fs.realpathSync(resolvedRoot);
    const realPrefix = realRoot.endsWith(path.sep)
      ? realRoot
      : realRoot + path.sep;
    let probe = resolvedTarget;
    while (!fs.existsSync(probe)) {
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
    if (fs.existsSync(probe)) {
      const lstat = fs.lstatSync(probe);
      if (lstat.isSymbolicLink()) {
        throw new Error("Artifact app path cannot traverse a symbolic link.");
      }
      const realProbe = fs.realpathSync(probe);
      if (realProbe !== realRoot && !realProbe.startsWith(realPrefix)) {
        throw new Error("Artifact app path resolves outside its managed directory.");
      }
    }
  }
  return resolvedTarget;
}

export function buildMacInfoPlist(params: {
  bundleId: string;
  title: string;
  artifactUuid: string;
  version: number;
  orgUuid?: string;
}): string {
  const bundleId = escapePlistXml(params.bundleId);
  const title = escapePlistXml(params.title);
  const uuid = escapePlistXml(params.artifactUuid);
  const versionStr = escapePlistXml(`1.0.${params.version}`);
  const orgBlock = params.orgUuid
    ? `\n  <key>ClaudexOrgUuid</key>\n  <string>${escapePlistXml(params.orgUuid)}</string>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>${title}</string>
  <key>CFBundleExecutable</key>
  <string>artifact-app</string>
  <key>CFBundleIconFile</key>
  <string>app.icns</string>
  <key>CFBundleIdentifier</key>
  <string>${bundleId}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${title}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${versionStr}</string>
  <key>CFBundleVersion</key>
  <string>${params.version}</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>ClaudexArtifactUuid</key>
  <string>${uuid}</string>${orgBlock}
</dict>
</plist>
`;
}

export function buildMacLauncherScript(
  hostExecutablePath: string,
  artifactUuid: string,
): string {
  const safeUuid = normalizeArtifactAppUuid(artifactUuid);
  const safeHost = shellSingleQuote(hostExecutablePath);
  const safeFlag = shellSingleQuote(`--artifact-app=${safeUuid}`);
  return `#!/bin/sh
set -eu
exec ${safeHost} ${safeFlag} "$@"
`;
}

/** Minimal valid ICNS header container used when no custom or host icon is supplied. */
function minimalIcnsBuffer(): Buffer {
  const header = Buffer.alloc(8);
  header.write("icns", 0, "ascii");
  header.writeUInt32BE(8, 4);
  return header;
}

/** Minimal valid ICO container used on Windows when no custom icon is supplied. */
function minimalIcoBuffer(): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(0, 4); // 0 images (valid placeholder header)
  return header;
}

function defaultWindowsShortcutWriter(): ShortcutLinkWriter {
  return (shortcutPath, operation, options) => {
    const electron = nodeRequire("electron") as typeof import("electron");
    return electron.shell.writeShortcutLink(shortcutPath, operation, {
      target: options.target,
      args: options.args,
      description: options.description,
      icon: options.icon,
      iconIndex: options.iconIndex ?? 0,
      appUserModelId: options.appUserModelId,
    });
  };
}

export class ArtifactAppInstaller {
  readonly platform: ArtifactAppPlatform;
  readonly artifactAppsDir: string;
  readonly macAppsDir: string;
  readonly windowsStartMenuDir: string;
  readonly windowsDesktopDir: string;
  private readonly hostExecutablePath: string;
  private readonly registryFile: string;
  private readonly writeShortcutLink: ShortcutLinkWriter;
  private readonly permissions?: ArtifactAppPermissionStore;
  private readonly fallbackIconPath?: string;
  private readonly now: () => number;

  constructor(options: ArtifactAppInstallerOptions) {
    if (!options.hostExecutablePath || options.hostExecutablePath.includes("\0")) {
      throw new Error("A valid host executable path is required.");
    }
    this.platform =
      options.platform ??
      (process.platform === "darwin" || process.platform === "win32"
        ? process.platform
        : "linux");
    this.artifactAppsDir = path.join(options.userDataDir, "artifact-apps");
    this.registryFile = path.join(
      this.artifactAppsDir,
      ARTIFACT_APP_REGISTRY_FILENAME,
    );
    this.macAppsDir =
      options.macAppsDir ??
      path.join(os.homedir(), "Applications", "Claudex Apps");
    this.windowsStartMenuDir =
      options.windowsStartMenuDir ??
      path.join(
        process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"),
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs",
        "Claudex Apps",
      );
    this.windowsDesktopDir =
      options.windowsDesktopDir ?? path.join(os.homedir(), "Desktop");
    this.hostExecutablePath = options.hostExecutablePath;
    this.writeShortcutLink =
      options.writeShortcutLink ?? defaultWindowsShortcutWriter();
    this.permissions = options.permissions;
    this.fallbackIconPath = options.fallbackIconPath;
    this.now = options.now ?? (() => Date.now());
  }

  private readRegistry(): RegistryFile {
    if (!fs.existsSync(this.registryFile)) return { version: 1, apps: {} };
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(this.registryFile, "utf8"));
    } catch {
      throw new Error(
        "The artifact apps registry could not be read and has not been overwritten.",
      );
    }
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("apps" in parsed) ||
      typeof (parsed as RegistryFile).apps !== "object" ||
      !(parsed as RegistryFile).apps ||
      Array.isArray((parsed as RegistryFile).apps)
    ) {
      throw new Error(
        "The artifact apps registry has an unexpected format and has not been overwritten.",
      );
    }
    return {
      version: 1,
      apps: { ...(parsed as RegistryFile).apps },
    };
  }

  private writeRegistry(data: RegistryFile) {
    fs.mkdirSync(this.artifactAppsDir, { recursive: true, mode: 0o700 });
    const temp = `${this.registryFile}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, this.registryFile);
  }

  private validateIconBytes(iconBytes?: Buffer): Buffer | undefined {
    if (!iconBytes) return undefined;
    if (!Buffer.isBuffer(iconBytes) || iconBytes.byteLength === 0) return undefined;
    if (iconBytes.byteLength > MAX_ICON_BYTES) {
      throw new Error("Artifact app icon exceeds the 2 MiB limit.");
    }
    return iconBytes;
  }

  private uniqueBundlePath(
    rootDir: string,
    stem: string,
    ext: string,
    artifactUuid: string,
    registry: RegistryFile,
  ): string {
    const taken = new Set(
      Object.values(registry.apps)
        .filter((entry) => entry.artifactUuid !== artifactUuid)
        .flatMap((entry) => [entry.installPath, ...entry.shortcutPaths])
        .map((p) => path.resolve(p).toLowerCase()),
    );
    const first = path.join(rootDir, `${stem}${ext}`);
    if (!taken.has(path.resolve(first).toLowerCase())) {
      return assertContainedPath(rootDir, first);
    }
    const disambiguated = path.join(
      rootDir,
      `${stem}-${artifactUuid.slice(0, 8)}${ext}`,
    );
    return assertContainedPath(rootDir, disambiguated);
  }

  private writeMacBundle(params: {
    artifactUuid: string;
    bundleId: string;
    title: string;
    version: number;
    orgUuid?: string;
    iconBytes?: Buffer;
    bundlePath: string;
  }): { installPath: string; iconPath: string } {
    fs.mkdirSync(this.macAppsDir, { recursive: true, mode: 0o755 });
    const targetBundle = assertContainedPath(this.macAppsDir, params.bundlePath);
    const stagingDir = assertContainedPath(
      this.macAppsDir,
      path.join(
        this.macAppsDir,
        `.claudex-stage-${params.artifactUuid.slice(0, 8)}-${randomUUID().slice(0, 8)}.app`,
      ),
    );
    try {
      const contentsDir = path.join(stagingDir, "Contents");
      const macOsDir = path.join(contentsDir, "MacOS");
      const resourcesDir = path.join(contentsDir, "Resources");
      fs.mkdirSync(macOsDir, { recursive: true, mode: 0o755 });
      fs.mkdirSync(resourcesDir, { recursive: true, mode: 0o755 });

      fs.writeFileSync(
        path.join(contentsDir, "Info.plist"),
        buildMacInfoPlist({
          bundleId: params.bundleId,
          title: params.title,
          artifactUuid: params.artifactUuid,
          version: params.version,
          orgUuid: params.orgUuid,
        }),
        { mode: 0o644 },
      );
      fs.writeFileSync(path.join(contentsDir, "PkgInfo"), "APPL????", {
        mode: 0o644,
      });

      const stagedIcon = path.join(resourcesDir, "app.icns");
      if (params.iconBytes) {
        fs.writeFileSync(stagedIcon, params.iconBytes, { mode: 0o644 });
      } else if (
        this.fallbackIconPath &&
        fs.existsSync(this.fallbackIconPath)
      ) {
        fs.copyFileSync(this.fallbackIconPath, stagedIcon);
      } else {
        fs.writeFileSync(stagedIcon, minimalIcnsBuffer(), { mode: 0o644 });
      }

      const launcherPath = path.join(macOsDir, "artifact-app");
      fs.writeFileSync(
        launcherPath,
        buildMacLauncherScript(this.hostExecutablePath, params.artifactUuid),
        { mode: 0o755 },
      );

      if (fs.existsSync(targetBundle)) {
        assertContainedPath(this.macAppsDir, targetBundle);
        fs.rmSync(targetBundle, { recursive: true, force: true });
      }
      fs.renameSync(stagingDir, targetBundle);
      return {
        installPath: targetBundle,
        iconPath: path.join(targetBundle, "Contents", "Resources", "app.icns"),
      };
    } catch (error) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
      throw error;
    }
  }

  private writeWindowsApp(params: {
    artifactUuid: string;
    installId: string;
    bundleId: string;
    title: string;
    version: number;
    orgUuid?: string;
    iconBytes?: Buffer;
    places: readonly ("startMenu" | "desktop")[];
    registry: RegistryFile;
  }): { installPath: string; shortcutPaths: string[]; iconPath: string } {
    const appsRoot = path.join(this.artifactAppsDir, "apps");
    const iconsRoot = path.join(this.artifactAppsDir, "icons");
    fs.mkdirSync(appsRoot, { recursive: true, mode: 0o700 });
    fs.mkdirSync(iconsRoot, { recursive: true, mode: 0o700 });

    const appDir = assertContainedPath(
      appsRoot,
      path.join(appsRoot, params.artifactUuid),
    );
    fs.mkdirSync(appDir, { recursive: true, mode: 0o700 });

    const iconPath = assertContainedPath(
      iconsRoot,
      path.join(iconsRoot, `${params.artifactUuid}.ico`),
    );
    fs.writeFileSync(iconPath, params.iconBytes ?? minimalIcoBuffer(), {
      mode: 0o600,
    });

    const stem = sanitizeArtifactAppFilename(params.title, params.artifactUuid);
    const shortcutPaths: string[] = [];
    const args = `--artifact-app=${params.artifactUuid}`;

    for (const place of params.places) {
      const targetRoot =
        place === "desktop" ? this.windowsDesktopDir : this.windowsStartMenuDir;
      fs.mkdirSync(targetRoot, { recursive: true, mode: 0o755 });
      const lnkPath = this.uniqueBundlePath(
        targetRoot,
        stem,
        ".lnk",
        params.artifactUuid,
        params.registry,
      );
      const ok = this.writeShortcutLink(lnkPath, "replace", {
        target: this.hostExecutablePath,
        args,
        description: params.title,
        icon: iconPath,
        iconIndex: 0,
        appUserModelId: params.bundleId,
      });
      if (!ok) {
        throw new Error(`Could not create Windows shortcut at ${lnkPath}.`);
      }
      shortcutPaths.push(lnkPath);
    }

    const manifestPath = assertContainedPath(
      appDir,
      path.join(appDir, "manifest.json"),
    );
    const manifest = {
      schemaVersion: 1,
      installId: params.installId,
      artifactUuid: params.artifactUuid,
      bundleId: params.bundleId,
      title: params.title,
      args,
      hostExecutablePath: this.hostExecutablePath,
      iconPath,
      shortcutPaths,
      ...(params.orgUuid ? { orgUuid: params.orgUuid } : {}),
      version: params.version,
      updatedAt: this.now(),
    };
    const tempManifest = `${manifestPath}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(tempManifest, JSON.stringify(manifest, null, 2), {
      mode: 0o600,
    });
    fs.renameSync(tempManifest, manifestPath);

    return { installPath: appDir, shortcutPaths, iconPath };
  }

  private writeLinuxApp(params: {
    artifactUuid: string;
    installId: string;
    bundleId: string;
    title: string;
    version: number;
    orgUuid?: string;
  }): { installPath: string } {
    const appsRoot = path.join(this.artifactAppsDir, "apps");
    fs.mkdirSync(appsRoot, { recursive: true, mode: 0o700 });
    const appDir = assertContainedPath(
      appsRoot,
      path.join(appsRoot, params.artifactUuid),
    );
    fs.mkdirSync(appDir, { recursive: true, mode: 0o700 });
    const manifestPath = assertContainedPath(
      appDir,
      path.join(appDir, "manifest.json"),
    );
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          schemaVersion: 1,
          installId: params.installId,
          artifactUuid: params.artifactUuid,
          bundleId: params.bundleId,
          title: params.title,
          args: `--artifact-app=${params.artifactUuid}`,
          ...(params.orgUuid ? { orgUuid: params.orgUuid } : {}),
          version: params.version,
          updatedAt: this.now(),
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    return { installPath: appDir };
  }

  install(input: InstallArtifactAppInput): {
    status: "installed" | "alreadyInstalled";
    app: InstalledArtifactApp;
  } {
    const artifactUuid = normalizeArtifactAppUuid(input.artifactUuid);
    const title = sanitizeArtifactAppTitle(input.title);
    const orgUuid = input.orgUuid
      ? normalizeArtifactAppUuid(input.orgUuid)
      : undefined;
    const iconBytes = this.validateIconBytes(input.iconBytes);
    const registry = this.readRegistry();
    const existing = registry.apps[artifactUuid];
    if (existing && !input.replace && this.verifyInstalledRecord(existing)) {
      return { status: "alreadyInstalled", app: existing };
    }

    const installId = existing?.installId ?? randomUUID();
    const version = (existing?.version ?? 0) + 1;
    const bundleId = `${ARTIFACT_APP_BUNDLE_ID_PREFIX}${artifactUuid}`;
    const nowMs = this.now();

    let installPath: string;
    let shortcutPaths: string[] = [];
    let iconPath: string | undefined;

    if (this.platform === "darwin") {
      const stem = sanitizeArtifactAppFilename(title, artifactUuid);
      const bundlePath = this.uniqueBundlePath(
        this.macAppsDir,
        stem,
        ".app",
        artifactUuid,
        registry,
      );
      const mac = this.writeMacBundle({
        artifactUuid,
        bundleId,
        title,
        version,
        orgUuid,
        iconBytes,
        bundlePath,
      });
      installPath = mac.installPath;
      iconPath = mac.iconPath;
      if (
        existing &&
        existing.platform === "darwin" &&
        path.resolve(existing.installPath) !== path.resolve(installPath)
      ) {
        this.safeRemovePath(this.macAppsDir, existing.installPath);
      }
    } else if (this.platform === "win32") {
      const places =
        input.places && input.places.length > 0 ? input.places : ["startMenu" as const];
      const win = this.writeWindowsApp({
        artifactUuid,
        installId,
        bundleId,
        title,
        version,
        orgUuid,
        iconBytes,
        places,
        registry,
      });
      installPath = win.installPath;
      shortcutPaths = win.shortcutPaths;
      iconPath = win.iconPath;
      if (existing && existing.platform === "win32") {
        const nextSet = new Set(shortcutPaths.map((p) => path.resolve(p)));
        for (const oldShortcut of existing.shortcutPaths) {
          if (!nextSet.has(path.resolve(oldShortcut))) {
            this.safeRemoveShortcut(oldShortcut);
          }
        }
      }
    } else {
      const linux = this.writeLinuxApp({
        artifactUuid,
        installId,
        bundleId,
        title,
        version,
        orgUuid,
      });
      installPath = linux.installPath;
    }

    const record: InstalledArtifactApp = {
      artifactUuid,
      installId,
      title,
      platform: this.platform,
      bundleId,
      installPath,
      shortcutPaths,
      ...(iconPath ? { iconPath } : {}),
      ...(orgUuid ? { orgUuid } : {}),
      version,
      installedAt: existing?.installedAt ?? nowMs,
      updatedAt: nowMs,
    };
    registry.apps[artifactUuid] = record;
    this.writeRegistry(registry);
    return { status: "installed", app: record };
  }

  update(
    rawUuid: string,
    patch: UpdateArtifactAppInput,
  ): InstalledArtifactApp | undefined {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const existing = this.get(artifactUuid);
    if (!existing) return undefined;
    const { app } = this.install({
      artifactUuid,
      title: patch.title ?? existing.title,
      orgUuid: patch.orgUuid ?? existing.orgUuid,
      iconBytes: patch.iconBytes,
      places: patch.places,
      replace: true,
    });
    return app;
  }

  uninstall(rawUuid: string): boolean {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const registry = this.readRegistry();
    const existing = registry.apps[artifactUuid];
    if (!existing) return false;

    if (existing.platform === "darwin") {
      this.safeRemovePath(this.macAppsDir, existing.installPath);
    } else if (existing.platform === "win32") {
      for (const shortcut of existing.shortcutPaths) {
        this.safeRemoveShortcut(shortcut);
      }
      this.safeRemovePath(
        path.join(this.artifactAppsDir, "apps"),
        existing.installPath,
      );
      if (existing.iconPath) {
        this.safeRemovePath(
          path.join(this.artifactAppsDir, "icons"),
          existing.iconPath,
        );
      }
    } else {
      this.safeRemovePath(
        path.join(this.artifactAppsDir, "apps"),
        existing.installPath,
      );
    }

    delete registry.apps[artifactUuid];
    this.writeRegistry(registry);
    this.permissions?.remove(artifactUuid);
    return true;
  }

  list(): InstalledArtifactApp[] {
    const registry = this.readRegistry();
    return Object.values(registry.apps).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
  }

  get(rawUuid: string): InstalledArtifactApp | undefined {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    return this.readRegistry().apps[artifactUuid];
  }

  isInstalled(rawUuid: string): boolean {
    let artifactUuid: string;
    try {
      artifactUuid = normalizeArtifactAppUuid(rawUuid);
    } catch {
      return false;
    }
    const existing = this.readRegistry().apps[artifactUuid];
    return Boolean(existing && this.verifyInstalledRecord(existing));
  }

  verifyInstalledRecord(record: InstalledArtifactApp): boolean {
    try {
      if (record.platform === "darwin") {
        const contained = assertContainedPath(
          this.macAppsDir,
          record.installPath,
        );
        return (
          fs.existsSync(path.join(contained, "Contents", "Info.plist")) &&
          fs.existsSync(
            path.join(contained, "Contents", "MacOS", "artifact-app"),
          )
        );
      }
      const contained = assertContainedPath(
        path.join(this.artifactAppsDir, "apps"),
        record.installPath,
      );
      return fs.existsSync(path.join(contained, "manifest.json"));
    } catch {
      return false;
    }
  }

  private safeRemovePath(rootDir: string, targetPath: string) {
    try {
      const contained = assertContainedPath(rootDir, targetPath);
      if (fs.existsSync(contained)) {
        fs.rmSync(contained, { recursive: true, force: true });
      }
    } catch {
      // Never delete paths that escape the managed root.
    }
  }

  private safeRemoveShortcut(shortcutPath: string) {
    for (const root of [this.windowsStartMenuDir, this.windowsDesktopDir]) {
      try {
        const contained = assertContainedPath(root, shortcutPath);
        if (fs.existsSync(contained)) {
          fs.rmSync(contained, { force: true });
        }
        return;
      } catch {
        // Try next managed shortcut root.
      }
    }
  }
}

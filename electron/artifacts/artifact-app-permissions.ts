import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Per-app desktop capabilities (default deny, explicit user grant required). */
export const artifactAppCapabilities = [
  "notifications",
  "shortcuts",
  "tray",
  "floatingWindow",
  "fullAccess",
] as const;
export type ArtifactAppCapability = (typeof artifactAppCapabilities)[number];

/** Electron web/device permissions (Electron 45 splits "display-capture" out of "media"). */
export const artifactAppDevicePermissions = [
  "camera",
  "microphone",
  "geolocation",
  "notifications",
  "display-capture",
] as const;
export type ArtifactAppDevicePermission =
  (typeof artifactAppDevicePermissions)[number];

export type ArtifactAppPermissionDecision = "granted" | "denied";

export interface ArtifactAppPermissionState {
  readonly artifactUuid: string;
  readonly capabilities: Record<
    ArtifactAppCapability,
    ArtifactAppPermissionDecision
  >;
  readonly devices: Record<
    ArtifactAppDevicePermission,
    ArtifactAppPermissionDecision
  >;
  readonly declared: readonly ArtifactAppCapability[];
  readonly updatedAt?: number;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Official 18.35363.2 wire names <-> Claudex camelCase capability names. */
const CAPABILITY_ALIASES: Readonly<Record<string, ArtifactAppCapability>> = {
  notifications: "notifications",
  shortcuts: "shortcuts",
  tray: "tray",
  "menu-bar": "tray",
  floatingWindow: "floatingWindow",
  "floating-window": "floatingWindow",
  overlay: "floatingWindow",
  fullAccess: "fullAccess",
  "full-access": "fullAccess",
};

const CAPABILITY_WIRE_NAMES: Readonly<Record<ArtifactAppCapability, string>> = {
  notifications: "notifications",
  shortcuts: "shortcuts",
  tray: "menu-bar",
  floatingWindow: "overlay",
  fullAccess: "full-access",
};

const DEVICE_PERMISSION_SET = new Set<string>(artifactAppDevicePermissions);

/** Official 3-tier node API capability gate from artifactAppWindow.js / index.chunk-B5Ljyjxf.js. */
interface NodeApiRule {
  readonly tier: 1 | 2 | 3;
  readonly capability?: ArtifactAppCapability;
}

const NODE_API_RULES: ReadonlyMap<string, NodeApiRule> = new Map(
  (
    [
      [
        1,
        undefined,
        {
          window: [
            "setOptions",
            "getOptions",
            "place",
            "show",
            "hide",
            "getBounds",
            "setBounds",
            "setDraggableRegions",
            "print",
          ],
          Menu: ["setApplicationMenu", "popup"],
          app: ["setDockIcon", "setDockBadge"],
          install: ["state", "request"],
          os: ["platform", "arch"],
          permissions: ["state", "request", "manage", "declare"],
          globalShortcut: ["unregister", "unregisterAll"],
          tray: ["remove"],
        },
      ],
      [2, "notifications", { notification: ["show"] }],
      [2, "shortcuts", { globalShortcut: ["register"] }],
      [
        2,
        "floatingWindow",
        {
          window: ["setIgnoreMouseEvents", "setVisibleOnAllWorkspaces"],
          screen: ["getCursorScreenPoint", "getAllDisplays"],
        },
      ],
      [2, "tray", { tray: ["set"] }],
      [
        3,
        "fullAccess",
        {
          fs: [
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
          ],
          os: ["info"],
          shell: ["openPath", "showItemInFolder", "trashItem"],
          childProcess: ["exec", "spawn", "write", "end", "kill"],
          pty: ["spawn", "write", "resize", "kill"],
        },
      ],
    ] as const
  ).flatMap(([tier, capability, modules]) =>
    Object.entries(modules).flatMap(([mod, methods]) =>
      (methods as readonly string[]).map(
        (method: string) => [`${mod}.${method}`, { tier, capability }] as const,
      ),
    ),
  ),
);

export function normalizeArtifactAppUuid(raw: unknown): string {
  if (typeof raw !== "string" || raw.length !== 36 || !UUID_RE.test(raw)) {
    throw new Error("Invalid artifact app UUID.");
  }
  return raw.toLowerCase();
}

export function normalizeArtifactAppCapability(
  raw: unknown,
): ArtifactAppCapability | undefined {
  if (typeof raw !== "string") return undefined;
  return CAPABILITY_ALIASES[raw.trim()];
}

export function artifactAppCapabilityWireName(
  capability: ArtifactAppCapability,
): string {
  return CAPABILITY_WIRE_NAMES[capability];
}

export function normalizeArtifactAppDevicePermission(
  raw: unknown,
): ArtifactAppDevicePermission | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return DEVICE_PERMISSION_SET.has(trimmed)
    ? (trimmed as ArtifactAppDevicePermission)
    : undefined;
}

export function defaultCapabilitiesRecord(): Record<
  ArtifactAppCapability,
  ArtifactAppPermissionDecision
> {
  return {
    notifications: "denied",
    shortcuts: "denied",
    tray: "denied",
    floatingWindow: "denied",
    fullAccess: "denied",
  };
}

export function defaultDevicesRecord(): Record<
  ArtifactAppDevicePermission,
  ArtifactAppPermissionDecision
> {
  return {
    camera: "denied",
    microphone: "denied",
    geolocation: "denied",
    notifications: "denied",
    "display-capture": "denied",
  };
}

interface StoredPermissionRecord {
  capabilities?: Partial<
    Record<ArtifactAppCapability, ArtifactAppPermissionDecision>
  >;
  devices?: Partial<
    Record<ArtifactAppDevicePermission, ArtifactAppPermissionDecision>
  >;
  declared?: ArtifactAppCapability[];
  updatedAt?: number;
}

interface PermissionStoreFile {
  version: 1;
  apps: Record<string, StoredPermissionRecord>;
}

/** Minimal Electron session surface needed for permission attachment (testable without Electron). */
export interface PermissionCapableSession {
  setPermissionRequestHandler(
    handler:
      | ((
          webContents: unknown,
          permission: string,
          callback: (permissionGranted: boolean) => void,
          details: {
            requestingUrl?: string;
            mediaTypes?: ("video" | "audio")[];
            isMainFrame?: boolean;
          },
        ) => void)
      | null,
  ): void;
  setPermissionCheckHandler(
    handler:
      | ((
          webContents: unknown,
          permission: string,
          requestingOrigin: string,
          details: {
            mediaType?: "video" | "audio" | "unknown";
            securityOrigin?: string;
            isMainFrame?: boolean;
          },
        ) => boolean)
      | null,
  ): void;
}

export interface AttachSessionPermissionsOptions {
  /** Origins permitted to request permissions for this artifact app window. */
  allowedOrigins: readonly string[];
  /** Optional interactive prompt for device permissions (still fails closed if omitted or returns false). */
  promptDevicePermission?: (
    artifactUuid: string,
    permission: ArtifactAppDevicePermission,
    origin: string,
  ) => Promise<boolean>;
}

export const ARTIFACT_APP_PERMISSIONS_FILENAME = "permissions.json";

export class ArtifactAppPermissionStore {
  private readonly file: string;
  private readonly now: () => number;

  constructor(rootDir: string, now: () => number = () => Date.now()) {
    this.file = path.join(rootDir, ARTIFACT_APP_PERMISSIONS_FILENAME);
    this.now = now;
  }

  private readAll(): PermissionStoreFile {
    if (!fs.existsSync(this.file)) return { version: 1, apps: {} };
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch {
      throw new Error(
        "The artifact app permissions file could not be read and has not been overwritten.",
      );
    }
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("apps" in parsed) ||
      typeof (parsed as PermissionStoreFile).apps !== "object" ||
      !(parsed as PermissionStoreFile).apps ||
      Array.isArray((parsed as PermissionStoreFile).apps)
    ) {
      throw new Error(
        "The artifact app permissions file has an unexpected format and has not been overwritten.",
      );
    }
    return {
      version: 1,
      apps: { ...(parsed as PermissionStoreFile).apps },
    };
  }

  private writeAll(data: PermissionStoreFile) {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const temp = `${this.file}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, this.file);
  }

  getState(rawUuid: string): ArtifactAppPermissionState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const data = this.readAll();
    const record = data.apps[artifactUuid];
    const capabilities = defaultCapabilitiesRecord();
    const devices = defaultDevicesRecord();
    if (record?.capabilities) {
      for (const cap of artifactAppCapabilities) {
        if (record.capabilities[cap] === "granted") {
          capabilities[cap] = "granted";
        }
      }
    }
    if (record?.devices) {
      for (const perm of artifactAppDevicePermissions) {
        if (record.devices[perm] === "granted") {
          devices[perm] = "granted";
        }
      }
    }
    const declared: ArtifactAppCapability[] = [];
    if (Array.isArray(record?.declared)) {
      for (const rawCap of record.declared) {
        const cap = normalizeArtifactAppCapability(rawCap);
        if (cap && !declared.includes(cap)) declared.push(cap);
      }
    }
    return {
      artifactUuid,
      capabilities,
      devices,
      declared,
      ...(typeof record?.updatedAt === "number"
        ? { updatedAt: record.updatedAt }
        : {}),
    };
  }

  isGranted(rawUuid: string, rawCapability: string): boolean {
    const cap = normalizeArtifactAppCapability(rawCapability);
    if (!cap) return false;
    return this.getState(rawUuid).capabilities[cap] === "granted";
  }

  isDeviceGranted(rawUuid: string, rawPermission: string): boolean {
    const perm = normalizeArtifactAppDevicePermission(rawPermission);
    if (!perm) return false;
    const state = this.getState(rawUuid);
    if (state.devices[perm] === "granted") return true;
    // App-level notifications grant also authorizes web notifications for that app.
    if (perm === "notifications" && state.capabilities.notifications === "granted")
      return true;
    return false;
  }

  grant(rawUuid: string, rawCapability: string): ArtifactAppPermissionState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const capability = normalizeArtifactAppCapability(rawCapability);
    if (!capability)
      throw new Error(`Unknown artifact app capability: ${rawCapability}`);
    const data = this.readAll();
    const current = data.apps[artifactUuid] ?? {};
    data.apps[artifactUuid] = {
      ...current,
      capabilities: {
        ...current.capabilities,
        [capability]: "granted",
      },
      updatedAt: this.now(),
    };
    this.writeAll(data);
    return this.getState(artifactUuid);
  }

  revoke(rawUuid: string, rawCapability: string): ArtifactAppPermissionState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const capability = normalizeArtifactAppCapability(rawCapability);
    if (!capability)
      throw new Error(`Unknown artifact app capability: ${rawCapability}`);
    const data = this.readAll();
    const current = data.apps[artifactUuid] ?? {};
    data.apps[artifactUuid] = {
      ...current,
      capabilities: {
        ...current.capabilities,
        [capability]: "denied",
      },
      updatedAt: this.now(),
    };
    this.writeAll(data);
    return this.getState(artifactUuid);
  }

  grantDevice(
    rawUuid: string,
    rawPermission: string,
  ): ArtifactAppPermissionState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const perm = normalizeArtifactAppDevicePermission(rawPermission);
    if (!perm)
      throw new Error(`Unknown artifact app device permission: ${rawPermission}`);
    const data = this.readAll();
    const current = data.apps[artifactUuid] ?? {};
    data.apps[artifactUuid] = {
      ...current,
      devices: {
        ...current.devices,
        [perm]: "granted",
      },
      updatedAt: this.now(),
    };
    this.writeAll(data);
    return this.getState(artifactUuid);
  }

  revokeDevice(
    rawUuid: string,
    rawPermission: string,
  ): ArtifactAppPermissionState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const perm = normalizeArtifactAppDevicePermission(rawPermission);
    if (!perm)
      throw new Error(`Unknown artifact app device permission: ${rawPermission}`);
    const data = this.readAll();
    const current = data.apps[artifactUuid] ?? {};
    data.apps[artifactUuid] = {
      ...current,
      devices: {
        ...current.devices,
        [perm]: "denied",
      },
      updatedAt: this.now(),
    };
    this.writeAll(data);
    return this.getState(artifactUuid);
  }

  /**
   * Records capabilities declared in the artifact's manifest without granting them.
   * Default-deny invariant: declaring NEVER elevates a capability to "granted".
   */
  declare(
    rawUuid: string,
    rawManifestOrList: unknown,
  ): ArtifactAppPermissionState {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const list = extractDeclaredCapabilities(rawManifestOrList);
    const data = this.readAll();
    const current = data.apps[artifactUuid] ?? {};
    data.apps[artifactUuid] = {
      ...current,
      declared: list,
      updatedAt: this.now(),
    };
    this.writeAll(data);
    return this.getState(artifactUuid);
  }

  /**
   * Requests an explicit user grant for a capability. If the prompt callback is
   * omitted or returns false, the capability stays strictly "denied".
   */
  async request(
    rawUuid: string,
    rawCapability: string,
    promptUser?: (
      artifactUuid: string,
      capability: ArtifactAppCapability,
    ) => Promise<boolean>,
  ): Promise<ArtifactAppPermissionDecision> {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const capability = normalizeArtifactAppCapability(rawCapability);
    if (!capability) return "denied";
    if (this.isGranted(artifactUuid, capability)) return "granted";
    if (!promptUser) return "denied";
    const approved = await promptUser(artifactUuid, capability);
    if (approved === true) {
      this.grant(artifactUuid, capability);
      return "granted";
    }
    this.revoke(artifactUuid, capability);
    return "denied";
  }

  /** Deletes all stored permissions for an uninstalled artifact app. */
  remove(rawUuid: string): boolean {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    if (!fs.existsSync(this.file)) return false;
    const data = this.readAll();
    if (!(artifactUuid in data.apps)) return false;
    delete data.apps[artifactUuid];
    this.writeAll(data);
    return true;
  }

  /** Enforces the 3-tier node API gate for an artifact app window. */
  canInvokeNodeApi(
    rawUuid: string,
    moduleName: string,
    methodName: string,
  ): { allowed: true } | { allowed: false; required?: ArtifactAppCapability; reason: string } {
    let artifactUuid: string;
    try {
      artifactUuid = normalizeArtifactAppUuid(rawUuid);
    } catch {
      return { allowed: false, reason: "Invalid artifact app UUID." };
    }
    const rule = NODE_API_RULES.get(`${moduleName}.${methodName}`);
    if (!rule) {
      return {
        allowed: false,
        reason: `Unsupported desktop API: ${moduleName}.${methodName}`,
      };
    }
    if (!rule.capability) return { allowed: true };
    if (this.isGranted(artifactUuid, rule.capability)) {
      return { allowed: true };
    }
    return {
      allowed: false,
      required: rule.capability,
      reason: `Permission "${rule.capability}" is denied for this artifact app.`,
    };
  }

  /**
   * Evaluates a synchronous Electron permission check with Electron 45
   * "display-capture" support and strict origin + default-deny enforcement.
   */
  checkElectronPermission(
    rawUuid: string,
    permission: string,
    origin: string,
    allowedOrigins: ReadonlySet<string>,
    details?: { mediaType?: "video" | "audio" | "unknown"; mediaTypes?: ("video" | "audio")[] },
  ): boolean {
    if (!isAllowedOrigin(origin, allowedOrigins)) return false;
    const required = mapElectronPermissionToDevices(permission, details);
    if (!required || required.length === 0) return false;
    return required.every((devicePerm) =>
      this.isDeviceGranted(rawUuid, devicePerm),
    );
  }

  /**
   * Attaches fail-closed Electron 45 permission request & check handlers to an
   * artifact app BrowserWindow session.
   */
  attachSessionPermissions(
    ses: PermissionCapableSession,
    rawUuid: string,
    options: AttachSessionPermissionsOptions,
  ): () => void {
    const artifactUuid = normalizeArtifactAppUuid(rawUuid);
    const allowedOrigins = new Set(
      options.allowedOrigins
        .map((value) => safeOrigin(value))
        .filter((value): value is string => Boolean(value)),
    );

    ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => {
      const origin = safeOrigin(requestingOrigin || details?.securityOrigin || "");
      if (!origin) return false;
      return this.checkElectronPermission(
        artifactUuid,
        permission,
        origin,
        allowedOrigins,
        { mediaType: details?.mediaType },
      );
    });

    ses.setPermissionRequestHandler(
      (_webContents, permission, callback, details) => {
        const origin = safeOrigin(details?.requestingUrl ?? "");
        if (!origin || !isAllowedOrigin(origin, allowedOrigins)) {
          callback(false);
          return;
        }
        const required = mapElectronPermissionToDevices(permission, {
          mediaTypes: details?.mediaTypes,
        });
        if (!required || required.length === 0) {
          callback(false);
          return;
        }
        if (required.every((perm) => this.isDeviceGranted(artifactUuid, perm))) {
          callback(true);
          return;
        }
        if (!options.promptDevicePermission) {
          callback(false);
          return;
        }
        void (async () => {
          try {
            for (const perm of required) {
              if (this.isDeviceGranted(artifactUuid, perm)) continue;
              const approved = await options.promptDevicePermission!(
                artifactUuid,
                perm,
                origin,
              );
              if (approved !== true) {
                this.revokeDevice(artifactUuid, perm);
                callback(false);
                return;
              }
              this.grantDevice(artifactUuid, perm);
            }
            callback(true);
          } catch {
            callback(false);
          }
        })();
      },
    );

    return () => {
      ses.setPermissionCheckHandler(null);
      ses.setPermissionRequestHandler(null);
    };
  }
}

/**
 * Maps Electron 45 permission names strictly to ArtifactAppDevicePermission[].
 * Crucially, Electron 45 emits "display-capture" separately from "media" —
 * they are NEVER conflated.
 */
export function mapElectronPermissionToDevices(
  permission: string,
  details?: {
    mediaType?: "video" | "audio" | "unknown";
    mediaTypes?: ("video" | "audio")[];
  },
): ArtifactAppDevicePermission[] | undefined {
  if (permission === "display-capture") {
    return ["display-capture"];
  }
  if (permission === "geolocation") {
    return ["geolocation"];
  }
  if (permission === "notifications") {
    return ["notifications"];
  }
  if (permission === "media") {
    const out: ArtifactAppDevicePermission[] = [];
    if (Array.isArray(details?.mediaTypes)) {
      for (const kind of details.mediaTypes) {
        if (kind === "video" && !out.includes("camera")) out.push("camera");
        else if (kind === "audio" && !out.includes("microphone"))
          out.push("microphone");
      }
      return out.length > 0 ? out : undefined;
    }
    if (details?.mediaType === "video") return ["camera"];
    if (details?.mediaType === "audio") return ["microphone"];
    return undefined;
  }
  return undefined;
}

function safeOrigin(raw: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.origin === "null") return undefined;
    return parsed.origin;
  } catch {
    return undefined;
  }
}

function isAllowedOrigin(
  origin: string,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  const normalized = safeOrigin(origin);
  return Boolean(normalized && allowedOrigins.has(normalized));
}

function extractDeclaredCapabilities(raw: unknown): ArtifactAppCapability[] {
  let source = raw;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      return [];
    }
  }
  const items = Array.isArray(source)
    ? source
    : source &&
        typeof source === "object" &&
        "permissions" in source &&
        Array.isArray((source as { permissions?: unknown }).permissions)
      ? (source as { permissions: unknown[] }).permissions
      : [];
  const declared: ArtifactAppCapability[] = [];
  for (const item of items) {
    const cap = normalizeArtifactAppCapability(item);
    if (cap && !declared.includes(cap)) declared.push(cap);
  }
  return declared;
}

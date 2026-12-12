import { z } from "zod";
import type { FrameArtifactOutputKind } from "./artifact-output";
import { blankArtifactEffectiveKind } from "./blank-artifacts";
import { defaultClaudexServiceUrl } from "./claudex-service";
import type { Conversation } from "./types";

/** Official Claude 18.35363.2 Frame Runtime contract version and capabilities. */
export const officialFrameContractVersion = "0.2.99" as const;

export const officialFrame0299Capabilities = [
  "artifact",
  "assets",
  "call",
  "camera",
  "comments",
  "db",
  "desktop",
  "dictation",
  "downloads",
  "embed",
  "endpoints",
  "files",
  "geolocation",
  "mcp",
  "microphone",
  "motion",
  "network",
  "paste",
  "permissions",
  "reads",
  "room",
  "sample",
  "screenshare",
  "self",
  "speech",
  "tts",
  "user",
] as const;
export type OfficialFrameCapability =
  (typeof officialFrame0299Capabilities)[number];

export const officialFrame0299Changes = [
  "artifact",
  "artifact-file-limit",
  "artifact-files",
  "artifact-metadata",
  "artifact-publish-preconditions",
  "artifact-sync-body-default",
  "artifact-sync-dropped-event",
  "artifact-sync-off-scope",
  "artifact-sync-reconcile",
  "assets",
  "assets-css-js-types",
  "assets-fonts",
  "assets-list-delete",
  "assets-root-url",
  "assets-svg",
  "assets-text-types",
  "call",
  "claude",
  "comments",
  "comments-custom-anchors",
  "comments-fast-track",
  "comments-open-composer",
  "comments-placed-composer",
  "comments-send-model-removed",
  "db",
  "db-path-call-site",
  "db-quota-exceeded",
  "db-realtime",
  "db-snake-codes",
  "desktop",
  "dictation",
  "downloads",
  "downloads-export-request",
  "downloads-extended-types",
  "downloads-no-size-limit",
  "downloads-pdf",
  "downloads-save-on-press",
  "downloads-xlsx",
  "embed",
  "embed-base",
  "endpoints",
  "files",
  "focus-keep",
  "kernel-alive",
  "mcp",
  "mcp-artifact-servers",
  "mcp-call-cache",
  "mcp-describe-connectors",
  "mcp-file-argument",
  "mcp-host-servers",
  "mcp-lazy-consent",
  "mcp-selection-required",
  "mcp-v2",
  "network",
  "notifications",
  "notifications-removed",
  "paste",
  "permissions",
  "permissions-manage",
  "reads",
  "room",
  "room-follow-removed",
  "room-guest-sender",
  "room-join",
  "room-presence-to-claude",
  "room-presence-to-claude-removed",
  "room-send-attach-presence",
  "room-send-deliver",
  "room-send-opens-chat",
  "room-send-starts-session",
  "room-send-to-claude-session",
  "sample",
  "sample-cache",
  "sample-fast",
  "sample-images",
  "sample-incomplete-codes",
  "sample-model",
  "sample-prompt-256k",
  "sample-streaming",
  "sample-tools",
  "scroll-keep",
  "self",
  "self-edit-in-place",
  "self-edit-live-docs",
  "self-sync-regions",
  "speech-speak",
  "speech-speak-removed",
  "top-level",
  "tts",
  "tts-language",
  "tts-rate",
  "user",
  "user-can",
  "user-can-add-people",
  "user-directory",
  "user-guest-ids",
  "user-profile-access",
] as const;

export interface OfficialFrameContractDescriptor {
  readonly version: string;
  readonly claude: true;
  readonly core: readonly string[];
  readonly capabilities: readonly OfficialFrameCapability[];
  readonly changes: readonly string[];
}

const contract0247Capabilities = officialFrame0299Capabilities.filter(
  (cap) => cap !== "desktop" && cap !== "call",
);
const contract0290Capabilities = officialFrame0299Capabilities.filter(
  (cap) => cap !== "call",
);

const contract0247Changes = officialFrame0299Changes.filter(
  (change) =>
    ![
      "desktop",
      "call",
      "artifact-file-limit",
      "downloads-save-on-press",
      "user-profile-access",
      "tts-rate",
      "tts-language",
      "sample-fast",
      "comments-placed-composer",
      "comments-send-model-removed",
      "room-follow-removed",
    ].includes(change),
);
const contract0290Changes = officialFrame0299Changes.filter(
  (change) =>
    ![
      "call",
      "artifact-file-limit",
      "downloads-save-on-press",
      "user-profile-access",
      "tts-language",
      "comments-placed-composer",
      "comments-send-model-removed",
    ].includes(change),
);
const contract0297Changes = officialFrame0299Changes.filter(
  (change) =>
    change !== "downloads-save-on-press" && change !== "user-profile-access",
);

export const officialFrameSupportedContractVersions = [
  "0.2.47",
  "0.2.90",
  "0.2.97",
  "0.2.99",
] as const;

const contractPattern = /^0\.2\.(?:[0-9]|[1-9][0-9])$/;

export function officialFrameContract(
  version: string = officialFrameContractVersion,
): OfficialFrameContractDescriptor | undefined {
  if (!contractPattern.test(version)) return undefined;
  const patch = Number(version.slice(4));
  if (patch >= 99) {
    return {
      version: "0.2.99",
      claude: true,
      core: ["permissions"],
      capabilities: officialFrame0299Capabilities,
      changes: officialFrame0299Changes,
    };
  }
  if (patch >= 97) {
    return {
      version,
      claude: true,
      core: ["permissions"],
      capabilities: officialFrame0299Capabilities,
      changes: contract0297Changes,
    };
  }
  if (patch >= 90) {
    return {
      version,
      claude: true,
      core: ["permissions"],
      capabilities: contract0290Capabilities,
      changes: contract0290Changes,
    };
  }
  return {
    version,
    claude: true,
    core: ["permissions"],
    capabilities: contract0247Capabilities,
    changes: contract0247Changes,
  };
}

export const officialDesignType = {
  slug: "bcd2878f-a88d-4094-a616-8e39d8a5fd8a",
  title: "Design",
};

export const officialSlidesType = {
  slug: "3e9dc3d6-8a10-4143-ac0b-5af4f2b03a61",
  title: "Slides",
};

export const officialWhiteboardType = {
  slug: "b4ef24ed-f310-48cd-8ab3-011fe096f376",
  title: "Whiteboard",
};

export const officialPagesType = {
  slug: "c8f0b311-af6a-4d22-a07b-61eb818fc35d",
  title: "Pages",
};

export const officialDashboardType = {
  slug: "7dfcf06e-b15d-4b48-aeaf-1d6edfc6d7a0",
  title: "Data",
};

export const officialDesignSystemType = {
  slug: "23336be2-ea67-47fa-abc1-ead8c645a326",
  title: "Design System",
};

export const officialMotionType = {
  slug: "cafef8cb-05c3-4c0f-9c4b-e4455f0b7a40",
  title: "Motion",
};

export const officialSheetType = {
  slug: "c8d96734-5e32-4d19-8f44-7bfb7f01b7e0",
  title: "Sheet",
};

export interface OfficialFrameTypeDescriptor {
  readonly slug: string;
  readonly title: string;
  readonly kind: FrameArtifactOutputKind;
  readonly contractVersion: string;
  readonly beta?: boolean;
  readonly opensFullPage?: boolean;
  readonly description?: string;
}

export const officialFrameCreatableTypes: readonly OfficialFrameTypeDescriptor[] =
  [
    {
      slug: officialDesignType.slug,
      title: officialDesignType.title,
      kind: "design",
      contractVersion: officialFrameContractVersion,
      description: "Visual designs, interfaces, and interactive pages.",
    },
    {
      slug: officialSlidesType.slug,
      title: officialSlidesType.title,
      kind: "slides",
      contractVersion: officialFrameContractVersion,
      description: "16:9 and 4:3 presentation decks.",
    },
    {
      slug: officialWhiteboardType.slug,
      title: officialWhiteboardType.title,
      kind: "whiteboard",
      contractVersion: officialFrameContractVersion,
      beta: true,
      opensFullPage: true,
      description: "Boxes, arrows, diagrams, and sticky notes.",
    },
  ] as const;

export const officialFrameTypesBySlug: ReadonlyMap<
  string,
  OfficialFrameTypeDescriptor
> = new Map(
  officialFrameCreatableTypes.map((descriptor) => [descriptor.slug, descriptor]),
);

const officialFrameTypesByKind: ReadonlyMap<
  FrameArtifactOutputKind,
  OfficialFrameTypeDescriptor
> = new Map(
  officialFrameCreatableTypes.map((descriptor) => [descriptor.kind, descriptor]),
);

export function officialFrameTypeBySlug(
  slug: string,
): OfficialFrameTypeDescriptor | undefined {
  return officialFrameTypesBySlug.get(slug.toLowerCase());
}

export function officialFrameTypeForKind(
  kind: FrameArtifactOutputKind,
): OfficialFrameTypeDescriptor | undefined {
  return officialFrameTypesByKind.get(kind);
}

const typesPath = "/api/frame/types";
const galleryPath = "/api/frame/frames";
const createPathPattern =
  /^\/api\/frame\/types\/([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\/create$/;
const uuid = z.uuid();
const normalizedUuid = uuid.transform((value) => value.toLowerCase());
const typeFilter = z.union([
  z.literal("none"),
  z
    .string()
    .transform((value) => value.toLowerCase().split(","))
    .pipe(z.array(uuid)),
]);
const typesQuery = z.strictObject({ org: normalizedUuid });
const createQuery = typesQuery.extend({
  idempotency_key: normalizedUuid.optional(),
});
const galleryQuery = typesQuery.extend({
  limit: z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.int().max(100)),
  thumb: z.literal("1").optional(),
  rel: z.enum(["shared", "viewed"]).optional(),
  empty: z.enum(["exclude", "include"]).optional(),
  view: z.literal("compact").optional(),
  type: typeFilter.optional(),
});

export const officialDesignCreateMaxBytes = 4096;
export const officialDesignCreateBody = z.strictObject({
  title: z.string().trim().min(1).max(200).optional(),
  target_type_version: z.null(),
  entrypoint: z.string().optional(),
});

function query<T>(schema: z.ZodType<T>, search: string): T | undefined {
  const params = new URLSearchParams(search);
  if (params.size !== new Set(params.keys()).size) return undefined;
  const result = schema.safeParse(Object.fromEntries(params));
  return result.success ? result.data : undefined;
}

function matchedCreatableType(
  pathname: string,
): OfficialFrameTypeDescriptor | undefined {
  const match = createPathPattern.exec(pathname);
  return match ? officialFrameTypeBySlug(match[1]) : undefined;
}

const metadataPath = /^\/api\/frame\/(retitle|favorite|viewed)\/([a-f0-9-]{36})$/i;

export function officialFrameMetadata(method: string, path: string) {
  const match = metadataPath.exec(path.split("?", 1)[0]);
  if (!match || !z.uuid().safeParse(match[2]).success) return undefined;
  const operation = match[1];
  if (operation === "retitle" && method === "POST" ||
      operation === "favorite" && (method === "POST" || method === "DELETE") ||
      operation === "viewed" && method === "DELETE")
    return { operation, id: match[2].toLowerCase() };
}

export function officialDesignArtifactKind(method: string, path: string) {
  const pathname = path.split("?", 1)[0];
  if (method === "GET" && pathname === typesPath) return "types";
  if (method === "GET" && pathname === galleryPath) return "list";
  if (method === "POST" && matchedCreatableType(pathname)) return "create";
  return undefined;
}

export function officialDesignArtifactTarget(method: string, path: string) {
  const kind = officialDesignArtifactKind(method, path);
  if (!kind) return undefined;
  const i = path.indexOf("?");
  const pathname = i < 0 ? path : path.slice(0, i);
  const search = i < 0 ? "" : path.slice(i);
  switch (kind) {
    case "types":
      return { kind, query: query(typesQuery, search) } as const;
    case "list":
      return { kind, query: query(galleryQuery, search) } as const;
    case "create": {
      const type = matchedCreatableType(pathname)!;
      return { kind, type, query: query(createQuery, search) } as const;
    }
  }
}

export function isOwnedDesign(
  conversation: Conversation,
  owner: string,
  organization: string,
): conversation is Conversation & {
  blankArtifact: NonNullable<Conversation["blankArtifact"]> & {
    kind: "design";
  };
} {
  return (
    conversation.mode === "chat" &&
    !conversation.archived &&
    !conversation.incognito &&
    conversation.blankArtifact?.kind === "design" &&
    conversation.blankArtifact?.frameType !== "whiteboard" &&
    (!conversation.sessionAuthors ||
      conversation.sessionAuthors.ownerAccountUuid === owner) &&
    (!conversation.projectOrganizationId ||
      conversation.projectOrganizationId === organization)
  );
}

export function isOwnedFrameArtifact(
  conversation: Conversation,
  owner: string,
  organization: string,
  kinds: readonly FrameArtifactOutputKind[] = ["design", "slides", "whiteboard"],
): conversation is Conversation & {
  blankArtifact: NonNullable<Conversation["blankArtifact"]>;
} {
  if (
    conversation.mode !== "chat" ||
    conversation.archived ||
    conversation.incognito ||
    !conversation.blankArtifact
  )
    return false;
  const effectiveKind = blankArtifactEffectiveKind(conversation.blankArtifact);
  if (!kinds.includes(effectiveKind)) return false;
  return (
    (!conversation.sessionAuthors ||
      conversation.sessionAuthors.ownerAccountUuid === owner) &&
    (!conversation.projectOrganizationId ||
      conversation.projectOrganizationId === organization)
  );
}

export function officialFrameTypeForConversation(
  conversation: Conversation,
): OfficialFrameTypeDescriptor | undefined {
  if (!conversation.blankArtifact) return undefined;
  if (conversation.blankArtifact.frameTypeSlug) {
    const bySlug = officialFrameTypeBySlug(
      conversation.blankArtifact.frameTypeSlug,
    );
    if (bySlug) return bySlug;
  }
  return officialFrameTypeForKind(
    blankArtifactEffectiveKind(conversation.blankArtifact),
  );
}

const designProjectPath =
  /^\/design\/p\/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
const whiteboardProjectPath =
  /^\/whiteboard\/p\/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;

export function officialStandaloneDesignDestination(
  url: URL,
  origin: string,
  serviceOrigin = defaultClaudexServiceUrl,
) {
  if (url.origin !== origin) return;
  const noRedirect = url.searchParams.get("noredir") === "1";
  if (url.pathname === "/design" || url.pathname === "/whiteboard") {
    if (noRedirect)
      return `${new URL(url.pathname, serviceOrigin).href}?noredir=1`;
    return;
  }
  if (url.pathname === "/design/settings")
    return new URL("/design/settings", serviceOrigin).href;
  if (
    !designProjectPath.test(url.pathname) &&
    !whiteboardProjectPath.test(url.pathname)
  )
    return;

  const destination = new URL(url.pathname, serviceOrigin);
  if (noRedirect) destination.searchParams.set("noredir", "1");
  if (url.searchParams.get("move") === "review")
    destination.searchParams.set("move", "review");
  return destination.href;
}

export function officialDesignWorkspacePath(pathname: string) {
  if (
    /^\/(?:design|desktop-design|claude-design)\/?$/.test(pathname) ||
    /^\/design\/p\/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\/?$/.test(
      pathname,
    )
  )
    return "/artifacts/design";
  if (
    /^\/(?:whiteboard|whiteboards|claude-whiteboard)\/?$/.test(pathname) ||
    /^\/whiteboard\/p\/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\/?$/.test(
      pathname,
    )
  )
    return "/artifacts/whiteboard";
  if (/^\/design\/settings\/?$/.test(pathname))
    return "/settings/design-systems";
}

export function officialDesignWorkspaceDestination(url: URL, origin: string) {
  if (
    url.origin === origin ||
    /^https:\/\/(?:preview\.)?claude\.(?:ai|com)$/.test(url.origin)
  )
    return officialDesignWorkspacePath(url.pathname);
}

const frameSlugAlphabet =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function officialDesignArtifactRoute(pathname: string, search: string) {
  const codeId = /^\/(?:code|epitaxy)\/artifact\/([^/]+)$/.exec(pathname)?.[1];
  const shortId =
    /^(?:\/epitaxy)?\/artifact\/([1-9A-HJ-NP-Za-km-z]{1,22})$/.exec(
      pathname,
    )?.[1];
  let rawId = codeId;
  if (shortId) {
    let value = 0n;
    for (const letter of shortId)
      value = value * 58n + BigInt(frameSlugAlphabet.indexOf(letter));
    const hex = value.toString(16).padStart(32, "0");
    if (hex.length !== 32) return undefined;
    rawId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const id = normalizedUuid.safeParse(rawId);
  if (!id.success) return undefined;
  const params = new URLSearchParams(search);
  const orgs = params.getAll("org");
  if (orgs.length === 0) return { id: id.data };
  if (orgs.length > 1) return undefined;
  const organization = normalizedUuid.safeParse(orgs[0]);
  if (!organization.success) return undefined;
  return { id: id.data, organization: organization.data };
}

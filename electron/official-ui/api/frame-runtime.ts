import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { artifactNoteKey } from "../../../shared/artifact-notes";
import {
  blankArtifactEffectiveKind,
} from "../../../shared/blank-artifacts";
import {
  isOwnedFrameArtifact,
  officialDesignType,
  officialFrameMetadata,
  officialFrame0299Capabilities,
  officialFrame0299Changes,
  officialFrameContract,
  officialFrameContractVersion,
  officialFrameCreatableTypes,
  officialFrameTypeForConversation,
} from "../../../shared/official-design-artifacts";
import { organizationUuid, reply, type AdapterContext } from "./context";
import {
  designArtifactsRoute,
  type FrameArtifactCreationInput,
} from "./design-artifacts";
import { readBoundedJson, RequestBodyError } from "./request-body";

export type FrameRuntimeContext = Pick<
  AdapterContext,
  | "account"
  | "sessionIdentity"
  | "isCurrent"
  | "frameArtifacts"
  | "listConversations"
  | "log"
  | "call"
>;

export interface FrameRuntimeOptions {
  /** Override multi-kind (Design, Slides, Whiteboard) blank artifact creation. */
  createFrame?: (
    input: FrameArtifactCreationInput,
  ) => Promise<{ slug: string }>;
  /** Let the unified artifactsRoute serve GET /api/frame/artifacts. */
  delegateArtifactsCatalog?: boolean;
  /** Clock provider for deterministic testing. */
  now?: () => number;
}

const uuidSchema = z.uuid().transform((value) => value.toLowerCase());
const nonceTokenSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._-]+$/);

const noncePrepareBody = z.strictObject({
  nonce: nonceTokenSchema,
  kind: z.string().trim().min(1).max(64),
  artifact_id: uuidSchema.optional(),
  capability: z.string().trim().min(1).max(64).optional(),
});

const nonceResolveBody = z.strictObject({
  nonce: nonceTokenSchema,
  kind: z.string().trim().min(1).max(64).optional(),
  reason: z.string().trim().max(200).optional(),
});

const retitleBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  if_unnamed: z.boolean().optional(),
  if_title: z.string().optional(),
});

const bySessionBody = z.strictObject({
  session_ids: z.array(z.string().min(1).max(128)).max(500).optional(),
  conversation_ids: z.array(z.string().min(1).max(128)).max(500).optional(),
  cursor: z.string().max(256).optional(),
});

const syncBody = z.object({
  artifact_id: uuidSchema.optional(),
  slug: uuidSchema.optional(),
  contract_version: z.string().max(32).optional(),
  broker_gen: z.number().int().min(0).optional(),
  revision: z.string().max(128).optional(),
});

const NONCE_TTL_MS = 5 * 60_000;
const MAX_ACTIVE_NONCES = 256;
const READ_TOKEN_TTL_MS = 15 * 60_000;
const MAX_JSON_BYTES = 16 * 1024;

interface NonceRecord {
  nonce: string;
  kind: string;
  owner: string;
  sessionIdentity: unknown;
  artifactId?: string;
  capability?: string;
  status: "prepared" | "committed" | "declined";
  createdAt: number;
  expiresAt: number;
}

interface ShareKeyRecord {
  key: string;
  rotatedAt: number;
}

interface FrameRuntimeState {
  owner: string | undefined;
  identity: unknown;
  nonces: Map<string, NonceRecord>;
  shareKeys: Map<string, ShareKeyRecord>;
  compartments: Map<string, { claimedAt: number; compartment: string }>;
}

const contractRouteRe =
  /^\/api\/frame\/runtime\/contracts\/([0-9]+\.[0-9]+\.[0-9]+)(?:\/index\.json)?$/;
const nonceRouteRe = /^\/api\/frame\/nonce\/(prepare|commit|decline)$/;
const permRouteRe =
  /^\/api\/frame\/perm\/([0-9a-fA-F-]{36})(\/compartment|\/org)?$/;
const compartmentClaimRe = /^\/api\/frame\/compartment-claim\/([0-9a-fA-F-]{36})$/;
const readTokenRe = /^\/api\/frame\/read-token\/([0-9a-fA-F-]{36})$/;
const shareKeyRotateRe = /^\/api\/frame\/share-key\/([0-9a-fA-F-]{36})\/rotate$/;

function createEmptyState(): FrameRuntimeState {
  return {
    owner: undefined,
    identity: undefined,
    nonces: new Map(),
    shareKeys: new Map(),
    compartments: new Map(),
  };
}

function resetIfAccountChanged(
  state: FrameRuntimeState,
  owner: string | undefined,
  identity: unknown,
) {
  if (state.owner !== owner || state.identity !== identity) {
    state.owner = owner;
    state.identity = identity;
    state.nonces.clear();
    state.shareKeys.clear();
    state.compartments.clear();
  }
}

function pruneExpiredNonces(state: FrameRuntimeState, nowMs: number) {
  for (const [key, record] of state.nonces) {
    if (record.expiresAt <= nowMs) state.nonces.delete(key);
  }
  while (state.nonces.size > MAX_ACTIVE_NONCES) {
    const oldest = state.nonces.keys().next().value;
    if (oldest === undefined) break;
    state.nonces.delete(oldest);
  }
}

function validateOrgQuery(
  url: URL,
  expectedOrg: string,
  required = true,
): { ok: true } | { ok: false; status: number; type: string; message: string } {
  const rawOrgs = url.searchParams.getAll("org");
  if (rawOrgs.length === 0) {
    return required
      ? {
          ok: false,
          status: 400,
          type: "invalid_request_error",
          message: "Missing organization parameter.",
        }
      : { ok: true };
  }
  if (rawOrgs.length > 1) {
    return {
      ok: false,
      status: 400,
      type: "invalid_request_error",
      message: "Duplicate organization parameter.",
    };
  }
  const parsed = uuidSchema.safeParse(rawOrgs[0]);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      type: "invalid_request_error",
      message: "Invalid organization parameter.",
    };
  }
  if (parsed.data !== expectedOrg) {
    return {
      ok: false,
      status: 404,
      type: "not_found_error",
      message: "Organization not found.",
    };
  }
  return { ok: true };
}

function isJsonRequest(req: IncomingMessage): boolean {
  return /^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "");
}

function createStatefulFrameRuntime(options: FrameRuntimeOptions = {}) {
  const state = createEmptyState();
  const now = options.now ?? (() => Date.now());

  const handle = async function handle(
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    ctx: FrameRuntimeContext,
    perCallOptions?: FrameRuntimeOptions,
  ): Promise<boolean> {
    const method = (req.method ?? "GET").toUpperCase();
    const pathname = url.pathname;
    if (!pathname.startsWith("/api/frame/")) return false;

    const merged: FrameRuntimeOptions = { ...options, ...perCallOptions };
    const fail = (status: number, type: string, message: string) =>
      reply(res, { type: "error", error: { type, message } }, status);
    const retired = () =>
      fail(409, "invalid_request_error", "The account changed. Reopen the artifact.");

    if (ctx.isCurrent?.() === false) return retired();
    const owner = ctx.account()?.id;
    if (!owner) return fail(401, "authentication_error", "Sign in to continue.");
    const identity = ctx.sessionIdentity?.();
    const org = organizationUuid(owner);
    resetIfAccountChanged(state, owner, identity);

    const current = () =>
      ctx.isCurrent?.() !== false &&
      ctx.account()?.id === owner &&
      ctx.sessionIdentity?.() === identity;

    // 1. Frame Runtime Contract Descriptor (0.2.99 & earlier 0.2.x milestones)
    const contractMatch = contractRouteRe.exec(pathname);
    if (method === "GET" && contractMatch) {
      const descriptor = officialFrameContract(contractMatch[1]);
      if (!descriptor) {
        return fail(
          404,
          "not_found_error",
          `Unknown Frame runtime contract version: ${contractMatch[1]}`,
        );
      }
      return reply(res, descriptor);
    }

    // 2. Delegate /api/frame/types, /api/frame/types/:slug/create, /api/frame/frames
    //    to designArtifactsRoute with Frame 0.2.99 extended types (Design, Slides, Whiteboard).
    if (
      pathname === "/api/frame/types" ||
      pathname === "/api/frame/frames" ||
      /^\/api\/frame\/types\/[^/]+\/create$/.test(pathname)
    ) {
      return designArtifactsRoute(req, res, url, ctx, {
        createFrame: merged.createFrame,
      });
    }

    // 3. GET /api/frame/artifacts — 18.35363.2 artifact lookup & gallery list
    if (
      !merged.delegateArtifactsCatalog &&
      method === "GET" &&
      pathname === "/api/frame/artifacts"
    ) {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      const rel = url.searchParams.get("rel") ?? "all";
      if (rel === "shared") return reply(res, { artifacts: [] });

      const rawIds = url.searchParams.get("ids");
      let idFilter: Set<string> | undefined;
      if (rawIds !== null) {
        const parsedIds: string[] = [];
        for (const item of rawIds.split(",").filter(Boolean)) {
          const parsed = uuidSchema.safeParse(item);
          if (!parsed.success) {
            return fail(400, "invalid_request_error", "Invalid artifact id filter.");
          }
          parsedIds.push(parsed.data);
        }
        idFilter = new Set(parsedIds);
      }

      const rawType = url.searchParams.get("type");
      let typeFilter: Set<string> | undefined;
      if (rawType && rawType !== "none") {
        const parsedTypes: string[] = [];
        for (const item of rawType.split(",").filter(Boolean)) {
          const parsed = uuidSchema.safeParse(item);
          if (!parsed.success) {
            return fail(400, "invalid_request_error", "Invalid artifact type filter.");
          }
          parsedTypes.push(parsed.data);
        }
        typeFilter = new Set(parsedTypes);
      } else if (rawType === "none") {
        return reply(res, { artifacts: [] });
      }

      const rawLimit = url.searchParams.get("limit");
      let limit = 100;
      if (rawLimit !== null) {
        if (!/^[1-9][0-9]*$/.test(rawLimit)) {
          return fail(400, "invalid_request_error", "Invalid limit parameter.");
        }
        limit = Math.min(100, Number(rawLimit));
      }
      const queryText = (url.searchParams.get("q") ?? "").trim().toLowerCase();

      const conversations = await ctx.listConversations();
      if (!current()) return retired();
      const artifacts = conversations
        .filter((conversation) =>
          isOwnedFrameArtifact(conversation, owner, org),
        )
        .map((conversation) => {
          const id = conversation.blankArtifact.id.toLowerCase();
          const descriptor =
            officialFrameTypeForConversation(conversation) ?? officialDesignType;
          const effectiveKind = blankArtifactEffectiveKind(
            conversation.blankArtifact,
          );
          return {
            slug: id,
            uuid: id,
            id,
            conversation_id: conversation.id,
            rel: "mine" as const,
            audience: "owner" as const,
            title: conversation.title,
            deletable: false,
            kind: effectiveKind,
            type_slug: descriptor.slug,
            type_title: descriptor.title,
            contract_version:
              conversation.blankArtifact.contractVersion ??
              officialFrameContractVersion,
            created_at: new Date(
              conversation.blankArtifact.createdAt,
            ).toISOString(),
            updated_at: new Date(
              conversation.updatedAt,
            ).toISOString(),
            updatedAt: new Date(
              conversation.updatedAt,
            ).toISOString(),
          };
        })
        .filter((item) => {
          if (idFilter && !idFilter.has(item.id)) return false;
          if (typeFilter && !typeFilter.has(item.type_slug)) return false;
          if (queryText && !item.title.toLowerCase().includes(queryText))
            return false;
          return true;
        })
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
        .slice(0, limit);

      return reply(res, { artifacts });
    }

    // 4. POST /api/frame/artifacts/by-session
    if (method === "POST" && pathname === "/api/frame/artifacts/by-session") {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      if (!isJsonRequest(req))
        return fail(400, "invalid_request_error", "JSON body required.");
      try {
        const parsed = bySessionBody.safeParse(
          await readBoundedJson(req, MAX_JSON_BYTES),
        );
        if (!current()) return retired();
        if (!parsed.success)
          return fail(400, "invalid_request_error", "Invalid session lookup body.");
        const sessionSet = new Set([
          ...(parsed.data.session_ids ?? []),
          ...(parsed.data.conversation_ids ?? []),
        ]);
        const conversations = await ctx.listConversations();
        if (!current()) return retired();
        const artifacts = conversations
          .filter((conversation) =>
            isOwnedFrameArtifact(conversation, owner, org),
          )
          .filter(
            (conversation) =>
              sessionSet.size === 0 || sessionSet.has(conversation.id),
          )
          .map((conversation) => {
            const descriptor =
              officialFrameTypeForConversation(conversation) ?? officialDesignType;
            return {
              slug: conversation.blankArtifact.id,
              conversation_id: conversation.id,
              title: conversation.title,
              type_slug: descriptor.slug,
              type_title: descriptor.title,
              contract_version:
                conversation.blankArtifact.contractVersion ??
                officialFrameContractVersion,
            };
          });
        return reply(res, { artifacts, pagination: { has_more: false } });
      } catch (error) {
        if (error instanceof RequestBodyError)
          return fail(error.status, "invalid_request_error", error.message);
        throw error;
      }
    }

    // 5. POST /api/frame/nonce/{prepare,commit,decline}
    const nonceMatch = nonceRouteRe.exec(pathname);
    if (method === "POST" && nonceMatch) {
      const orgCheck = validateOrgQuery(url, org, false);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      if (!isJsonRequest(req))
        return fail(400, "invalid_request_error", "JSON body required.");
      const step = nonceMatch[1] as "prepare" | "commit" | "decline";
      try {
        const raw = await readBoundedJson(req, MAX_JSON_BYTES);
        if (!current()) return retired();
        const nowMs = now();
        pruneExpiredNonces(state, nowMs);

        if (step === "prepare") {
          const parsed = noncePrepareBody.safeParse(raw);
          if (!parsed.success)
            return fail(400, "invalid_request_error", "Invalid nonce prepare request.");
          if (state.nonces.has(parsed.data.nonce)) {
            return fail(409, "invalid_request_error", "Nonce already prepared.");
          }
          const record: NonceRecord = {
            nonce: parsed.data.nonce,
            kind: parsed.data.kind,
            owner,
            sessionIdentity: identity,
            artifactId: parsed.data.artifact_id,
            capability: parsed.data.capability,
            status: "prepared",
            createdAt: nowMs,
            expiresAt: nowMs + NONCE_TTL_MS,
          };
          state.nonces.set(record.nonce, record);
          return reply(res, {
            ok: true,
            nonce: record.nonce,
            kind: record.kind,
            expires_at: new Date(record.expiresAt).toISOString(),
            contract_version: officialFrameContractVersion,
          });
        }

        const parsed = nonceResolveBody.safeParse(raw);
        if (!parsed.success)
          return fail(400, "invalid_request_error", `Invalid nonce ${step} request.`);
        const existing = state.nonces.get(parsed.data.nonce);
        if (!existing || existing.expiresAt <= nowMs) {
          return fail(404, "not_found_error", "Nonce not found or expired.");
        }
        if (existing.status !== "prepared") {
          return fail(409, "invalid_request_error", `Nonce already ${existing.status}.`);
        }
        if (parsed.data.kind && parsed.data.kind !== existing.kind) {
          return fail(400, "invalid_request_error", "Nonce kind mismatch.");
        }
        existing.status = step === "commit" ? "committed" : "declined";
        return reply(res, {
          ok: true,
          nonce: existing.nonce,
          kind: existing.kind,
          status: existing.status,
        });
      } catch (error) {
        if (error instanceof RequestBodyError)
          return fail(error.status, "invalid_request_error", error.message);
        throw error;
      }
    }

    // 6. GET/POST/PUT /api/frame/perm/:id{,/compartment,/org}
    const permMatch = permRouteRe.exec(pathname);
    if (permMatch && (method === "GET" || method === "POST" || method === "PUT")) {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      const id = uuidSchema.safeParse(permMatch[1]);
      if (!id.success)
        return fail(400, "invalid_request_error", "Invalid artifact id.");
      const owned = (await ctx.listConversations()).find(
        (c) =>
          isOwnedFrameArtifact(c, owner, org) &&
          c.blankArtifact.id.toLowerCase() === id.data,
      );
      if (!current()) return retired();
      if (!owned)
        return fail(404, "not_found_error", "Artifact not found.");
      const suffix = permMatch[2];
      if (suffix === "/compartment") {
        const claimed = state.compartments.get(id.data);
        return reply(res, {
          artifact_id: id.data,
          compartment: claimed?.compartment ?? "local",
          claimed: Boolean(claimed),
          capabilities: officialFrame0299Capabilities,
        });
      }
      return reply(res, {
        slug: id.data,
        audience: "owner",
        read_mode: "private",
        own_read_mode: "private",
        through_folder: false,
        read: [],
        write: [],
        viewers: [],
        editors: [],
        commenters: [],
        users: [],
      });
    }

    // 7. POST /api/frame/compartment-claim/:id
    const claimMatch = compartmentClaimRe.exec(pathname);
    if (method === "POST" && claimMatch) {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      const id = uuidSchema.safeParse(claimMatch[1]);
      if (!id.success)
        return fail(400, "invalid_request_error", "Invalid artifact id.");
      const owned = (await ctx.listConversations()).find(
        (c) =>
          isOwnedFrameArtifact(c, owner, org) &&
          c.blankArtifact.id.toLowerCase() === id.data,
      );
      if (!current()) return retired();
      if (!owned)
        return fail(404, "not_found_error", "Artifact not found.");
      const claimedAt = now();
      state.compartments.set(id.data, { claimedAt, compartment: "local" });
      return reply(res, {
        claimed: true,
        artifact_id: id.data,
        compartment: "local",
        claimed_at: new Date(claimedAt).toISOString(),
        contract_version: officialFrameContractVersion,
      });
    }

    // 8. GET/POST /api/frame/read-token/:id
    const readTokenMatch = readTokenRe.exec(pathname);
    if ((method === "GET" || method === "POST") && readTokenMatch) {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      const id = uuidSchema.safeParse(readTokenMatch[1]);
      if (!id.success)
        return fail(400, "invalid_request_error", "Invalid artifact id.");
      const owned = (await ctx.listConversations()).find(
        (c) =>
          isOwnedFrameArtifact(c, owner, org) &&
          c.blankArtifact.id.toLowerCase() === id.data,
      );
      if (!current()) return retired();
      if (!owned)
        return fail(404, "not_found_error", "Artifact not found.");
      const expiresAt = now() + READ_TOKEN_TTL_MS;
      return reply(res, {
        token: randomBytes(24).toString("base64url"),
        artifact_id: id.data,
        expires_at: new Date(expiresAt).toISOString(),
        contract_version: officialFrameContractVersion,
      });
    }

    const metadata = officialFrameMetadata(method, pathname);
    if (metadata) {
      const orgCheck = validateOrgQuery(url, org);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      try {
        const rename = metadata.operation === "retitle";
        if (rename && !isJsonRequest(req))
          return fail(400, "invalid_request_error", "JSON body required.");
        const parsed = rename ? retitleBody.safeParse(await readBoundedJson(req, MAX_JSON_BYTES)) : undefined;
        if (parsed && !parsed.success)
          return fail(400, "invalid_request_error", "Invalid retitle payload.");
        if (!current()) return retired();
        const owned = (await ctx.listConversations()).find(
          (c) => isOwnedFrameArtifact(c, owner, org) && c.blankArtifact.id.toLowerCase() === metadata.id,
        );
        if (!current()) return retired();
        if (!owned) return fail(404, "not_found_error", "Artifact not found.");
        if (!parsed) {
          if (metadata.operation === "favorite")
            await ctx.call("pinArtifact", metadata.id, method === "POST");
          else
            await ctx.call("updateArtifactNote", artifactNoteKey(metadata.id), { viewed: false });
          if (!current()) return retired();
          res.writeHead(204, { "Cache-Control": "no-store" });
          res.end();
          return true;
        }
        const { title, if_title, if_unnamed } = parsed.data;
        const previous = owned.title;
        const unnamed = !previous.trim() || /^untitled(?:\s+(?:design|presentation|whiteboard|document|dashboard))?$/i.test(previous.trim());
        if (if_unnamed && !unnamed || if_title !== undefined && if_title !== previous)
          return reply(res, {
            title: previous,
            updated_at: new Date(owned.updatedAt).toISOString(),
            skipped: if_unnamed && !unnamed ? "already_named" : "title_changed",
          });
        const saved = await ctx.call("updateConversation", owned.id, { title }) as { title: string; updatedAt: number };
        if (!current()) return retired();
        if (saved?.title !== title)
          return fail(409, "invalid_request_error", "The artifact title changed.");
        return reply(res, {
          title: saved.title,
          updated_at: new Date(saved.updatedAt).toISOString(),
          replaced_title: previous,
          replaced_title_origin: "rename",
        });
      } catch (error) {
        if (!current()) return retired();
        if (error instanceof RequestBodyError)
          return fail(error.status, "invalid_request_error", error.message);
        return fail(503, "api_error", "The artifact change could not be saved.");
      }
    }

    // 10. POST /api/frame/share-key/:id/rotate
    const rotateMatch = shareKeyRotateRe.exec(pathname);
    if (method === "POST" && rotateMatch) {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      const id = uuidSchema.safeParse(rotateMatch[1]);
      if (!id.success)
        return fail(400, "invalid_request_error", "Invalid artifact id.");
      const owned = (await ctx.listConversations()).find(
        (c) =>
          isOwnedFrameArtifact(c, owner, org) &&
          c.blankArtifact.id.toLowerCase() === id.data,
      );
      if (!current()) return retired();
      if (!owned)
        return fail(404, "not_found_error", "Artifact not found.");
      const rotatedAt = now();
      state.shareKeys.set(id.data, {
        key: randomBytes(32).toString("base64url"),
        rotatedAt,
      });
      return reply(res, {
        rotated: true,
        artifact_id: id.data,
        rotated_at: new Date(rotatedAt).toISOString(),
      });
    }

    // 11. POST /api/frame/sync
    if (method === "POST" && pathname === "/api/frame/sync") {
      const orgCheck = validateOrgQuery(url, org, true);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      if (!isJsonRequest(req))
        return fail(400, "invalid_request_error", "JSON body required.");
      try {
        const parsed = syncBody.safeParse(
          await readBoundedJson(req, MAX_JSON_BYTES),
        );
        if (!current()) return retired();
        if (!parsed.success)
          return fail(400, "invalid_request_error", "Invalid frame sync body.");
        const targetId = parsed.data.artifact_id ?? parsed.data.slug;
        const conversations = (await ctx.listConversations()).filter((c) =>
          isOwnedFrameArtifact(c, owner, org),
        );
        if (!current()) return retired();
        if (
          targetId &&
          !conversations.some(
            (c) => c.blankArtifact.id.toLowerCase() === targetId,
          )
        ) {
          return fail(404, "not_found_error", "Artifact not found.");
        }
        return reply(res, {
          ok: true,
          contract_version: officialFrameContractVersion,
          capabilities: officialFrame0299Capabilities,
          changes: [
            "desktop",
            "call",
            "artifact-file-limit",
            "downloads-save-on-press",
            "user-profile-access",
          ],
          supported_types: officialFrameCreatableTypes.map((t) => ({
            slug: t.slug,
            title: t.title,
            kind: t.kind,
          })),
          broker_gen: parsed.data.broker_gen ?? 1,
          synced_at: new Date(now()).toISOString(),
          revisions: Object.fromEntries(
            conversations
              .filter(
                (c) =>
                  !targetId || c.blankArtifact.id.toLowerCase() === targetId,
              )
              .map((c) => [c.blankArtifact.id.toLowerCase(), String(c.updatedAt)]),
          ),
        });
      } catch (error) {
        if (error instanceof RequestBodyError)
          return fail(error.status, "invalid_request_error", error.message);
        throw error;
      }
    }

    // 12. POST /api/frame/track (bounded local no-op telemetry ack)
    if (method === "POST" && pathname === "/api/frame/track") {
      const orgCheck = validateOrgQuery(url, org, false);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      try {
        if (isJsonRequest(req)) {
          await readBoundedJson(req, MAX_JSON_BYTES);
          if (!current()) return retired();
        }
        return reply(res, { ok: true });
      } catch (error) {
        if (error instanceof RequestBodyError)
          return fail(error.status, "invalid_request_error", error.message);
        throw error;
      }
    }

    // 13. GET /api/frame/resident (local runtime capabilities probe)
    if (method === "GET" && pathname === "/api/frame/resident") {
      const orgCheck = validateOrgQuery(url, org, false);
      if (!orgCheck.ok) return fail(orgCheck.status, orgCheck.type, orgCheck.message);
      return reply(res, {
        resident: true,
        contract_version: officialFrameContractVersion,
        capabilities: officialFrame0299Capabilities,
        changes: officialFrame0299Changes,
        types: officialFrameCreatableTypes.map((t) => ({
          slug: t.slug,
          title: t.title,
          kind: t.kind,
          ...(t.beta ? { beta: true } : {}),
          ...(t.opensFullPage ? { opens_full_page: true } : {}),
        })),
        request_id: randomUUID(),
      });
    }

    return false;
  };
  return handle;
}

/** Create an isolated Frame 0.2.99 runtime route handler with per-adapter state. */
export function createFrameRuntimeHandler(options: FrameRuntimeOptions = {}) {
  return createStatefulFrameRuntime(options);
}

const defaultFrameRuntime = createStatefulFrameRuntime();

/** Exported integration entrypoint for wiring Frame 0.2.99 HTTP routes into the API adapter. */
export async function handleFrameRuntimeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: FrameRuntimeContext,
  options?: FrameRuntimeOptions,
): Promise<boolean> {
  return defaultFrameRuntime(req, res, url, ctx, options);
}

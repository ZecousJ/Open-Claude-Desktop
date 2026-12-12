import { randomUUID } from "node:crypto";
import type { FrameArtifactOutputKind } from "../../../shared/artifact-output";
import {
  blankArtifactCreateInFlightCode,
  blankArtifactCreateUnconfirmedCode,
  blankArtifactDefaultName,
} from "../../../shared/blank-artifacts";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  isOwnedFrameArtifact,
  officialDesignArtifactTarget,
  officialDesignCreateBody,
  officialDesignCreateMaxBytes,
  officialDesignType,
  officialFrameCreatableTypes,
  officialFrameTypeForConversation,
  type OfficialFrameTypeDescriptor,
} from "../../../shared/official-design-artifacts";
import { organizationUuid, reply, type AdapterContext } from "./context";
import { readBoundedJson, RequestBodyError } from "./request-body";

export interface FrameArtifactCreationInput {
  requestId: string;
  kind: FrameArtifactOutputKind;
  typeSlug: string;
  title: string;
  retryInFlight?: true;
}

export interface DesignArtifactsRouteOptions {
  /** Optional multi-kind creator for Design, Slides, and Whiteboard artifacts. */
  createFrame?: (
    input: FrameArtifactCreationInput,
  ) => Promise<{ slug: string }>;
}

type DesignContext = Pick<
  AdapterContext,
  | "account"
  | "sessionIdentity"
  | "isCurrent"
  | "frameArtifacts"
  | "listConversations"
  | "log"
>;

export async function designArtifactsRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: DesignContext,
  options: DesignArtifactsRouteOptions = {},
): Promise<boolean> {
  const target = officialDesignArtifactTarget(
    req.method ?? "GET",
    url.pathname + url.search,
  );
  if (!target) return false;
  const fail = (
    status: number,
    type: string,
    message: string,
    headers?: Record<string, string>,
  ) => reply(res, { type: "error", error: { type, message } }, status, headers);
  const retired = () =>
    fail(409, "invalid_request_error", "The account changed. Reopen Design.");
  if (ctx.isCurrent?.() === false) return retired();
  const owner = ctx.account()?.id;
  if (!owner) return fail(401, "authentication_error", "Sign in to continue.");
  if (!target.query)
    return fail(
      400,
      "invalid_request_error",
      "Invalid Design query parameters.",
    );
  const organization = organizationUuid(owner);
  if (target.query.org !== organization)
    return fail(404, "not_found_error", "Organization not found.");
  const identity = ctx.sessionIdentity?.();
  const current = () =>
    ctx.isCurrent?.() !== false &&
    ctx.account()?.id === owner &&
    ctx.sessionIdentity?.() === identity;

  try {
    const createFrame = options.createFrame ?? ctx.frameArtifacts?.create;
    if (target.kind === "types") {
      return reply(res, {
        types: !createFrame ? [] : officialFrameCreatableTypes.map(
          (item: OfficialFrameTypeDescriptor) => ({
            slug: item.slug,
            title: item.title,
            contract_version: item.contractVersion,
            ...(item.beta ? { beta: true } : {}),
            ...(item.opensFullPage ? { opens_full_page: true } : {}),
          }),
        ),
      });
    }
    if (target.kind === "list") {
      const { limit, rel, type } = target.query;
      if (rel === "shared" || type === "none")
        return reply(res, { frames: [] });
      const allowedSlugs = type ? new Set(type) : undefined;
      if (
        allowedSlugs &&
        !officialFrameCreatableTypes.some((item) => allowedSlugs.has(item.slug))
      )
        return reply(res, { frames: [] });
      const conversations = await ctx.listConversations();
      if (!current()) return retired();
      const frames = conversations
        .filter((conversation) =>
          isOwnedFrameArtifact(conversation, owner, organization),
        )
        .map((conversation) => ({
          conversation,
          descriptor:
            officialFrameTypeForConversation(conversation) ?? officialDesignType,
        }))
        .filter(
          ({ descriptor }) => !allowedSlugs || allowedSlugs.has(descriptor.slug),
        )
        .sort((a, b) => b.conversation.updatedAt - a.conversation.updatedAt)
        .slice(0, limit)
        .map(({ conversation, descriptor }) => ({
          slug: conversation.blankArtifact.id,
          rel: "mine",
          title: conversation.title,
          type_slug: descriptor.slug,
          type_title: descriptor.title,
          created_at: new Date(
            conversation.blankArtifact.createdAt,
          ).toISOString(),
          updatedAt: new Date(conversation.updatedAt).toISOString(),
        }));
      return reply(res, { frames });
    }
    const frameType = target.type;
    if (!createFrame)
      return fail(
        501,
        "feature_not_available",
        `${frameType.title} creation is unavailable on this host.`,
      );
    if (
      !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")
    )
      return fail(
        400,
        "invalid_request_error",
        "Design creation requires JSON.",
      );
    const input = officialDesignCreateBody.safeParse(
      await readBoundedJson(req, officialDesignCreateMaxBytes),
    );
    if (!current()) return retired();
    if (!input.success)
      return fail(
        400,
        "invalid_request_error",
        "Invalid Design creation options.",
      );
    const requestId = target.query.idempotency_key ?? randomUUID();
    const title = input.data.title ?? blankArtifactDefaultName(frameType.kind);
    const { slug } = await createFrame({
      requestId,
      kind: frameType.kind,
      typeSlug: frameType.slug,
      title,
      ...(target.query.idempotency_key && { retryInFlight: true }),
    });
    return current() ? reply(res, { slug }) : retired();
  } catch (error) {
    if (!current()) return retired();
    if (error instanceof RequestBodyError)
      return fail(error.status, "invalid_request_error", error.message);
    if (
      target.kind === "create" &&
      target.query.idempotency_key &&
      error &&
      typeof error === "object" &&
      "code" in error
    ) {
      if (error.code === blankArtifactCreateInFlightCode) {
        return fail(409, "api_error", "This Design is still being created.", {
          "Retry-After": "1",
          "X-Frame-Refusal": "create_in_flight",
        });
      }
      if (error.code === blankArtifactCreateUnconfirmedCode) {
        return fail(
          503,
          "api_error",
          "The Design save could not be confirmed; retry with the same idempotency_key.",
          { "Retry-After": "1" },
        );
      }
    }
    ctx.log("[official-ui] Design request failed", error);
    return fail(
      503,
      "api_error",
      "The Design request could not be confirmed. Try again.",
    );
  }
}

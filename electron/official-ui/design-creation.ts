import { z } from "zod";
import type { CreateBlankArtifactInput } from "../../shared/blank-artifacts";
import type { FrameArtifactCreationInput } from "./api/design-artifacts";
import type { Provider } from "../../shared/types";

export async function createOfficialFrame(
  input: FrameArtifactCreationInput,
  provider: Provider,
  create: (input: CreateBlankArtifactInput) => Promise<unknown>,
) {
  const kind = input.kind === "whiteboard" ? "design" : input.kind;
  const result = await create({
    requestId: input.requestId,
    kind,
    ...(input.kind === "whiteboard" || input.kind === "slides"
      ? { frameType: input.kind }
      : {}),
    name: input.title,
    providerId: provider.id,
    model: provider.model,
    ...(input.retryInFlight && { retryInFlight: true }),
  });
  const {
    conversation: { blankArtifact },
  } = z
    .object({
      conversation: z.object({
        blankArtifact: z.object({
          id: z.uuid(),
          kind: z.literal(kind),
          frameType: z.string().optional(),
        }),
      }),
    })
    .parse(result);
  if ((blankArtifact.frameType ?? blankArtifact.kind) !== input.kind)
    throw Error("The artifact type changed.");
  return { slug: blankArtifact.id };
}

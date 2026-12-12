/** Final outbound effort semantics from trusted cached account catalog only. */
import type { GatewayModelEfforts } from "../../shared/gateway-signals";
import { validGatewayEfforts } from "../../shared/gateway-signals";
import { bundledCodexModelEfforts } from "./codex-model-catalog";

let stripUndeclaredEfforts = false;

export function setStripUndeclaredModelEfforts(enabled: boolean) {
  stripUndeclaredEfforts = enabled;
}

function stripOutboundReasoning(
  request: Record<string, any>,
  stripSummary: boolean,
) {
  const { reasoning_effort: _legacy, ...out } = request;
  const reasoning = request.reasoning;
  const nested =
    reasoning && typeof reasoning === "object" && !Array.isArray(reasoning);
  if (nested) {
    const rest = { ...reasoning };
    delete rest.effort;
    if (stripSummary) delete rest.summary;
    if (Object.keys(rest).length) out.reasoning = rest;
    else delete out.reasoning;
  }
  return out;
}

export function applyGatewayEffort(
  request: Record<string, any>,
  contracts?: readonly GatewayModelEfforts[],
) {
  const reasoning = request.reasoning;
  const nested =
    reasoning && typeof reasoning === "object" && !Array.isArray(reasoning);
  const entries = contracts?.filter((item) => item.model === request.model);
  if (
    !entries ||
    entries.length !== 1 ||
    !validGatewayEfforts(entries[0].efforts)
  ) {
    if (stripUndeclaredEfforts) {
      const bundled =
        typeof request.model === "string"
          ? bundledCodexModelEfforts(request.model)
          : [];
      if (bundled.length === 0) return stripOutboundReasoning(request, true);
    }
    if (nested && !Object.keys(reasoning).length) {
      const { reasoning: _empty, ...out } = request;
      return out;
    }
    return request;
  }
  const allowed = entries[0].efforts;
  if (allowed.length === 0)
    return stripOutboundReasoning(request, stripUndeclaredEfforts);
  for (const effort of [
    nested ? reasoning.effort : undefined,
    request.reasoning_effort,
  ])
    if (
      effort !== undefined &&
      (typeof effort !== "string" || !allowed.includes(effort))
    )
      throw Error(
        "The requested reasoning effort is not supported by this model.",
      );
  if (nested && !Object.keys(reasoning).length) {
    const { reasoning: _empty, ...out } = request;
    return out;
  }
  return request;
}

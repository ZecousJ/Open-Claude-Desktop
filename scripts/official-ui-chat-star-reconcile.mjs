/**
 * Official 18.35363.2 (`ion-dist`) no-op parity module.
 *
 * In 4.4212.0, this patched the gated Hub runtime (`claude_ai_hub_web_delivery`)
 * so `star_conversation` refusals invalidated infinite conversation list queries.
 * In 18.35363.2 `ion-dist`, the Hub runtime is not bundled and standard Chat's
 * `star_conversation` mutation in `shared-8-D3Hz4OMv.js` already rolls back
 * tree/list/search cache entries on error and reconciles active list queries.
 */
export const chatStarReconcileRevision =
  "original-chat-star-infinite-reconcile-v3-official-18-native";
export const chatStarReconcileTarget = "shared-8-D3Hz4OMv.js";
export const chatStarReconcileInputHashes = Object.freeze({});
export const chatStarReconcileOriginalHashes = Object.freeze({});
export const chatStarReconcileBefore =
  '(e.action === "star_conversation" && BP && oo(BP, br), e.modelCannotTake && jP(e.model));';
export const chatStarReconcileAfter = chatStarReconcileBefore;

export function deriveOfficialChatStarReconcile(sources) {
  return sources?.[chatStarReconcileTarget] ?? "";
}

export function deriveOfficialChatStarReconcileModule(_file, source) {
  return source;
}

export function applyOfficialChatStarReconcile(_dirOrIndex) {
  return {
    revision: chatStarReconcileRevision,
    nativeNoop: true,
    reason:
      "18.35363.2 ion-dist omits the gated Hub runtime; standard Chat star_conversation in shared-8-D3Hz4OMv.js reconciles natively.",
    dependencies: [],
    modules: [],
  };
}

export function verifyOfficialChatStarReconcileManifest(
  manifest,
  _files,
  _expectedOutputSha256,
) {
  if (!manifest || manifest.revision !== chatStarReconcileRevision) {
    throw Error("Chat star reconcile manifest mismatch");
  }
}

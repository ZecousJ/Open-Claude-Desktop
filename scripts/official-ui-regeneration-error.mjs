/**
 * Official 18.35363.2 (`ion-dist`) no-op parity module.
 *
 * In 4.4212.0, this patched the gated Connect-RPC Hub timeline chunk
 * (`30d42b21c...`, `o.droppedRetry` / `o.rejectedRetry`) so a settled snapshot
 * retiring a regeneration stub preserved the error notice.
 * In 18.35363.2 `ion-dist`, `claude_ai_hub_web_delivery` is not bundled and
 * standard Chat manages regeneration errors through its native completion store.
 */
export const regenerationErrorRevision =
  "original-regeneration-error-v2-official-18-native";
export const regenerationErrorTarget = "shared-12-kkHdSDrE.js";
export const regenerationErrorInput = "";
export const regenerationErrorBefore = "";
export const regenerationErrorAfter = "";

export function deriveOfficialRegenerationErrorModule(_file, source) {
  return source;
}

export function applyOfficialRegenerationError(_dirOrIndex) {
  return {
    revision: regenerationErrorRevision,
    nativeNoop: true,
    reason:
      "18.35363.2 ion-dist omits the gated Hub Connect-RPC transport where droppedRetry/rejectedRetry lived.",
    modules: [],
  };
}

export function verifyOfficialRegenerationErrorManifest(
  manifest,
  _files,
  _expectedOutput,
) {
  if (!manifest || manifest.revision !== regenerationErrorRevision) {
    throw Error("Regeneration error manifest mismatch");
  }
}

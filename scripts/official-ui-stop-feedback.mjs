/**
 * Official 18.35363.2 (`ion-dist`) no-op parity module.
 *
 * In 4.4212.0, this patched the gated Connect-RPC Hub runtime (`f7dbf2189...`
 * and `30d42b21c...`) so a refused `stop_generation` action settled UI state
 * and emitted the error toast. In 18.35363.2 `ion-dist`, the Hub runtime is not
 * bundled and standard Chat's `/stop_response` mutation (`cb3390bf7-C3rcxmBe.js`)
 * natively clears state on settle and shows the warning toast (`id:"qXv6QhCP/z"`).
 */
export const stopFeedbackRevision = "original-stop-feedback-v2-official-18-native";
export const stopFeedbackMain = "cb3390bf7-C3rcxmBe.js";
export const stopFeedbackHub = "cb3390bf7-C3rcxmBe.js";
export const stopFeedbackInputs = Object.freeze({});
export const stopFeedbackRules = Object.freeze({});

export function deriveOfficialStopFeedbackModule(_file, source) {
  return source;
}

export function applyOfficialStopFeedback(_dirOrIndex) {
  return {
    revision: stopFeedbackRevision,
    nativeNoop: true,
    reason:
      "18.35363.2 ion-dist omits the gated Hub runtime; standard Chat /stop_response handles refused stop feedback natively.",
    modules: [],
  };
}

export function verifyOfficialStopFeedbackManifest(manifest, _files, _outputs) {
  if (!manifest || manifest.revision !== stopFeedbackRevision) {
    throw Error("Stop feedback manifest mismatch");
  }
}

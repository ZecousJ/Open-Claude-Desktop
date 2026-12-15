/**
 * Single-pass in-memory ChunkIndex transform pipeline for Official UI 18.35363.2
 * Slice D (parity scripts) + Slice E (official-web-account-context) + static
 * ESM import/export verification.
 *
 * Shared by `scripts/build-official-ui.mjs` (assembly) and
 * `scripts/official-web-assets.mjs` (offline replay verification) so both execute
 * the exact same deterministic transform sequence with zero drift.
 */
import fs from "node:fs";
import path from "node:path";

import { applyOfficialUiHostCompletion } from "./official-ui-host-completion.mjs";
import { applySupportBundleCopy } from "./official-ui-support-bundle-copy.mjs";
import { applyPrivacyExportCopy } from "./official-ui-privacy-export.mjs";
import { applyPrivacyControls } from "./official-ui-privacy-controls.mjs";
import { applyOfficialUiHostCapabilities } from "./official-ui-host-capabilities.mjs";
import { applyOfficialUiHostMemoryStatus } from "./official-ui-host-memory-status.mjs";
import { applyOfficialUiHostProjectKnowledge } from "./official-ui-host-project-knowledge.mjs";
import { applyOfficialUiHostStaticPreview } from "./official-ui-host-static-preview.mjs";
import { applyOfficialUiHostSecurity } from "./official-ui-host-security.mjs";
import { applyOfficialUiHostDirectorySubmissions } from "./official-ui-host-directory-submissions.mjs";
import { applyOfficialUiHostInstalledPlugins } from "./official-ui-host-installed-plugins.mjs";
import { applyOfficialUiHostSkillSearch } from "./official-ui-host-skill-search.mjs";
import { applyOfficialUiHostCodeCapability } from "./official-ui-host-code-capability.mjs";
import { applyOfficialUiHostCodeConnectorMenu } from "./official-ui-host-code-connector-menu.mjs";
import { applyOfficialUiHostWorkspaceTrust } from "./official-ui-host-workspace-trust.mjs";
import { applyOfficialUiHostFeedbackOutcome } from "./official-ui-host-feedback-outcome.mjs";
import { applyOfficialUiHostCodeFeedback } from "./official-ui-host-code-feedback.mjs";
import { applyOfficialChatStarReconcile } from "./official-ui-chat-star-reconcile.mjs";
import { applyOfficialEditRetry } from "./official-ui-edit-retry.mjs";
import { applyOfficialRegenerationError } from "./official-ui-regeneration-error.mjs";
import { applyOfficialStopFeedback } from "./official-ui-stop-feedback.mjs";
import { applyOfficialChatSearchReadiness } from "./official-ui-chat-search-readiness.mjs";
import { applyOfficialModelPreferenceFeedback } from "./official-ui-model-preference-feedback.mjs";
import { applyOfficialUiHostIncognitoLifecycle } from "./official-ui-host-incognito-lifecycle.mjs";
import { applyOfficialUiHostLaunchDraft } from "./official-ui-host-launch-draft.mjs";
import { applyOfficialUiHostCodeTakeback } from "./official-ui-host-code-takeback.mjs";
import { applyOfficialUiHostCodeError } from "./official-ui-host-code-error.mjs";
import { applyOfficialUiHostProjectMove } from "./official-ui-host-project-move.mjs";
import { applyOfficialUiHostConnectorLimit } from "./official-ui-host-connector-limit.mjs";
import { applyOfficialUiHostListUpdates } from "./official-ui-host-list-updates.mjs";
import { applyOfficialModelCatalogState } from "./official-ui-model-catalog-state.mjs";
import { applyOfficialReplyFeedbackSettlement } from "./official-ui-reply-feedback-settlement.mjs";
import { applyOfficialLegacyQuoteIdentity } from "./official-ui-legacy-quote-identity.mjs";
import { applyDisplayMath } from "./official-ui-display-math.mjs";
import { applyCjkEmphasis } from "./official-ui-cjk-emphasis.mjs";
import { applyOfficialSideQuestionError } from "./official-ui-side-question-error.mjs";
import { applyOfficialUiHostCodeElicitation } from "./official-ui-host-code-elicitation.mjs";
import {
  applyOfficialUiCoworkComputerUse,
  applyOfficialUiCoworkFolder,
  applyOfficialUiCoworkStart,
  applyOfficialUiHostCoworkProject,
} from "./official-ui-host-cowork-project.mjs";
import { applyOfficialUiHostExtensionPreview } from "./official-ui-host-extension-preview.mjs";
import { applyOfficialUiHostSessionExport } from "./official-ui-host-session-export.mjs";
import { applyOfficialUiHostImportedChatResume } from "./official-ui-host-imported-chat.mjs";
import { applyOfficialUiHostRoutineFire } from "./official-ui-host-routine-fire.mjs";
import { applyOfficialUiHostResearchSources } from "./official-ui-host-research-sources.mjs";
import { applyOfficialUiHostMemoryControls } from "./official-ui-host-memory-controls.mjs";
import { applyOfficialUiHostMemoryContext } from "./official-ui-host-memory-context.mjs";
import { applyOfficialIncognitoUploads } from "./official-ui-incognito-uploads.mjs";
import { applyOfficialUiHostSkillInvocation } from "./official-ui-host-skill-invocation.mjs";
import { applyOfficialUiHostCodeAppScope } from "./official-ui-host-code-app-scope.mjs";
import { applySessionKnowledge } from "./official-ui-host-session-knowledge.mjs";
import { applyOfficialUiHostBrowserSettings } from "./official-ui-host-browser-settings.mjs";
import { applyOfficialCodeModes } from "./official-ui-host-code-modes.mjs";
import { applyOfficialChatQueue } from "./official-ui-chat-queue.mjs";
import { applyOfficialUiHostProjectWorkspace } from "./official-ui-host-project-workspace.mjs";
import { applyUnifiedChat, retiredChatPages } from "./official-ui-unified-chat.mjs";
import { applyOfficialUiHostShortcuts } from "./official-ui-host-shortcuts.mjs";
import { applyOfficialWebAccountContext } from "./official-web-account-context.mjs";
import { applyOfficialRemoteCompletionSync } from "./official-ui-remote-completion-sync.mjs";

export const parityPipelineRevision = "claudex-parity-18-v2";

/** Owned Slice D host helper assets shipped alongside transformed assets/v1 modules. */
export const parityOwnedAssets = [
  ["assets/v1/claudex-host-memory-status.js", "scripts/official-host/memory-status.mjs"],
  ["assets/v1/claudex-host-project-knowledge-error.js", "scripts/official-host/project-knowledge-error.mjs"],
  ["assets/v1/claudex-host-static-preview.js", "scripts/official-host/static-preview.mjs"],
  ["assets/v1/claudex-host-artifact-publishing.js", "scripts/official-host/artifact-publishing.mjs"],
  ["assets/v1/claudex-host-project-workspace.js", "scripts/official-host/project-workspace.mjs"],
  ["assets/v1/claudex-host-side-question-error.js", "shared/side-question-errors.mjs"],
];

export const orderedParityPostBrandSteps = [
  ["supportBundleCopy", applySupportBundleCopy],
  ["privacyExportCopy", applyPrivacyExportCopy],
  ["privacyControls", applyPrivacyControls],
  ["hostCapabilities", applyOfficialUiHostCapabilities],
  ["hostMemoryStatus", applyOfficialUiHostMemoryStatus],
  ["hostProjectKnowledge", applyOfficialUiHostProjectKnowledge],
  ["hostStaticPreview", applyOfficialUiHostStaticPreview],
  ["hostSecurity", applyOfficialUiHostSecurity],
  ["hostDirectorySubmissions", applyOfficialUiHostDirectorySubmissions],
  ["hostInstalledPlugins", applyOfficialUiHostInstalledPlugins],
  ["hostSkillSearch", applyOfficialUiHostSkillSearch],
  ["hostCodeCapability", applyOfficialUiHostCodeCapability],
  ["hostCodeConnectorMenu", applyOfficialUiHostCodeConnectorMenu],
  ["hostWorkspaceTrust", applyOfficialUiHostWorkspaceTrust],
  ["hostFeedbackOutcome", applyOfficialUiHostFeedbackOutcome],
  ["hostCodeFeedback", applyOfficialUiHostCodeFeedback],
  ["chatStarReconcile", applyOfficialChatStarReconcile],
  ["editRetry", applyOfficialEditRetry],
  ["regenerationError", applyOfficialRegenerationError],
  ["stopFeedback", applyOfficialStopFeedback],
  ["chatSearchReadiness", applyOfficialChatSearchReadiness],
  ["modelPreferenceFeedback", applyOfficialModelPreferenceFeedback],
  ["incognitoLifecycle", applyOfficialUiHostIncognitoLifecycle],
  ["launchDraft", applyOfficialUiHostLaunchDraft],
  ["codeTakeback", applyOfficialUiHostCodeTakeback],
  ["codeError", applyOfficialUiHostCodeError],
  ["projectMove", applyOfficialUiHostProjectMove],
  ["connectorLimit", applyOfficialUiHostConnectorLimit],
  ["listUpdates", applyOfficialUiHostListUpdates],
  ["modelCatalogState", applyOfficialModelCatalogState],
  ["replyFeedbackSettlement", applyOfficialReplyFeedbackSettlement],
  ["legacyQuoteIdentity", applyOfficialLegacyQuoteIdentity],
  ["cjkEmphasis", applyCjkEmphasis],
  ["displayMath", applyDisplayMath],
  ["sideQuestionError", applyOfficialSideQuestionError],
  ["codeElicitation", applyOfficialUiHostCodeElicitation],
  ["coworkProject", applyOfficialUiHostCoworkProject],
  ["extensionPreview", applyOfficialUiHostExtensionPreview],
  ["sessionExport", applyOfficialUiHostSessionExport],
  ["importedChatResume", applyOfficialUiHostImportedChatResume],
  ["routineFire", applyOfficialUiHostRoutineFire],
  ["researchSources", applyOfficialUiHostResearchSources],
  ["memoryControls", applyOfficialUiHostMemoryControls],
  ["memoryContext", applyOfficialUiHostMemoryContext],
  ["incognitoUploads", applyOfficialIncognitoUploads],
  ["skillInvocation", applyOfficialUiHostSkillInvocation],
  ["codeAppScope", applyOfficialUiHostCodeAppScope],
  ["coworkFolder", applyOfficialUiCoworkFolder],
  ["coworkStart", applyOfficialUiCoworkStart],
  ["sessionKnowledge", applySessionKnowledge],
  ["coworkComputerUse", applyOfficialUiCoworkComputerUse],
  ["browserSettings", applyOfficialUiHostBrowserSettings],
  ["codeModes", applyOfficialCodeModes],
  ["chatQueue", applyOfficialChatQueue],
  ["projectWorkspace", applyOfficialUiHostProjectWorkspace],
  ["unifiedChat", applyUnifiedChat],
  ["hostShortcuts", applyOfficialUiHostShortcuts],
  ["webAccountContext", applyOfficialWebAccountContext],
  ["remoteCompletionSync", applyOfficialRemoteCompletionSync],
];

export { applyOfficialUiHostCompletion, retiredChatPages };

/**
 * Loads all `.js` modules in `directory` once into an in-memory ChunkIndex.
 * Modifications are tracked in `dirty` and flushed explicitly via `flushToDir`.
 */
export function createAssetsChunkIndex(directory, { exclude = new Set() } = {}) {
  const names = fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".js") && !exclude.has(name))
    .sort();
  const map = new Map();
  for (const name of names) {
    map.set(name, fs.readFileSync(path.join(directory, name), "utf8"));
  }
  const files = [...names];
  const dirty = new Set();
  const index = {
    dir: null,
    files,
    map,
    dirty,
    get: (name) => map.get(name),
    has: (name) => map.has(name),
    set: (name, source) => {
      if (!map.has(name)) files.push(name);
      if (map.get(name) !== source) {
        map.set(name, source);
        dirty.add(name);
      }
    },
    entries: () => map.entries(),
    flushToDir: (targetDir, retired = []) => {
      for (const name of dirty) {
        if (!map.has(name)) continue;
        fs.writeFileSync(path.join(targetDir, name), map.get(name));
      }
      dirty.clear();
      for (const name of retired) {
        const full = path.join(targetDir, name);
        if (fs.existsSync(full)) fs.unlinkSync(full);
      }
    },
  };
  return index;
}

/** Runs the Slice D+E post-brand transforms in deterministic order on `index`. */
export function applyOfficialUiParityPostBrand(index) {
  const completed = [];
  for (const [name, fn] of orderedParityPostBrandSteps) {
    fn(index);
    completed.push(name);
  }
  const retired = retiredChatPages.filter((file) => !index.map.has(file));
  return {
    revision: parityPipelineRevision,
    steps: completed,
    retiredFiles: retired,
  };
}

function collectModuleExports(source) {
  const exported = new Set();
  for (const m of source.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const asMatch = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(trimmed);
      if (asMatch) exported.add(asMatch[2]);
      else if (/^[A-Za-z0-9_$]+$/.test(trimmed)) exported.add(trimmed);
    }
  }
  for (const m of source.matchAll(
    /\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g,
  )) {
    exported.add(m[1]);
  }
  if (/\bexport\s+default\b/.test(source)) exported.add("default");
  return exported;
}

/**
 * Verifies every static named `import { ... } from "./..."` across `filesToCheck`
 * resolves to an actual exported binding in the assembled `assets/v1` graph.
 */
export function verifyStaticNamedImports(assetsMap, filesToCheck) {
  const exportCache = new Map();
  const exportsOf = (name) => {
    if (!exportCache.has(name)) {
      const src = assetsMap.get(name);
      exportCache.set(name, src === undefined ? null : collectModuleExports(src));
    }
    return exportCache.get(name);
  };
  let checked = 0;
  for (const file of filesToCheck) {
    const src = assetsMap.get(file);
    if (src === undefined) continue;
    for (const match of src.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*["']\.\/([^"']+)["']/g)) {
      const target = match[2];
      const targetExports = exportsOf(target);
      if (!targetExports) {
        throw new Error(`Missing static ESM import target ${target} referenced by ${file}`);
      }
      for (const part of match[1].split(",")) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const asMatch = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(trimmed);
        const imported = asMatch ? asMatch[1] : trimmed;
        checked += 1;
        if (!targetExports.has(imported)) {
          throw new Error(`Missing static ESM export ${imported} in ${target} imported by ${file}`);
        }
      }
    }
  }
  return checked;
}

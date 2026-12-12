import path from "node:path";

export const editRetryRevision = "original-failed-edit-retry-v3-official-18";
export const editRetryMain = "c1ed6bbed-DRoypHu1.js";
export const editRetryHub = "shared-27-CqODibFK.js";
export const editRetryInputHashes = Object.freeze({});
export const editRetryHubBefore = "";
export const editRetryHubAfter = "";

// The API client separates error.type from details.error_code. An expired
// receipt is an unknown outcome even when there is no secondary error code.
export const editRetryMainBefore =
  'errorCode:y_(r)?void 0:r.errorCode??void 0,statusCode:r.statusCode';
export const editRetryMainAfter =
  editRetryMainBefore + ',claudexUnconfirmed:r.type==="completion_outcome_unknown"';

const rules = [
  [editRetryMainBefore, editRetryMainAfter],
  ['...z.current&&{noRetry:!0}', '...(z.current||n.claudexUnconfirmed)&&{noRetry:!0}'],
];

export function deriveOfficialEditRetryModule(file, source) {
  if (path.basename(file) !== editRetryMain) return source;
  for (const [before, after] of rules) {
    const parts = source.split(before);
    if (parts.length !== 2) throw Error("Chat retry anchor mismatch in " + file);
    source = parts.join(after);
  }
  return source;
}

export function deriveOfficialEditRetry(sources) {
  return Object.fromEntries(Object.entries(sources).map(([file, source]) => [
    file, deriveOfficialEditRetryModule(file, source),
  ]));
}

export function applyOfficialEditRetry(index) {
  const source = index.get(editRetryMain);
  if (!source) throw Error("Missing Chat send module " + editRetryMain);
  index.set(editRetryMain, deriveOfficialEditRetryModule(editRetryMain, source));
  return { revision: editRetryRevision, modules: [{ file: editRetryMain }] };
}

export function verifyOfficialEditRetryManifest(manifest) {
  if (manifest?.revision !== editRetryRevision || manifest.modules?.[0]?.file !== editRetryMain)
    throw Error("Edit retry manifest mismatch");
}

import {
  applyOfficialUiAccountPrefsPatch,
  type OfficialUiAccountPrefsPatch,
  type StoredOfficialUiAccountPrefs,
} from "../../../shared/official-ui-account-prefs";
import type { AdapterContext } from "./context";
import { flushState, readState, writeState } from "./state";

const stateKey = "account-ui-settings";

type Result = {
  status: number;
  body:
    | Record<string, unknown>
    | {
        type: "error";
        error: { type: "invalid_request_error"; message: string };
      };
};

const failed = (status: number, message: string): Result => ({
  status,
  body: { type: "error", error: { type: "invalid_request_error", message } },
});

export function officialUiAccountPrefs(): StoredOfficialUiAccountPrefs {
  const stored = readState<StoredOfficialUiAccountPrefs>(stateKey, {});
  return {
    ...stored,
    dismissed_claudeai_banners: Array.isArray(stored.dismissed_claudeai_banners)
      ? stored.dismissed_claudeai_banners
      : [],
  };
}

export async function saveOfficialUiAccountPrefs(
  ctx: AdapterContext,
  patch: OfficialUiAccountPrefsPatch,
): Promise<Result> {
  if (ctx.readOnly && !ctx.authorizeUiAccountPrefs) {
    return failed(403, "Account preferences are unavailable on this host.");
  }
  let owner: string | undefined;
  let activation: unknown;
  try {
    owner = ctx.account()?.id;
    activation = ctx.sessionIdentity?.();
  } catch {
    return failed(409, "The account activation changed. Reopen settings.");
  }
  if (!owner) return failed(401, "Sign in to change account settings.");
  const current = () => {
    try {
      return (
        ctx.account()?.id === owner &&
        ctx.sessionIdentity?.() === activation &&
        ctx.isCurrent?.() !== false
      );
    } catch {
      return false;
    }
  };
  if (!current()) {
    return failed(409, "The account activation changed. Reopen settings.");
  }
  if (ctx.authorizeUiAccountPrefs) {
    try {
      await ctx.authorizeUiAccountPrefs();
    } catch {
      return current()
        ? failed(403, "Account preference changes are not authorized for this session.")
        : failed(409, "The account activation changed. Reopen settings.");
    }
    if (!current()) {
      return failed(409, "The account activation changed. Reopen settings.");
    }
  }
  try {
    const existing = readState<StoredOfficialUiAccountPrefs>(stateKey, {});
    const { next, wire } = applyOfficialUiAccountPrefsPatch(existing, patch);
    writeState(stateKey, () => next);
    flushState(stateKey);

    if (!current()) {
      return failed(409, "The account activation changed. Reopen settings.");
    }
    return { status: 200, body: wire };
  } catch {
    return current()
      ? failed(503, "The account setting could not be saved. Try again.")
      : failed(409, "The account activation changed. Reopen settings.");
  }
}

import {
  type officialAccountActivation,
  officialActivateAccountPath,
  officialAddAccountPath,
  type officialBrowserAccounts,
  officialBrowserAccountsPath,
} from "../../shared/official-account-menu";
import {
  officialActiveSessionsPage,
  officialActiveSessionsPath,
  officialEndActiveSessionBody,
  officialEndActiveSessionPath,
  sessionPage,
} from "../../shared/official-active-sessions";
import { validLocaleBody } from "../../shared/official-appearance-capability";
import { avatarUploadLimit, avatarUploadTypes } from "../../shared/avatar";
import type {
  OfficialUiReadRequest,
  OfficialUiReadResponse,
} from "../../shared/official-ui-web";
import type { SettingsAccountAPI } from "../../shared/settings-api";
import { z } from "zod";
import { needsSignInAgain, type SignInAPI } from "../../shared/sign-in-api";

const activationBody = z.strictObject({ handle: z.string().optional() });
const emptyBody = z.strictObject({});
const profileUpdateBody = z
  .object({
    full_name: z.string().max(100).optional(),
    display_name: z.string().max(100).optional(),
    work_function: z.string().max(100).nullable().optional(),
    conversation_preferences: z.string().max(10000).optional(),
    cowork_global_instructions: z.string().max(10000).optional(),
  })
  .strict();

export type OfficialProfilePatch = z.infer<typeof profileUpdateBody>;
export type OfficialSignOut = "current" | "all";

export type OfficialFrameAccount = Pick<
  SettingsAccountAPI,
  "activeSessions" | "endActiveSession"
> &
  Pick<SignInAPI, "addAccount"> & {
    browserAccounts(): Promise<ReturnType<typeof officialBrowserAccounts>>;
    switchAccount(
      handle: string,
    ): Promise<ReturnType<typeof officialAccountActivation>>;
    signOut(scope: OfficialSignOut): Promise<void>;
    saveProfile?(patch: OfficialProfilePatch): Promise<void>;
    uploadAvatar?(file: File): Promise<string>;
    deleteAvatar?(): Promise<void>;
  };

export function officialSignOutPath(
  pathname: string,
): OfficialSignOut | undefined {
  if (pathname === "/logout") return "current";
  if (pathname === "/logout/all-sessions") return "all";
}

function refusal(
  message: string,
  status: number,
  type = "invalid_request_error",
) {
  return Response.json({ type: "error", error: { type, message } }, { status });
}

function empty() {
  return new Response(null, { status: 204 });
}

export function officialAccountRequest(
  request: Request,
  url: URL,
  account: OfficialFrameAccount | undefined,
  body: (request: Request, maxBytes?: number) => Promise<Uint8Array | null>,
  read?: (request: OfficialUiReadRequest) => Promise<OfficialUiReadResponse>,
  action?: (request: OfficialUiReadRequest) => Promise<OfficialUiReadResponse>,
): Promise<Response> | undefined {
  const { method } = request;
  const { pathname, search, searchParams } = url;
  const activation = !search && officialActivateAccountPath.exec(pathname);
  const signOut =
    !search &&
    pathname.startsWith("/api/auth/") &&
    officialSignOutPath(pathname.slice("/api/auth".length));
  let operation: (() => Promise<Response>) | undefined;
  const readBody = async (maxBytes?: number) => {
    const raw = await body(request, maxBytes);
    if (!raw) return { status: 413 } as const;
    try {
      const value: unknown = raw.length
        ? JSON.parse(new TextDecoder().decode(raw))
        : {};
      return { status: 200, value, raw } as const;
    } catch {
      return { status: 400 } as const;
    }
  };

  if (
    (method === "PUT" || method === "PATCH") &&
    (pathname === "/api/account_profile" || pathname === "/api/account") &&
    !search &&
    account?.saveProfile &&
    read
  ) {
    operation = async () => {
      const input = await readBody(1024 * 1024);
      if (input.status !== 200)
        return refusal("Invalid profile update.", input.status);
      if (
        method === "PUT" &&
        pathname === "/api/account_profile" &&
        validLocaleBody(input.value) &&
        action
      ) {
        const answer = await action({
          method: "PUT",
          path: pathname,
          body: input.raw,
          contentType: request.headers.get("content-type") ?? "application/json",
        });
        return new Response(new Uint8Array(answer.body), {
          status: answer.status,
          headers: {
            "Content-Type": answer.contentType,
            "Cache-Control": "no-store",
          },
        });
      }
      const parsed = profileUpdateBody.safeParse(input.value);
      if (!parsed.success)
        return refusal("Invalid profile update.", 400);
      request.signal.throwIfAborted();
      await account.saveProfile!(parsed.data);
      request.signal.throwIfAborted();
      const fresh = await read({ method: "GET", path: pathname });
      request.signal.throwIfAborted();
      return new Response(new Uint8Array(fresh.body), {
        status: fresh.status,
        headers: {
          "Content-Type": fresh.contentType,
          "Cache-Control": "no-store",
        },
      });
    };
  } else if (
    method === "POST" &&
    pathname === "/api/account_avatar_image" &&
    !search &&
    account?.uploadAvatar
  ) {
    operation = async () => {
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return refusal("Choose a PNG, JPEG or WebP image.", 400);
      }
      const file = form.get("file");
      if (!(file instanceof File) || !avatarUploadTypes.includes(file.type))
        return refusal("Choose a PNG, JPEG or WebP image.", 400);
      if (file.size > avatarUploadLimit)
        return refusal("The image is too large.", 413);
      request.signal.throwIfAborted();
      try {
        const avatar_image_url = await account.uploadAvatar!(file);
        request.signal.throwIfAborted();
        return Response.json(
          { avatar_image_url },
          { headers: { "Cache-Control": "no-store" } },
        );
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        const message =
          error instanceof Error ? error.message : "Could not save profile photo.";
        const status = /too large/i.test(message) ? 413 : 400;
        return refusal(message, status);
      }
    };
  } else if (
    method === "DELETE" &&
    pathname === "/api/account_avatar_image" &&
    !search &&
    account?.deleteAvatar
  ) {
    operation = async () => {
      await account.deleteAvatar!();
      return empty();
    };
  } else if (method === "GET" && pathname === officialActiveSessionsPath && account) {
    operation = async () => {
      let page;
      try {
        page = sessionPage(searchParams);
      } catch {
        return refusal("Invalid active-session query.", 400);
      }
      const result = officialActiveSessionsPage(
        await account.activeSessions(),
        page,
      );
      request.signal.throwIfAborted();
      return result
        ? Response.json(result, { headers: { "Cache-Control": "no-store" } })
        : refusal("Active sessions are unavailable for this account.", 503);
    };
  } else if (
    method === "POST" &&
    pathname === officialEndActiveSessionPath &&
    !search &&
    account
  ) {
    operation = async () => {
      const input = await readBody();
      if (input.status !== 200)
        return refusal("Choose a valid active session.", input.status);
      const target = officialEndActiveSessionBody.safeParse(input.value);
      if (!target.success)
        return refusal("Choose a valid active session.", 400);
      request.signal.throwIfAborted();
      return (await account.endActiveSession(target.data.session_uuid)).ended
        ? empty()
        : refusal(
            "This session has already ended or changed.",
            404,
            "not_found_error",
          );
    };
  } else if (method === "POST" && signOut) {
    operation = async () => {
      if (!account) return refusal("Sign out is unavailable.", 501);
      await account.signOut(signOut);
      return empty();
    };
  } else if (
    method === "GET" &&
    pathname === officialBrowserAccountsPath &&
    !search &&
    account
  ) {
    operation = async () => {
      const result = await account.browserAccounts();
      request.signal.throwIfAborted();
      return Response.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    };
  } else if (method === "POST" && activation && account) {
    operation = async () => {
      let handle: string;
      try {
        handle = decodeURIComponent(activation[1]);
      } catch {
        return refusal("Choose an account.", 400);
      }
      const input = await readBody();
      if (input.status !== 200)
        return refusal("Choose an account.", input.status);
      const payload = activationBody.safeParse(input.value);
      if (
        !payload.success ||
        (payload.data.handle !== undefined && payload.data.handle !== handle)
      )
        return refusal("Choose an account.", 400);
      const listing = await account.browserAccounts();
      request.signal.throwIfAborted();
      const target = listing.accounts.find((row) => row.handle === handle);
      if (!target)
        return refusal(
          "This account is no longer in this browser.",
          404,
          "account_not_in_browser",
        );
      if (target.state === "sign_in_again")
        return refusal("Sign in again.", 401, "reauth_required");
      try {
        return Response.json(await account.switchAccount(handle));
      } catch (error) {
        if (needsSignInAgain(error))
          return refusal("Sign in again.", 401, "reauth_required");
        throw error;
      }
    };
  } else if (
    method === "POST" &&
    pathname === officialAddAccountPath &&
    !search &&
    account
  ) {
    operation = async () => {
      const input = await readBody();
      if (input.status !== 200 || !emptyBody.safeParse(input.value).success)
        return refusal(
          "Unsupported account request.",
          input.status === 200 ? 400 : input.status,
        );
      const result = await account.browserAccounts();
      request.signal.throwIfAborted();
      if (result.accounts.length >= result.max_accounts)
        return refusal(
          "The browser has reached its account limit.",
          409,
          "account_limit_reached",
        );
      await account.addAccount();
      return empty();
    };
  }

  return operation?.().catch((error: unknown) => {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return refusal("Something went wrong. Please try again.", 503);
  });
}

import { z } from "zod";
import type { SshPrompt } from "../../../shared/ssh-api";
import type { NativeHost } from "./host";
import { sessionAccountScope } from "./session-account-scope";

const kinds = z.enum(["password", "passphrase", "hostkey", "other"]);
const pendingPrompt = z.object({
  id: z.string().uuid(), hostId: z.string(), kind: kinds, text: z.string(),
  fingerprint: z.string().optional(), confirm: z.boolean().optional(), notice: z.boolean().optional(),
});

export interface SshPromptsOptions {
  /** Org/policy setting disabling automatic use and saving of SSH passwords. */
  disableSshSavedPasswords?: () => boolean;
  /** Checks whether a saved password currently exists for `hostId` (even if policy later disabled it). */
  hasSavedPassword?: (hostId: string) => Promise<boolean> | boolean;
  /** Reads the saved password for `hostId` when allowed by policy. */
  readSavedPassword?: (hostId: string) => Promise<string | null> | string | null;
  /** Saves a password for `hostId` when user opts in and policy allows. */
  savePassword?: (hostId: string, password: string) => Promise<void> | void;
  /** Forgets/removes any saved password for `hostId` (always allowed even if policy disabled saving). */
  forgetSavedPassword?: (hostId: string) => Promise<boolean> | boolean;
}

export function registerSshPrompts(
  host: NativeHost,
  options: SshPromptsOptions = {},
) {
  const { ctx } = host;
  const shownPrompts = new Set<string>();
  const declaredKinds = new Set<string>();
  const scope = sessionAccountScope(ctx, () => {
    shownPrompts.clear();
    declaredKinds.clear();
  });
  const savedPasswordsDisabled = () => {
    if (options.disableSshSavedPasswords?.()) return true;
    const rawSettings = ctx.settings?.() as unknown as Record<string, unknown> | undefined;
    return rawSettings?.disableSshSavedPasswords === true;
  };
  const hasSavedPasswordFor = async (hostId: string): Promise<boolean> => {
    if (!hostId) return false;
    if (options.hasSavedPassword) {
      return Boolean(await scope.guard(() => Promise.resolve(options.hasSavedPassword!(hostId))));
    }
    if (ctx.localCall) {
      try {
        return Boolean(await scope.guard(() => ctx.localCall!("sshHasSavedPassword", hostId)));
      } catch {
        return false;
      }
    }
    return false;
  };
  const readSavedPasswordFor = async (hostId: string): Promise<string | null> => {
    if (!hostId || savedPasswordsDisabled()) return null;
    if (options.readSavedPassword) {
      return (await scope.guard(() => Promise.resolve(options.readSavedPassword!(hostId)))) ?? null;
    }
    if (ctx.localCall) {
      try {
        const value = await scope.guard(() => ctx.localCall!("sshReadSavedPassword", hostId));
        return typeof value === "string" && value.length > 0 ? value : null;
      } catch {
        return null;
      }
    }
    return null;
  };
  const forgetSavedPasswordFor = async (hostId: string): Promise<boolean> => {
    if (!hostId) return false;
    if (options.forgetSavedPassword) {
      return Boolean(await scope.guard(() => Promise.resolve(options.forgetSavedPassword!(hostId))));
    }
    if (ctx.localCall) {
      try {
        await scope.guard(() => ctx.localCall!("sshForgetSavedPassword", hostId));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  };
  const prompts = async () => {
    if (ctx.readOnly || ctx.isCurrent?.() === false || !ctx.account() || !ctx.localCall) return [];
    return z.array(pendingPrompt).parse(await scope.guard(() => ctx.localCall!("officialPendingSshPrompts")));
  };
  const project = async (prompt: SshPrompt, queuedBehind: number) => {
    const disabled = savedPasswordsDisabled();
    const hasSaved =
      prompt.kind === "password" || prompt.kind === "passphrase"
        ? await hasSavedPasswordFor(prompt.hostId)
        : false;
    return {
      requestId: prompt.id,
      host: prompt.hostId || "SSH",
      prompt: prompt.text,
      kind: prompt.kind,
      action: "settings",
      queuedBehind,
      ...(hasSaved ? { hasSavedPassword: true, canTrySavedPassword: !disabled } : {}),
      ...(disabled ? { savedPasswordsDisabled: true } : {}),
      ...(prompt.kind === "hostkey" && prompt.fingerprint ? {
        hostKey: {
          name: prompt.text.match(/The authenticity of host '([^']+)'/)?.[1] ?? (prompt.hostId || "SSH"),
          keyType: prompt.text.match(/(\S+) key fingerprint is/)?.[1] ?? "SSH",
          fingerprint: prompt.fingerprint,
          otherNames: [],
          otherNamesTruncated: false,
          target: true,
        },
      } : {}),
    };
  };
  const first = async (all: SshPrompt[]) =>
    all.length ? [await project(all[0], all.length - 1)] : [];
  host.on("LocalSessions.getPendingSSHPasswordRequests", () => scope.run(async () => first(await prompts())));
  host.on("LocalSessions.respondToSSHPassword", (id: unknown, raw: unknown, rawRemember?: unknown) => scope.run(async () => {
    const request = z.string().uuid().parse(id);
    const answer = z.string().max(4096).nullish().parse(raw) ?? null;
    const remember = z.boolean().optional().parse(rawRemember);
    const prompt = (await prompts()).find((value) => value.id === request);
    if (!prompt) return;
    if (answer !== null && prompt.kind === "hostkey" && prompt.fingerprint !== answer)
      throw Error("The SSH host key changed. Retry the connection.");
    await scope.guard(() => ctx.localCall!("sshAnswerPrompt", request, answer));
    shownPrompts.delete(request);
    if (
      remember === true &&
      answer !== null &&
      answer.length > 0 &&
      (prompt.kind === "password" || prompt.kind === "passphrase") &&
      !savedPasswordsDisabled()
    ) {
      if (options.savePassword) {
        await scope.guard(() => Promise.resolve(options.savePassword!(prompt.hostId, answer)));
      } else if (ctx.localCall) {
        await scope.guard(() => ctx.localCall!("sshSavePassword", prompt.hostId, answer)).catch(() => {});
      }
    }
  }));
  host.on("LocalSessions.trySavedSSHPassword", (id: unknown) => scope.run(async () => {
    if (savedPasswordsDisabled()) return false;
    const request = z.string().uuid().parse(id);
    const prompt = (await prompts()).find((value) => value.id === request);
    if (!prompt || (prompt.kind !== "password" && prompt.kind !== "passphrase")) {
      return false;
    }
    const saved = await readSavedPasswordFor(prompt.hostId);
    if (!saved) return false;
    await scope.guard(() => ctx.localCall!("sshAnswerPrompt", request, saved));
    shownPrompts.delete(request);
    return true;
  }));
  host.on("LocalSessions.forgetSavedSSHPassword", (rawHostId: unknown) => scope.run(async () => {
    const hostId = z.string().min(1).max(256).parse(rawHostId);
    return forgetSavedPasswordFor(hostId);
  }));
  host.on("LocalSessions.getSSHAuthSummary", (rawConfig: unknown) => scope.run(async () => {
    const config = z.object({ id: z.string().optional(), sshHost: z.string().optional(), hostId: z.string().optional() }).passthrough().parse(rawConfig);
    const hostId = config.hostId ?? config.id ?? config.sshHost ?? "";
    const disabled = savedPasswordsDisabled();
    const hasSavedPassword = await hasSavedPasswordFor(hostId);
    return {
      hostId,
      hasSavedPassword,
      canForgetSavedPassword: hasSavedPassword,
      savedPasswordsDisabled: disabled,
    };
  }));
  host.on("LocalSessions.ackSSHPasswordRequestShown", (id: unknown) => {
    shownPrompts.add(z.string().uuid().parse(id));
  });
  host.on("LocalSessions.reportSSHPasswordPromptHidden", (id: unknown, rawFolded?: unknown) => {
    z.boolean().optional().parse(rawFolded);
    shownPrompts.delete(z.string().uuid().parse(id));
  });
  host.on("LocalSessions.declareSSHPromptKinds", (rawKinds: unknown) => {
    for (const kind of z.array(z.string().max(64)).max(32).parse(rawKinds)) {
      declaredKinds.add(kind);
    }
  });
  const present = () => scope.run(async () => {
    const [prompt] = await first(await prompts());
    if (prompt) host.emit("LocalSessions", "onSSHPasswordRequired", prompt);
  });
  return ctx.onEvent((event) => {
    if (event.type === "ssh-prompt-closed") {
      shownPrompts.delete(event.id);
      host.emit("LocalSessions", "onSSHPasswordRequestWithdrawn", { requestId: event.id, reason: "resolved" });
    } else if (event.type !== "ssh-prompt") return;
    void present().catch((error) => ctx.log("SSH prompt update failed", String(error)));
  });
}

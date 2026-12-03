import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import type { Attachment } from "../../shared/types";
import type { ClientPolicy } from "../../shared/client-policy";
import { resolveOwnedCodeAttachment } from "./composer-files";
import { readOwnedAttachment } from "../ipc/owned-turn-attachment";
import type { CodexRPC } from "./rpc";

/** Copies selected originals to the connected host without exposing desktop paths. */
export async function stageRemoteCodeAttachments(input: {
  storeRoot: string;
  conversationId: string;
  attachments: readonly Attachment[];
  policy: ClientPolicy;
  directory: string | undefined;
  rpc: Pick<CodexRPC, "call">;
  current: () => boolean;
}): Promise<ReadonlyMap<string, string>> {
  const folder = path.join(input.storeRoot, "attachments");
  const ownedRoot = fs.existsSync(folder) ? fs.realpathSync(folder) : undefined;
  const files = input.attachments.filter(file => {
    if (file.kind === "file") return true;
    if (file.kind === "image" || file.github || !ownedRoot) return false;
    return fs.realpathSync(file.path).startsWith(ownedRoot + path.sep);
  });
  if (!files.length) return new Map();
  if (!input.directory || !path.posix.isAbsolute(input.directory))
    throw Error("The remote Code attachment store is unavailable. Reconnect and try again.");
  const check = () => {
    if (!input.current()) throw Error("The Code session changed before its files were transferred.");
  };
  check();
  const originals = files.map(file => {
    const owned = resolveOwnedCodeAttachment(input.storeRoot, file, input.policy);
    const read = readOwnedAttachment(input.storeRoot, [owned]);
    if (!read) throw Error("The selected Code attachment is no longer available. Select it again.");
    return read;
  });
  if (originals.reduce((total, file) => total + file.data.byteLength, 0) > 64 * 1024 * 1024)
    throw Error("Combined attachments exceed 64 MB.");
  const account = Buffer.from(path.basename(input.storeRoot)).toString("base64url");
  const conversation = Buffer.from(input.conversationId).toString("base64url");
  const batch = path.posix.join(input.directory, account, conversation, randomUUID());
  const paths = new Map<string, string>();
  try {
    for (const { attachment, data } of originals) {
      check();
      const folder = path.posix.join(batch, attachment.id);
      await input.rpc.call("fs/createDirectory", { path: folder, recursive: true });
      check();
      const remote = path.posix.join(folder, attachment.name);
      await input.rpc.call("fs/writeFile", { path: remote, dataBase64: Buffer.from(data).toString("base64") });
      check();
      paths.set(attachment.id, remote);
    }
  } catch (error) {
    await input.rpc.call("fs/remove", { path: batch, recursive: true, force: true }).catch(() => {});
    throw error;
  }
  return paths;
}

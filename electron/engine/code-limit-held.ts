import { z } from "zod";
import type { Conversation, PublicAccount } from "../../shared/types";
import { inAdapterScope, type AdapterScope } from "../official-ui/api/scope";
import { flushState, readState, writeState } from "../official-ui/api/state";
import { codeSessionState } from "../official-ui/native/code-session-state";

const stateKey = "code-limit-held";
const maxPerSession = 64;
export const heldMessage = z.object({
  sessionId: z.string(),
  uuid: z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i),
  text: z.string(),
  images: z
    .array(
      z.object({
        base64: z.string(),
        mimeType: z.string(),
        filename: z.string().optional(),
      }),
    )
    .optional(),
  pageState: z.string(),
});
export type HeldMessage = z.infer<typeof heldMessage>;
type Entry = { page?: object; message: HeldMessage };

function alreadySent(c: Conversation, uuid: string) {
  return (
    c.turns.some(
      (turn) =>
        turn.officialCodeEventId === uuid ||
        turn.items.some(
          (item) =>
            item.type === "userMessage" &&
            (item.officialCodeEventId === uuid || item.clientId === uuid),
        ),
    ) ||
    c.cloudSpawnedTasks?.some((link) => link.messageUuid === uuid) ||
    c.codeNewTask?.nativeInput?.uuid === uuid
  );
}

/** A live page owns its draft until navigation. Only the wire payload survives a restart. */
export function codeLimitHeld(
  scope: AdapterScope,
  owner: PublicAccount,
  session: (sessionId: string) => Conversation | undefined,
) {
  let maySave = false;
  let entries: Entry[] = inAdapterScope(scope, () =>
    readState<HeldMessage[]>(stateKey, []).map((message) => ({ message })),
  );

  const save = (next: Entry[]) => {
    inAdapterScope(scope, () => {
      writeState(stateKey, () => next.map((entry) => entry.message));
      flushState(stateKey);
    });
    entries = next;
  };
  const clear = () => {
    maySave = false;
    if (entries.length) save([]);
  };
  const reconcile = () => {
    if (!entries.length) return;
    const queued = codeSessionState({
      account: () => owner,
      stateDirectory: () => scope.stateBase!,
    }).read();
    const next = entries.filter(({ message: { sessionId, uuid } }) => {
      const c = session(sessionId);
      if (!c || alreadySent(c, uuid)) return false;
      return (
        !queued.queues.some(
          ([key, rows]) =>
            key === c.id && rows.some((row) => row.uuid === uuid),
        ) &&
        !queued.messageIds.some(
          ([key, ids]) =>
            key === c.id && ids.some(([, value]) => value === uuid),
        ) &&
        !queued.commandReceipts?.some(
          ([key, receipts]) =>
            key === c.id && receipts.some(([id]) => id === uuid),
        )
      );
    });
    if (next.length !== entries.length) save(next);
  };

  return {
    clear,
    maySave(allowed: boolean) {
      if (!allowed) clear();
      else maySave = true;
    },
    set(page: object, sessionId: string, messages: HeldMessage[]) {
      if (!maySave && messages.length) return;
      const c = session(sessionId);
      const next = entries.filter(
        (entry) => entry.page !== page || entry.message.sessionId !== sessionId,
      );
      if (c) {
        const seen = new Set(
          next
            .filter((entry) => entry.message.sessionId === sessionId)
            .map((entry) => entry.message.uuid),
        );
        for (const message of messages) {
          if (seen.size >= maxPerSession) break;
          if (seen.has(message.uuid) || alreadySent(c, message.uuid)) continue;
          seen.add(message.uuid);
          next.push({ page, message: { ...message, sessionId } });
        }
      }
      save(next);
    },
    take(page: object) {
      reconcile();
      const result: HeldMessage[] = [];
      for (const entry of entries) {
        if (entry.page) continue;
        entry.page = page;
        result.push(entry.message);
      }
      return result;
    },
    leave(page: object) {
      for (const entry of entries) {
        if (entry.page === page) entry.page = undefined;
      }
    },
    unclaimed(sessionId: string) {
      return entries.some(
        (entry) => !entry.page && entry.message.sessionId === sessionId,
      );
    },
    prune(changedId?: string) {
      if (!entries.length) return;
      const changed = changedId && `local_${changedId}`;
      const next = entries.filter(({ message }) => {
        if (changed && message.sessionId !== changed) return true;
        const c = session(message.sessionId);
        return c && !alreadySent(c, message.uuid);
      });
      if (next.length !== entries.length) save(next);
    },
  };
}

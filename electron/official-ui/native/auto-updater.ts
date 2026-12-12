import { z } from "zod";
import {
  normalizeReleaseChannel,
  parseReleaseChannel,
  type ReleaseChannel,
} from "../../../shared/update-policy";
import { mainState } from "../../app/main-state";
import { isOutboxTurn } from "../../ssh/outbox";
import {
  getActiveReleaseChannel,
  getUpdaterRuntimeBridge,
  setActiveReleaseChannel,
  setActiveVoiceCallLive,
} from "../../updates/updater";
import type { NativeHost } from "./host";

export type AncientJournalResult =
  | "stable"
  | "latest"
  | "unavailable"
  | "busy"
  | "cancelled"
  | "failed";

export interface AncientJournalState {
  available: boolean;
  value: ReleaseChannel;
  unsupportedCode?: "msix_required";
}

export interface AutoUpdaterOptions {
  getReleaseChannel?: () => ReleaseChannel;
  persistReleaseChannel?: (channel: ReleaseChannel) => boolean | Promise<boolean>;
  applyReleaseChannel?: (channel: ReleaseChannel) => void | Promise<void>;
  isReleaseChannelAvailable?: () => boolean;
  unsupportedCode?: () => "msix_required" | undefined;
  setVoiceCallLive?: (live: boolean) => void;
  confirmChannelSwitch?: (
    channel: ReleaseChannel,
  ) => Promise<"confirmed" | "declined" | "busy">;
  now?: () => number;
  settleDelayMs?: number;
}

const maxChannelSwitchesPerMinute = 4;
const channelSwitchWindowMs = 60_000;
const defaultSettleDelayMs = 10_000;

function updaterState() {
  const update = getUpdaterRuntimeBridge()?.appUpdater()?.status();
  if (!update?.supported || update.phase === "up-to-date")
    return { status: "idle" };

  switch (update.phase) {
    case "checking":
    case "downloading":
      return { status: update.phase, isManualCheck: update.manual ?? false };
    case "ready":
      return {
        status: update.retry ? "install-failed" : "ready",
        version: update.version,
        versionNumber: update.version,
      };
    case "error":
      return { status: "error", errorMessage: update.error };
    case "idle":
      return { status: "idle" };
  }
}

function sessionWork() {
  const running = [];
  let working = 0;
  let withShells = 0;
  for (const session of mainState.store?.conversations ?? []) {
    if (
      session.archived ||
      (session.mode !== "code" && session.mode !== "cowork")
    )
      continue;
    const hasTurn = session.turns.some(
      (turn) => turn.status === "inProgress" && !isOutboxTurn(turn),
    );
    const hasShell = !!mainState.terminals?.busy(session.id).length;
    if (hasTurn) working++;
    if (hasShell) withShells++;
    if (hasTurn || hasShell) {
      running.push({
        sessionId: `local_${session.id}`,
        title: session.title,
        kind: session.mode,
      });
    }
  }
  return { running, working, withShells };
}

export function registerAutoUpdater(
  host: NativeHost,
  options: AutoUpdaterOptions = {},
) {
  const domain = "AutoUpdater";
  const bridge = () => getUpdaterRuntimeBridge();
  const store = host.store(domain, "updaterState", updaterState());
  const unsubscribe = bridge()?.onAppUpdateStatus(() => store.set(updaterState())) ?? (() => {});

  const readChannel = () =>
    normalizeReleaseChannel(
      options.getReleaseChannel
        ? options.getReleaseChannel()
        : (bridge()?.getReleaseChannel() ?? getActiveReleaseChannel()),
    );
  const persistChannel = (channel: ReleaseChannel) =>
    options.persistReleaseChannel
      ? options.persistReleaseChannel(channel)
      : bridge()
        ? bridge()!.setReleaseChannel(channel, { applyNow: false })
        : (setActiveReleaseChannel(channel), true);
  const applyChannel = (channel: ReleaseChannel) =>
    options.applyReleaseChannel
      ? options.applyReleaseChannel(channel)
      : bridge()?.applyReleaseChannelToUpdater(channel);
  const channelAvailable = () =>
    options.isReleaseChannelAvailable
      ? options.isReleaseChannelAvailable()
      : (bridge()?.isReleaseChannelAvailable() ?? true);
  const unsupportedCode = () =>
    options.unsupportedCode
      ? options.unsupportedCode()
      : bridge()?.releaseChannelUnsupportedCode();
  const updateVoiceCallLive = (live: boolean) =>
    options.setVoiceCallLive
      ? options.setVoiceCallLive(live)
      : bridge()
        ? bridge()!.setVoiceCallLive(live)
        : setActiveVoiceCallLive(live);
  const now = options.now ?? (() => Date.now());
  const settleDelayMs = options.settleDelayMs ?? defaultSettleDelayMs;

  let timer: NodeJS.Timeout | undefined;
  function cancelPendingRestart() {
    clearInterval(timer);
    timer = undefined;
  }

  let channelQueue: Promise<unknown> = Promise.resolve();
  const recentSwitches: number[] = [];
  let pendingSettle:
    | {
        previous: ReleaseChannel;
        timer: ReturnType<typeof setTimeout>;
      }
    | undefined;

  const enqueue = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const next = channelQueue.then(fn);
    channelQueue = next.catch(() => undefined);
    return next;
  };

  const clearPendingSettle = () => {
    if (!pendingSettle) return;
    clearTimeout(pendingSettle.timer);
    pendingSettle = undefined;
  };

  const settleNow = async () => {
    const active = pendingSettle;
    if (!active) return;
    clearPendingSettle();
    const current = readChannel();
    if (current !== active.previous && channelAvailable()) {
      await applyChannel(current);
    }
  };

  const armSettle = (previous: ReleaseChannel) => {
    clearPendingSettle();
    const entry = {
      previous,
      timer: setTimeout(() => {
        void enqueue(() => settleNow());
      }, settleDelayMs),
    };
    entry.timer.unref?.();
    pendingSettle = entry;
  };

  host.on(`${domain}.checkForUpdates`, async (manual: unknown) => {
    await bridge()?.appUpdater()?.check({ manual: manual === true });
  });
  host.on(`${domain}.getRunningLocalSessions`, () => sessionWork().running);
  host.on(
    `${domain}.getRunningLocalSessionCount`,
    () => sessionWork().running.length,
  );
  host.on(`${domain}.getLocalSessionWorkCounts`, () => {
    const { working, withShells } = sessionWork();
    return { working, withShells };
  });
  host.on(`${domain}.restartToUpdate`, () => {
    cancelPendingRestart();
    if (bridge()?.appUpdater()?.status().phase !== "ready") return false;
    bridge()?.relaunchToUpdate({ interrupt: sessionWork().running.length > 0 });
    return true;
  });
  host.on(`${domain}.restartToUpdateWhenIdle`, (skipShells: unknown) => {
    cancelPendingRestart();
    if (bridge()?.appUpdater()?.status().phase !== "ready") return false;
    const whenIdle = () => {
      if (bridge()?.appUpdater()?.status().phase !== "ready") {
        cancelPendingRestart();
        return;
      }
      if (
        mainState.engine?.isBusy() ||
        (skipShells !== true && sessionWork().withShells > 0)
      )
        return;
      cancelPendingRestart();
      bridge()?.relaunchToUpdate();
    };
    timer = setInterval(whenIdle, 1000);
    timer.unref();
    whenIdle();
    return true;
  });
  host.on(`${domain}.cancelPendingRestart`, cancelPendingRestart);
  host.on(`${domain}.setVoiceCallLive`, (live: unknown) => {
    updateVoiceCallLive(z.boolean().parse(live));
  });
  host.on(`${domain}.ancientJournalState`, (): AncientJournalState => {
    const available = channelAvailable();
    const code = unsupportedCode();
    return {
      available,
      value: available ? readChannel() : "stable",
      ...(code ? { unsupportedCode: code } : {}),
    };
  });
  host.on(
    `${domain}.requestAncientJournal`,
    (value: unknown): Promise<AncientJournalResult> =>
      enqueue(async (): Promise<AncientJournalResult> => {
        const target = parseReleaseChannel(value);
        if (!target || !channelAvailable()) return "unavailable";
        const current = readChannel();
        if (target === current) return target;
        const ts = now();
        while (
          recentSwitches.length > 0 &&
          ts - recentSwitches[0] >= channelSwitchWindowMs
        ) {
          recentSwitches.shift();
        }
        const isRevert =
          pendingSettle !== undefined && target === pendingSettle.previous;
        if (
          recentSwitches.length >= maxChannelSwitchesPerMinute &&
          !isRevert
        ) {
          return "busy";
        }
        if (options.confirmChannelSwitch) {
          const decision = await options.confirmChannelSwitch(target);
          if (decision !== "confirmed")
            return decision === "declined" ? "cancelled" : "busy";
          if (!channelAvailable()) return "unavailable";
        }
        const prior = pendingSettle?.previous ?? current;
        const deferSettle = target !== "stable" && target !== prior;
        const hadPending = pendingSettle !== undefined;
        if (deferSettle) armSettle(prior);
        let saved = false;
        try {
          saved = await persistChannel(target);
        } catch {
          saved = false;
        }
        if (!saved) {
          if (deferSettle && !hadPending) clearPendingSettle();
          return "failed";
        }
        recentSwitches.push(now());
        if (!deferSettle) {
          clearPendingSettle();
          if (target !== prior) await applyChannel(target);
        }
        return target;
      }),
  );
  host.on(`${domain}.settleAncientJournal`, () =>
    enqueue(() => settleNow()),
  );

  return () => {
    cancelPendingRestart();
    clearPendingSettle();
    unsubscribe();
  };
}

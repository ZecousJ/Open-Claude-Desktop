import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import {
  defaultReleaseChannel,
  normalizeReleaseChannel,
  parseReleaseChannel,
  parseUpdatePolicy,
  updateDeviceQuery,
  type ReleaseChannel,
} from "../shared/update-policy";
import {
  releaseChannels as extrasChannels,
  normalizeReleaseChannel as extrasNormalize,
} from "../shared/settings-extras";
import {
  AppUpdater,
  isActiveVoiceCallLive as isVoiceCallLive,
  readStoredReleaseChannel,
  setActiveVoiceCallLive as setVoiceCallLive,
  writeStoredReleaseChannel,
} from "../electron/updates/updater";
import { NativeAppUpdater, squirrelFeedUrl } from "../electron/updates/native";
import { writeStaged, readStaged } from "../electron/updates/staging";
import { aboutWindowAncientJournal } from "../electron/app/about-window";
import { registerAutoUpdater } from "../electron/official-ui/native/auto-updater";
import {
  registerPreferences,
  setPreferencesReleaseChannelBridge,
} from "../electron/official-ui/native/preferences";
import { flushState, setStateDir } from "../electron/official-ui/api/state";
import { inAdapterScope, newAdapterScope } from "../electron/official-ui/api/scope";
import { organizationUuid, type AdapterContext } from "../electron/official-ui/api/context";
import {
  computeMonthlyRecap,
  estimateSessionTimeMs,
  reflectionsRoute,
} from "../electron/official-ui/api/reflections";
import type { Conversation, Project } from "../shared/types";

function makeTempDir(t: test.TestContext, prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fakeReqRes(
  method: string,
  reqPath: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  const req = Readable.from(payload ? [Buffer.from(payload, "utf8")] : []) as unknown as http.IncomingMessage;
  req.method = method;
  req.url = reqPath;
  req.headers = {
    ...(body !== undefined ? { "content-type": "application/json" } : {}),
    ...headers,
  };

  let statusCode = 200;
  let responseHeaders: Record<string, unknown> = {};
  const chunks: Buffer[] = [];
  let ended = false;
  const res = {
    destroyed: false,
    get writableEnded() {
      return ended;
    },
    writeHead(status: number, hdrs: Record<string, unknown> = {}) {
      statusCode = status;
      responseHeaders = hdrs;
      return res;
    },
    end(data?: string | Buffer | Uint8Array) {
      if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
      ended = true;
    },
    once() {},
    off() {},
  } as unknown as http.ServerResponse;

  return {
    req,
    res,
    result() {
      const raw = Buffer.concat(chunks).toString("utf8");
      return {
        status: statusCode,
        headers: responseHeaders,
        raw,
        json: raw ? JSON.parse(raw) : undefined,
      };
    },
  };
}

test("release channel helpers parse, normalize, and pass channel in update queries", () => {
  assert.deepEqual(extrasChannels, ["stable", "latest"]);
  assert.equal(defaultReleaseChannel, "stable");
  assert.equal(parseReleaseChannel("stable"), "stable");
  assert.equal(parseReleaseChannel("latest"), "latest");
  assert.equal(parseReleaseChannel("nightly"), undefined);
  assert.equal(normalizeReleaseChannel("bogus"), "stable");
  assert.equal(extrasNormalize("latest"), "latest");

  const policy = parseUpdatePolicy({ releaseChannel: "latest" });
  assert.equal(policy.releaseChannel, "latest");
  const legacy = parseUpdatePolicy({ ancientJournal: "latest" });
  assert.equal(legacy.releaseChannel, "latest");
  assert.equal(parseUpdatePolicy({ releaseChannel: "beta" }).releaseChannel, undefined);

  const withoutChannel = updateDeviceQuery({
    deviceId: "dev-1",
    version: "1.0.0",
    osVersion: "15.0",
  });
  assert.equal(withoutChannel.get("channel"), null);

  const withChannel = updateDeviceQuery({
    deviceId: "dev-1",
    version: "1.0.0",
    osVersion: "15.0",
    channel: "latest",
  });
  assert.equal(withChannel.get("channel"), "latest");

  const feed = new URL(
    squirrelFeedUrl("https://updates.example.com/feed", {
      deviceId: "dev-1",
      version: "1.0.0",
      osVersion: "15.0",
      channel: "latest",
    }),
  );
  assert.equal(feed.searchParams.get("channel"), "latest");
});

test("release channel persistence, voice call hold, about channel, and updater channel switching", (t) => {
  const userData = makeTempDir(t, "claudex-channel-");
  assert.equal(readStoredReleaseChannel(userData), undefined);
  writeStoredReleaseChannel(userData, "latest");
  assert.equal(readStoredReleaseChannel(userData), "latest");

  // Legacy ancientJournal JSON format migrates cleanly.
  fs.writeFileSync(
    path.join(userData, "release-channel.json"),
    JSON.stringify({ ancientJournal: "latest" }),
  );
  assert.equal(readStoredReleaseChannel(userData), "latest");

  assert.equal(aboutWindowAncientJournal("latest"), "latest");
  assert.equal(aboutWindowAncientJournal("stable"), null);

  setVoiceCallLive(true);
  assert.equal(isVoiceCallLive(), true);
  setVoiceCallLive(false);
  assert.equal(isVoiceCallLive(), false);

  // AppUpdater unstages previous channel build on setChannel.
  const updatesDir = path.join(userData, "updates");
  fs.mkdirSync(updatesDir, { recursive: true });
  const zipPath = path.join(updatesDir, "Claudex-0.0.99.zip");
  fs.writeFileSync(zipPath, "fake-zip");
  writeStaged(updatesDir, {
    version: "0.0.99",
    kind: "mac-zip",
    file: zipPath,
    sha256: "a".repeat(64),
    stagedAt: Date.now(),
    attempts: 0,
  });
  const statuses: string[] = [];
  const updater = new AppUpdater({
    userData,
    currentVersion: "0.0.1",
    platform: "darwin",
    arch: "arm64",
    packaged: true,
    channel: "stable",
    fetchRelease: async () => ({
      latestVersion: "0.0.1",
      downloadUrl: "",
      sha256: "",
    }),
    onStatus: (status) => statuses.push(status.phase),
  });
  assert.equal(updater.status().phase, "ready");
  assert.equal(updater.getChannel(), "stable");
  assert.equal(updater.setChannel("stable"), false);
  assert.equal(updater.setChannel("latest"), true);
  assert.equal(updater.getChannel(), "latest");
  assert.equal(readStaged(updatesDir), undefined);
  assert.equal(updater.status().phase, "idle");
  assert.ok(statuses.includes("idle"));

  // NativeAppUpdater clears staged pending update and switches feed URL.
  const driver = Object.assign(new EventEmitter(), {
    feedUrls: [] as string[],
    setFeedURL(opts: { url: string }) {
      driver.feedUrls.push(opts.url);
    },
    checkForUpdates() {},
    quitAndInstall() {},
  });
  let unstaged = 0;
  let clearedProbe = 0;
  const native = new NativeAppUpdater({
    driver,
    feedUrl: "https://updates.example.com/feed?channel=stable",
    channel: "stable",
    currentVersion: "1.0.0",
    userData,
    onStatus: () => {},
    log: () => {},
    unstage: () => {
      unstaged++;
    },
    clearFeedProbe: () => {
      clearedProbe++;
    },
  });
  t.after(() => native.stop());
  driver.emit("update-downloaded", {}, "notes", "Claudex 1.2.0");
  assert.equal(native.status().phase, "ready");
  assert.equal(
    native.setChannel("latest", "https://updates.example.com/feed?channel=latest"),
    true,
  );
  assert.equal(native.getChannel(), "latest");
  assert.equal(native.staged(), undefined);
  assert.equal(native.status().phase, "idle");
  assert.equal(unstaged, 1);
  assert.equal(clearedProbe, 1);
});

test("AutoUpdater EIPC ancientJournalState, requestAncientJournal settle/rate-limit, and setVoiceCallLive", async () => {
  const handlers = new Map<string, (...args: any[]) => any>();
  const host: any = {
    on(name: string, fn: (...args: any[]) => any) {
      handlers.set(name, fn);
      return host;
    },
    store() {
      return { set() {} };
    },
    emit() {},
  };
  let channel: ReleaseChannel = "stable";
  const applied: ReleaseChannel[] = [];
  let voiceLive = false;
  let available = true;
  let unsupported: "msix_required" | undefined;
  let clock = 10_000;
  let confirmDecision: "confirmed" | "declined" = "confirmed";

  const dispose = registerAutoUpdater(host, {
    getReleaseChannel: () => channel,
    persistReleaseChannel: (next) => {
      channel = next;
      return true;
    },
    applyReleaseChannel: (next) => {
      applied.push(next);
    },
    isReleaseChannelAvailable: () => available,
    unsupportedCode: () => unsupported,
    setVoiceCallLive: (live) => {
      voiceLive = live;
    },
    confirmChannelSwitch: async () => confirmDecision,
    now: () => clock,
    settleDelayMs: 60_000,
  });

  try {
    assert.deepEqual(handlers.get("AutoUpdater.ancientJournalState")!(), {
      available: true,
      value: "stable",
    });

    // Declined confirmation returns "cancelled" without changing channel.
    confirmDecision = "declined";
    assert.equal(
      await handlers.get("AutoUpdater.requestAncientJournal")!("latest"),
      "cancelled",
    );
    assert.equal(channel, "stable");

    // Confirmed switch to "latest" persists immediately and defers apply until settleAncientJournal.
    confirmDecision = "confirmed";
    assert.equal(
      await handlers.get("AutoUpdater.requestAncientJournal")!("latest"),
      "latest",
    );
    assert.equal(channel, "latest");
    assert.deepEqual(applied, []);
    await handlers.get("AutoUpdater.settleAncientJournal")!();
    assert.deepEqual(applied, ["latest"]);

    // Switching back to "stable" settles and applies immediately.
    assert.equal(
      await handlers.get("AutoUpdater.requestAncientJournal")!("stable"),
      "stable",
    );
    assert.deepEqual(applied, ["latest", "stable"]);

    // Invalid channel rejected as unavailable.
    assert.equal(
      await handlers.get("AutoUpdater.requestAncientJournal")!("canary"),
      "unavailable",
    );

    // Rate limit: 4 switches per 60s -> 5th returns "busy".
    assert.equal(await handlers.get("AutoUpdater.requestAncientJournal")!("latest"), "latest");
    await handlers.get("AutoUpdater.settleAncientJournal")!();
    assert.equal(await handlers.get("AutoUpdater.requestAncientJournal")!("stable"), "stable");
    assert.equal(await handlers.get("AutoUpdater.requestAncientJournal")!("latest"), "busy");

    // Advance clock > 60s -> allowed again.
    clock += 61_000;
    assert.equal(await handlers.get("AutoUpdater.requestAncientJournal")!("latest"), "latest");

    // MSIX unsupported code surfaced honestly.
    available = false;
    unsupported = "msix_required";
    assert.deepEqual(handlers.get("AutoUpdater.ancientJournalState")!(), {
      available: false,
      value: "stable",
      unsupportedCode: "msix_required",
    });

    // Voice call live toggle validates boolean.
    handlers.get("AutoUpdater.setVoiceCallLive")!(true);
    assert.equal(voiceLive, true);
    assert.throws(() => handlers.get("AutoUpdater.setVoiceCallLive")!("yes"));
  } finally {
    dispose();
  }
});

test("AppPreferences exposes read-only releaseChannel, blocks setPreference on it, and supports patchCodePreferences", async (t) => {
  const root = makeTempDir(t, "claudex-prefs-ch-");
  setStateDir(root);
  let channel: ReleaseChannel = "stable";
  const listeners = new Set<() => void>();
  setPreferencesReleaseChannelBridge({
    get: () => channel,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  });
  t.after(() => setPreferencesReleaseChannelBridge(undefined));

  const handlers = new Map<string, (...args: any[]) => any>();
  const emitted: Array<{ domain: string; event: string; args: unknown[] }> = [];
  let eventCb: ((event: any) => void) | undefined;

  const host: any = {
    ctx: {
      account: () => ({ id: "acct-1" }),
      settings: () => ({}),
      stateDirectory: () => root,
      onEvent: (fn: (event: any) => void) => {
        eventCb = fn;
        return () => {};
      },
    },
    on(name: string, fn: (...args: any[]) => any) {
      handlers.set(name, fn);
      return host;
    },
    emit(domain: string, event: string, ...args: unknown[]) {
      emitted.push({ domain, event, args });
    },
  };

  const prefs = registerPreferences(host, {});
  t.after(() => prefs.dispose());

  assert.equal(handlers.get("AppPreferences.getPreferences")!().releaseChannel, "stable");
  await assert.rejects(
    handlers.get("AppPreferences.setPreference")!("releaseChannel", "latest"),
    /managed by the application/,
  );
  await assert.rejects(
    handlers.get("AppPreferences.setPreference")!("ancientJournal", "latest"),
    /managed by the application/,
  );

  // External release channel change updates getPreferences and notifies renderer.
  channel = "latest";
  listeners.forEach((fn) => fn());
  assert.equal(handlers.get("AppPreferences.getPreferences")!().releaseChannel, "latest");
  assert.ok(emitted.some((e) => e.domain === "AppPreferences" && e.event === "preferencesChanged"));

  // Official array form of patchCodePreferences merges into epitaxyPrefs.
  await handlers.get("AppPreferences.patchCodePreferences")!([
    { key: "autoCompactTokens", value: 400000 },
    { key: "diffMode", value: "split" },
  ]);
  assert.deepEqual(handlers.get("AppPreferences.getPreferences")!().epitaxyPrefs, {
    autoCompactTokens: 400000,
    diffMode: "split",
  });

  // Object patch form merges and deletes keys with undefined.
  await handlers.get("AppPreferences.patchCodePreferences")!({
    diffMode: undefined,
    showLineNumbers: true,
  });
  assert.deepEqual(handlers.get("AppPreferences.getPreferences")!().epitaxyPrefs, {
    autoCompactTokens: 400000,
    showLineNumbers: true,
  });

  // Prototype pollution key rejected.
  await assert.rejects(
    handlers.get("AppPreferences.patchCodePreferences")!([
      { key: "__proto__", value: { polluted: true } },
    ]),
  );

  // External settings event triggers codePreferencesStale.
  eventCb?.({ type: "settings" });
  assert.ok(
    emitted.some((e) => e.domain === "AppPreferences" && e.event === "codePreferencesStale"),
  );
  inAdapterScope(newAdapterScope("acct-1", root), () => flushState("preferences"));
});

test("Reflect pure aggregation estimates bounded time-spent across Chat, Cowork, and Code and excludes incognito", () => {
  const base = Date.UTC(2026, 10, 5, 10, 0, 0); // 2026-11-05
  const conversations: Conversation[] = [
    {
      id: "chat-1",
      title: "Architecture review",
      mode: "chat",
      projectId: "proj-1",
      providerId: "p",
      model: "claude-opus-4-6",
      pinned: false,
      archived: false,
      createdAt: base,
      updatedAt: base + 3 * 60_000,
      turns: [
        {
          id: "t1",
          prompt: "Review design",
          attachments: [],
          items: [{ id: "i1", kind: "text", text: "ok" } as any],
          status: "completed",
          createdAt: base,
          inputTokens: 500,
          outputTokens: 300,
        },
        {
          id: "t2",
          prompt: "Follow up after 5 hours",
          attachments: [],
          items: [{ id: "i2", kind: "text", text: "sure" } as any],
          status: "completed",
          createdAt: base + 5 * 3600_000, // 5h idle gap must be capped at 10m!
          inputTokens: 400,
          outputTokens: 200,
        },
      ],
    },
    {
      id: "cowork-1",
      title: "Quarterly report deck",
      mode: "cowork",
      projectId: "proj-1",
      providerId: "p",
      model: "claude-sonnet-4-6",
      pinned: false,
      archived: false,
      createdAt: base + 86_400_000,
      updatedAt: base + 86_400_000 + 2 * 60_000,
      turns: [
        {
          id: "t3",
          prompt: "Build deck",
          attachments: [],
          items: [{ id: "i3", kind: "text", text: "done" } as any],
          status: "completed",
          createdAt: base + 86_400_000,
        },
      ],
    },
    {
      id: "code-1",
      title: "Refactor updater channels",
      mode: "code",
      providerId: "p",
      model: "claude-opus-4-6",
      pinned: false,
      archived: false,
      createdAt: base + 2 * 86_400_000,
      updatedAt: base + 2 * 86_400_000 + 4 * 60_000,
      turns: [
        {
          id: "t4",
          prompt: "Implement channels",
          attachments: [],
          items: [{ id: "i4", kind: "text", text: "done" } as any],
          status: "completed",
          createdAt: base + 2 * 86_400_000,
        },
      ],
    },
    {
      id: "incog-1",
      title: "Secret incognito chat",
      mode: "chat",
      incognito: true,
      providerId: "p",
      model: "claude-opus-4-6",
      pinned: false,
      archived: false,
      createdAt: base,
      updatedAt: base + 60_000,
      turns: [
        {
          id: "t5",
          prompt: "Secret",
          attachments: [],
          items: [],
          status: "completed",
          createdAt: base,
        },
      ],
    },
  ];
  const projects: Project[] = [
    {
      id: "proj-1",
      kind: "chat",
      name: "Platform Core",
      description: "",
      instructions: "",
      pinned: false,
      createdAt: base,
    },
  ];

  // Verify overnight gap capping on chat-1 (10m gap + 1m tail = 11m, NOT 5 hours!).
  const est = estimateSessionTimeMs(
    conversations[0],
    Date.UTC(2026, 10, 1),
    Date.UTC(2026, 11, 1),
  );
  assert.equal(est.estimatedMs, 11 * 60_000);

  const recap = computeMonthlyRecap({
    month: "2026-11",
    conversations,
    projects,
    timeSpent: {
      "2026-11-05": {
        date: "2026-11-05",
        ms: 1_500_000,
        unfocused_ms: 120_000,
        updated_at: new Date(base).toISOString(),
      },
    },
    timezone: "UTC",
  });

  assert.equal(recap.month, "2026-11");
  assert.equal(recap.session_count, 3); // incognito excluded
  assert.equal(recap.turn_count, 4);
  assert.equal(recap.message_count, 8);
  assert.equal(recap.active_days, 3);
  assert.equal(recap.by_mode.chat.session_count, 1);
  assert.equal(recap.by_mode.cowork.session_count, 1);
  assert.equal(recap.by_mode.code.session_count, 1);
  assert.equal(recap.top_projects[0]?.name, "Platform Core");
  assert.equal(recap.top_projects[0]?.session_count, 2);
  assert.equal(recap.recorded_time_ms, 1_500_000);
  assert.equal(recap.total_time_ms, Math.max(recap.recorded_time_ms, recap.estimated_time_ms));
  assert.deepEqual(recap.tokens, { input_tokens: 900, output_tokens: 500 });
});

test("Reflect REST route handles settings, time_spent, monthly recap generation, permanent delete, and account scoping", async (t) => {
  const root = makeTempDir(t, "claudex-reflect-api-");
  setStateDir(root);

  let activeAccount = "account-alpha";
  const base = Date.UTC(2026, 10, 12, 9, 0, 0);
  const convs: Conversation[] = [
    {
      id: "c1",
      title: "Design Reflect API",
      mode: "code",
      providerId: "p",
      model: "claude-opus-4-6",
      pinned: false,
      archived: false,
      createdAt: base,
      updatedAt: base + 120_000,
      turns: [
        {
          id: "t1",
          prompt: "Build Reflect",
          attachments: [],
          items: [{ id: "i1", kind: "text", text: "Built" } as any],
          status: "completed",
          createdAt: base,
        },
      ],
    },
  ];
  const ctx = {
    account: () => ({ id: activeAccount, email: `${activeAccount}@example.com`, name: activeAccount }),
    stateDirectory: () => root,
    sessionIdentity: () => activeAccount,
    isCurrent: () => true,
    listConversations: async () => (activeAccount === "account-alpha" ? convs : []),
    snapshot: async () => ({ projects: [] }),
  } as unknown as AdapterContext;

  const org = organizationUuid("account-alpha");

  async function call(method: string, reqPath: string, body?: unknown) {
    const { req, res, result } = fakeReqRes(method, reqPath, body);
    const url = new URL(`http://127.0.0.1${reqPath}`);
    const handled = await reflectionsRoute(req, res, url.pathname, url, ctx);
    assert.equal(handled, true);
    return result();
  }

  // 1. Settings update + resolved threshold
  const patchRes = await call("PATCH", `/api/organizations/${org}/reflections/settings?timezone=UTC`, {
    time_alert_daily_minutes: 90,
    quiet_hours: [{ days: [0, 1, 2, 3, 4, 5, 6], start: "22:00", end: "07:00" }],
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.json.time_alert_daily_minutes, 90);
  assert.equal(patchRes.json.resolved.threshold_ms, 90 * 60_000);

  // 2. Time spent accumulation (exact cIt / lIt shape)
  const ts1 = await call("POST", `/api/organizations/${org}/reflections/time_spent`, {
    ms: 300_000,
    unfocused_ms: 15_000,
    date: "2026-11-12",
    timezone: "UTC",
  });
  assert.equal(ts1.status, 200);
  assert.equal(ts1.json.total_ms, 300_000);
  assert.equal(ts1.json.date, "2026-11-12");
  assert.ok(ts1.json.resolved);

  const ts2 = await call("POST", `/api/organizations/${org}/reflections/time_spent`, {
    ms: 150_000,
    date: "2026-11-12",
    timezone: "UTC",
  });
  assert.equal(ts2.json.total_ms, 450_000);

  // 3. List + generate monthly recap
  const gen = await call("POST", `/api/organizations/${org}/reflections/recaps/generate`, {
    month: "2026-11",
    timezone: "UTC",
  });
  assert.equal(gen.status, 201);
  assert.equal(gen.json.month, "2026-11");
  assert.equal(gen.json.session_count, 1);
  assert.equal(gen.json.by_mode.code.session_count, 1);
  assert.equal(gen.json.recorded_time_ms, 450_000);

  const listed = await call("GET", `/api/organizations/${org}/reflections/recaps`);
  assert.equal(listed.status, 200);
  assert.equal(listed.json.recaps.length, 1);

  // 4. Permanent delete hides recap from GET & list (no auto-resurrection!)
  const del = await call(
    "DELETE",
    `/api/organizations/${org}/reflections/recaps/2026-11?include_time_spent=true`,
  );
  assert.equal(del.status, 204);

  const afterGet = await call("GET", `/api/organizations/${org}/reflections/recaps/2026-11`);
  assert.equal(afterGet.status, 404);
  const afterList = await call("GET", `/api/organizations/${org}/reflections/recaps`);
  assert.equal(afterList.json.recaps.length, 0);

  // 5. Account scoping: wrong org gets 404; another account sees zero leaked state.
  const wrongOrg = await call(
    "GET",
    `/api/organizations/${organizationUuid("account-beta")}/reflections/settings`,
  );
  assert.equal(wrongOrg.status, 404);

  activeAccount = "account-beta";
  const betaOrg = organizationUuid("account-beta");
  const betaSettings = await call("GET", `/api/organizations/${betaOrg}/reflections/settings`);
  assert.equal(betaSettings.status, 200);
  assert.equal(betaSettings.json.time_alert_daily_minutes, null);
});

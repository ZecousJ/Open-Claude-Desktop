import test from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import { searchLocalSessions } from "../electron/official-ui/native/session-search";
import { fixtureRoute } from "../electron/official-ui/api/fixtures";
import { BillingSession } from "../electron/account/billing";
import { Sub2ApiError } from "../electron/sub2api/http";
import type { Conversation } from "../shared/types";
import zhCN from "../shared/i18n/catalogs/zh-CN";
import { officialUiHostChinese } from "../scripts/official-ui-zh-overrides.mjs";

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "conv-1",
    mode: "code",
    title: "Rust N-API 性能优化",
    cwd: "/Users/dev/Claudex",
    providerId: "p",
    model: "m",
    pinned: false,
    archived: false,
    createdAt: 100,
    updatedAt: 200,
    turns: [
      {
        id: "t1",
        prompt: "帮我检查 claudex-native 的性能瓶颈",
        attachments: [],
        status: "completed",
        createdAt: 200,
        items: [{ id: "i1", type: "agentMessage", text: "已完成 profiling 并重写了核心遍历逻辑。" }],
      },
    ],
    ...overrides,
  };
}

test("searchLocalSessions matches CJK/ASCII across prompts, replies, title, and excludes incognito", () => {
  const older = makeConversation({ id: "c1", updatedAt: 100 });
  const newer = makeConversation({
    id: "c2",
    title: "普通标题",
    updatedAt: 300,
    turns: [
      {
        id: "t2",
        prompt: "hello",
        attachments: [],
        status: "completed",
        createdAt: 300,
        items: [{ id: "i2", type: "agentMessage", text: "这里提到了 CLAUDEX-NATIVE 加速模块" }],
      },
    ],
  });
  const hidden = makeConversation({ id: "c3", incognito: true, updatedAt: 400 });

  const hits = searchLocalSessions([older, newer, hidden], "claudex-native", { limit: 10 }, (id) => `local_${id}`);
  assert.deepEqual(
    hits.map((h) => h.sessionId),
    ["local_c2", "local_c1"],
  );
  assert.match(hits[0].snippet ?? "", /CLAUDEX-NATIVE/);
  assert.equal(searchLocalSessions([older], "   ", {}, (id) => `local_${id}`).length, 0);
});

test("fixtureRoute handles /v1/design/me and /activation/chorus_free/tasks cleanly", async () => {
  const run = async (path: string) => {
    let status = 200;
    let body = "";
    const res = {
      writeHead(code: number) {
        status = code;
      },
      end(chunk = "") {
        body = String(chunk);
      },
    } as unknown as http.ServerResponse;
    const handled = await fixtureRoute({ method: "GET" } as http.IncomingMessage, res, path);
    return { handled, status, data: body ? JSON.parse(body) : undefined };
  };

  const design = await run("/v1/design/me");
  assert.equal(design.handled, true);
  assert.equal(design.status, 200);
  assert.equal(design.data.can_manage_org_sharing, false);
  assert.equal(design.data.can_start_org_design_system_migration, false);

  const activation = await run("/api/organizations/org-1/activation/chorus_free/tasks");
  assert.equal(activation.handled, true);
  assert.equal(activation.status, 200);
  assert.deepEqual(activation.data, { tasks: [], panel_dismissed_at: null });
});

test("BillingSession.info retries once on transient upstream failure and deduplicates concurrent cold calls", async () => {
  let profileCalls = 0;
  let subCalls = 0;
  const host = {
    backend: {
      session: {
        authorized: async <T>(call: (token: string) => Promise<T>) => call("tok"),
      },
      client: {
        profile: async () => {
          profileCalls++;
          if (profileCalls === 1) throw new Sub2ApiError(503, "UNAVAILABLE", "Temporary overload");
          return { balance: 24.2 };
        },
        subscriptions: async () => {
          subCalls++;
          return [];
        },
      },
    },
    accounts: { baseUrl: "https://example.test" },
    refreshPlan: async () => {},
  } as any;

  const session = new BillingSession(host, {
    openExternal: async () => {},
    push: () => {},
    active: () => true,
    payment: {
      features: async () => ({ payment: true, desktopCheckout: true, redeem: true }),
    } as any,
  });

  const [a, b] = await Promise.all([session.info(), session.info()]);
  assert.equal(a.balance, 24.2);
  assert.equal(b.balance, 24.2);
  assert.equal(profileCalls, 2); // 1 initial failed + 1 retry (deduplicated across both callers)
  assert.equal(subCalls, 2);
});

test("Chinese translations cover Usage panel, System settings, Scheduled tasks, and API page keys", () => {
  assert.ok(zhCN["No usage limits are listed."]);
  assert.ok(zhCN["Resets"]);
  assert.ok(zhCN["Loading account usage"]);
  assert.ok(zhCN["Adding funds is not available right now."]);

  const requiredOverrides = [
    "ziKnRO",
    "ziKnROhlML",
    "claudexRemoteReachability",
    "claudexRemoteReachabilityDescription",
    "claudexBuiltInBrowserApproval",
    "claudex-api-models",
    "claudex-api-group-description",
    "claudex-api-keys",
    "claudex-api-request-urls",
    "claudex-api-model-count",
  ] as const;
  for (const key of requiredOverrides) {
    assert.ok(officialUiHostChinese[key], `Missing zh-Hans override for ${key}`);
  }
});

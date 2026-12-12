import { codexModelCatalog } from "../electron/engine/codex-model-catalog";
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { fromBinary, toBinary } from "@bufbuild/protobuf";
import { approvalsReviewerFor, taskSandboxFor, approvalPolicyFor } from "../shared/sandbox-policy";
import { chatPermissionFromWire, chatPermissionToWire } from "../shared/chat-permission-mode";
import { createActionRpc, PERFORM_ACTION_PATH } from "../electron/official-ui/api/actions";
import { deepCreate, loadRegistry } from "../electron/official-ui/api/timeline";
import { inAdapterScope, newAdapterScope } from "../electron/official-ui/api/scope";
import { accountOf, bootstrapOf } from "../electron/official-ui/api/bootstrap";
import { createApiAdapter } from "../electron/official-ui/api/index";
import type { AdapterContext } from "../electron/official-ui/api/context";

const registry = loadRegistry("build/official-ui/data/conversation-protocol.json");
const requestSchema = registry.getMessage("anthropic.bard.api.v1alpha.PerformActionRequest")!;
const responseSchema = registry.getMessage("anthropic.bard.api.v1alpha.PerformActionResponse")!;

test("the account advertises the pinned composer layout only for an available Auto host", () => {
  const ctx = {
    root: "build/official-ui",
    account: () => ({ id: "owner" }),
    settings: () => ({}),
    isCurrent: () => true,
    chatPermissionModes: ["default", "auto"],
    readOnly: true,
  } as unknown as AdapterContext;
  assert.equal(accountOf(ctx)?.claudex_composer_layout_seed, "marlin");
  assert.equal(accountOf({ ...ctx, chatPermissionModes: ["default"] })?.claudex_composer_layout_seed, undefined);
  assert.equal(accountOf({ ...ctx, isCurrent: () => false })?.claudex_composer_layout_seed, undefined);
  assert.equal(accountOf({ ...ctx, root: "/nonexistent-claudex-defaults" })?.claudex_composer_layout_seed, undefined);
});

async function update(mode: number, allowed: string[] = ["manual", "auto"], capability = true) {
  return inAdapterScope(newAdapterScope("permission-fixture"), async () => {
    const identity = {};
    const conversation: any = { id: "c", mode: "chat", turns: [] };
    const writes: unknown[] = [];
    const ctx: any = {
      account: () => ({ id: "permission-fixture" }), sessionIdentity: () => identity,
      isCurrent: () => true, strictActionSemantics: true,
      chatPermissionModes: capability ? ["default", "auto"] : undefined,
      loadConversation: async () => conversation,
      call: async (name: string, ...args: any[]) => {
        if (name === "clientPolicy") return { permissionModes: allowed };
        if (name === "updateConversation") {
          writes.push(args[1]); Object.assign(conversation, args[1]); return conversation;
        }
        throw Error(`Unexpected ${name}`);
      },
      log() {},
    };
    const message = deepCreate(requestSchema, { header: { conversationId: "c" }, action: {
      case: "updateConversationSettings", value: { settings: { permissionMode: mode } },
    } });
    const req: any = Readable.from([Buffer.from(toBinary(requestSchema, message))]);
    req.method = "POST"; req.headers = { "content-type": "application/proto" };
    let response: any;
    const res: any = { writeHead() {}, end(bytes: Uint8Array) { response = fromBinary(responseSchema, bytes); } };
    await createActionRpc(ctx, registry)(req, res, PERFORM_ACTION_PATH);
    return { response, writes, conversation };
  });
}

test("pinned permission update stores exactly the chosen mode and respects policy", async () => {
  for (const [wire, stored] of [[1, "default"], [2, "auto"]] as const) {
    const result = await update(wire);
    assert.equal(result.response.ack.outcome.case, "applied");
    assert.deepEqual(result.writes, [{ chatPermissionMode: stored }]);
    assert.equal(chatPermissionToWire(stored), wire);
    assert.equal(chatPermissionFromWire(wire), stored);
  }
  for (const result of [await update(2, ["manual"]), await update(2, ["manual", "auto"], false), await update(9)]) {
    assert.equal(result.response.ack.outcome.case, "error");
    assert.deepEqual(result.writes, []);
  }
});

test("Auto uses the reviewer inside the same workspace sandbox as Manual", () => {
  for (const [permission, reviewer] of [["default", "user"], ["auto", "auto_review"]] as const) {
    const settings = { taskPermission: permission };
    assert.equal(approvalsReviewerFor("chat", settings), reviewer);
    const sandbox = taskSandboxFor(settings);
    assert.equal(sandbox, "workspace-write");
    assert.equal(approvalPolicyFor(sandbox), "on-request");
  }
});

test("automatic review uses an assigned model for both connector loading modes", () => {
  const { models } = codexModelCatalog({ reviewModels: ["gpt-5.5", "custom-provider-model"] });
  for (const name of ["gpt-5.5", "custom-provider-model"]) {
    for (const slug of [name, name + "~tools-loaded"]) {
      assert.equal(models.find(model => model.slug === slug)?.auto_review_model_override, name);
    }
  }
});

test("GetNewConversationDefaults defaults to Auto and honors explicit Manual and policy", async () => {
  const callDefaults = async (
    settings: Record<string, unknown>,
    chatPermissionModes: readonly ("default" | "auto")[],
  ) => {
    const adapter = createApiAdapter({
      root: "build/official-ui",
      account: () => ({ id: "owner" }),
      settings: () => settings,
      isCurrent: () => true,
      chatPermissionModes,
      log() {},
    } as unknown as AdapterContext);
    const req: any = Readable.from([]);
    req.method = "POST";
    req.url = "/claudeai-rpc/anthropic.bard.api.v1alpha.ConversationService/GetNewConversationDefaults";
    req.headers = { "content-type": "application/json" };
    let body = "";
    const res: any = {
      writeHead() {},
      end(chunk?: string | Buffer) {
        if (chunk) body += chunk.toString();
      },
    };
    const handled = await adapter(req, res);
    assert.equal(handled, true);
    return JSON.parse(body);
  };

  const fresh = await callDefaults({}, ["default", "auto"]);
  assert.equal(fresh.regular.settings.permissionMode, "PERMISSION_MODE_AUTO");

  const manual = await callDefaults({ taskPermission: "default" }, ["default", "auto"]);
  assert.equal(manual.regular.settings.permissionMode, "PERMISSION_MODE_ACCEPT_EDITS");

  const policyManualOnly = await callDefaults({}, ["default"]);
  assert.equal(policyManualOnly.regular.settings.permissionMode, "PERMISSION_MODE_ACCEPT_EDITS");
});

test("bootstrap enables cowork_auto_mode_by_default by default and disables Auto defaults under policy", async () => {
  const makeCtx = (
    settings: Record<string, unknown>,
    chatPermissionModes?: readonly ("default" | "auto")[],
  ) => ({
    root: "build/official-ui",
    account: () => ({ id: "owner", name: "Owner", email: "owner@example.com" }),
    settings: () => ({ providers: [], ...settings }),
    modelCatalog: async () => ({ items: [] }),
    call: async () => undefined,
    isCurrent: () => true,
    chatPermissionModes,
    log() {},
  }) as unknown as AdapterContext;

  const fresh = await bootstrapOf(makeCtx({}, ["default", "auto"]));
  assert.equal(fresh.growthbook.features["1264229735"]?.defaultValue, true);
  assert.equal(fresh.growthbook.features["1709592054"]?.defaultValue, true);

  const manual = await bootstrapOf(makeCtx({ taskPermission: "default" }, ["default", "auto"]));
  assert.equal(manual.growthbook.features["1264229735"]?.defaultValue, false);

  const policyLocked = await bootstrapOf(makeCtx({}, ["default"]));
  assert.equal(policyLocked.growthbook.features["1264229735"]?.defaultValue, false);
  assert.equal(policyLocked.growthbook.features["1709592054"]?.defaultValue, false);
  assert.equal(policyLocked.growthbook.features["2771887748"]?.defaultValue, false);
});

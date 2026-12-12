import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { connectorsRoute } from "../electron/official-ui/api/connectors";
import { accountOf } from "../electron/official-ui/api/bootstrap";
import { inAdapterScope, newAdapterScope } from "../electron/official-ui/api/scope";
import { registerCodeSandbox } from "../electron/official-ui/native/code-sandbox";
import type { NativeHost } from "../electron/official-ui/native/host";
import { preferenceDefaults } from "../shared/settings-extras";
import { officialCodeSettings } from "../shared/official-code-settings";
import { codexModelCatalog } from "../electron/engine/codex-model-catalog";
import { officialDesignArtifactTarget } from "../shared/official-design-artifacts";
import { isOfficialUiAction, isOfficialUiQuery } from "../shared/official-ui-web";

function makeAccountFixture(stateBase: string) {
  let settings: Record<string, any> = {
    theme: "dark",
    chatFont: "sans",
    providers: [],
  };
  const identity = {};
  const owner = "settings-audit-user";
  const scope = newAdapterScope(owner, stateBase, identity);
  const ctx: any = {
    account: () => ({ id: owner, email: "audit@claudex.invalid" }),
    sessionIdentity: () => identity,
    isCurrent: () => true,
    stateDirectory: () => stateBase,
    settings: () => settings,
    localCall: async (name: string, next: any) => {
      assert.equal(name, "saveSettings");
      settings = next;
    },
    call: async (name: string, next: any) => {
      assert.equal(name, "saveSettings");
      settings = next;
    },
    root: path.resolve("build/official-ui"),
    log() {},
  };
  const patch = async (body: unknown) => {
    const req = Object.assign(
      Readable.from([Buffer.from(JSON.stringify(body))]),
      { method: "PATCH", headers: { "content-type": "application/json" } },
    ) as any;
    let status = 0;
    let text = "";
    const res: any = {
      writeHead: (code: number) => {
        status = code;
      },
      end: (chunk = "") => {
        text += chunk;
      },
    };
    const handled = await inAdapterScope(scope, () =>
      connectorsRoute(req, res, "/api/account/settings", ctx),
    );
    return { handled, status, body: JSON.parse(text) };
  };
  const readAccount = () => inAdapterScope(scope, () => accountOf(ctx));
  return { ctx, patch, readAccount, getSettings: () => settings };
}

test("PATCH /api/account/settings persists banner dismissal without echoing delta (HA invariant)", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-banner-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = makeAccountFixture(dir);

  const dismissedAt = "2026-12-07T03:00:00.000Z";
  const res = await f.patch({
    dismissed_claudeai_banners: [{ banner_id: "jBHrkZfa7l", dismissed_at: dismissedAt }],
    dismissed_claudeai_banners_delta: {
      add: [{ banner_id: "jBHrkZfa7l", dismissed_at: dismissedAt }],
      remove: [],
    },
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 200);
  assert.equal("dismissed_claudeai_banners_delta" in res.body, false);
  assert.deepEqual(res.body.dismissed_claudeai_banners, [
    { banner_id: "jBHrkZfa7l", dismissed_at: dismissedAt },
  ]);

  const account = f.readAccount();
  assert.deepEqual(account?.settings.dismissed_claudeai_banners, [
    { banner_id: "jBHrkZfa7l", dismissed_at: dismissedAt },
  ]);

  // Delta remove clears the banner cleanly
  const removeRes = await f.patch({
    dismissed_claudeai_banners_delta: { add: [], remove: ["jBHrkZfa7l"] },
  });
  assert.equal(removeRes.status, 200);
  assert.deepEqual(removeRes.body.dismissed_claudeai_banners, []);
  assert.deepEqual(f.readAccount()?.settings.dismissed_claudeai_banners, []);
});

test("PATCH /api/account/settings saves code_default_transcript_view and other UI prefs while rejecting unknown keys", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-settings-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = makeAccountFixture(dir);

  assert.equal(f.readAccount()?.settings.code_default_transcript_view, "normal");

  for (const mode of ["thinking", "verbose", "normal"] as const) {
    const res = await f.patch({ code_default_transcript_view: mode });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { code_default_transcript_view: mode });
    assert.equal(f.getSettings().defaultTranscriptView, mode);
    assert.equal(f.readAccount()?.settings.code_default_transcript_view, mode);
  }

  const invalidMode = await f.patch({ code_default_transcript_view: "invalid" });
  assert.equal(invalidMode.status, 400);

  const workflowsRes = await f.patch({ ccr_dynamic_workflows: false });
  assert.equal(workflowsRes.status, 200);
  assert.equal(f.readAccount()?.settings.ccr_dynamic_workflows, false);
  assert.equal(f.getSettings().workflows?.enabled, false);

  const viewedRes = await f.patch({
    features_viewed: { "ui-language-suggestion-switched": "2026-12-07T03:10:00.000Z" },
  });
  assert.equal(viewedRes.status, 200);
  assert.equal(
    f.readAccount()?.settings.features_viewed?.["ui-language-suggestion-switched"],
    "2026-12-07T03:10:00.000Z",
  );

  const unknownRes = await f.patch({ unknown_arbitrary_setting: true });
  assert.equal(unknownRes.status, 400);
});

test("ClaudeCode.patchUserSettings persists enableWorkflows, switchModelsOnFlag, and promptSuggestionEnabled", async () => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  let settings: Record<string, any> = {};
  const host = {
    ctx: {
      account: () => ({ id: "code-prefs-user" }),
      sessionIdentity: () => "id-1",
      isCurrent: () => true,
      settings: () => settings,
      codeLocalSandboxState: () => ({ available: true, policyLocked: false, windowsInstalled: true }),
      localCall: async (_method: string, next: any) => {
        settings = next;
      },
      onEvent: () => () => {},
    },
    on(name: string, fn: (...args: unknown[]) => unknown) {
      handlers.set(name, fn);
      return host;
    },
    emit() {},
  };
  registerCodeSandbox(host as unknown as NativeHost);
  const call = (name: string, ...args: unknown[]) => handlers.get(`ClaudeCode.${name}`)!(...args);

  assert.equal(await call("patchUserSettings", { enableWorkflows: false }), true);
  assert.equal(settings.workflows?.enabled, false);
  assert.deepEqual((call("resolveLocalSettings") as any).enableWorkflows, {
    value: false,
    source: "user",
  });

  assert.equal(await call("patchUserSettings", { switchModelsOnFlag: false }), true);
  assert.equal(settings.switchModelsOnFlag, false);
  assert.deepEqual((call("resolveLocalSettings") as any).switchModelsOnFlag, {
    value: false,
    source: "user",
  });

  assert.equal(await call("patchUserSettings", { promptSuggestionEnabled: false }), true);
  assert.equal(settings.ccPromptSuggestions, false);
  assert.deepEqual((call("resolveLocalSettings") as any).promptSuggestionEnabled, {
    value: false,
    source: "user",
  });

  assert.equal(await call("patchUserSettings", { enableWorkflows: undefined }), true);
  assert.equal(settings.workflows?.enabled, undefined);
});

test("Zero-tolerance brand check: branch prefix default, Official UI locales, and key JS UI chunks", () => {
  assert.equal(preferenceDefaults.codeBranchPrefix, "claudex");
  assert.equal(officialCodeSettings({}).ccr_branch_prefix, "claudex");

  const uiRoot = path.resolve("build/official-ui/ui");
  if (!fs.existsSync(uiRoot)) return;

  const leakPattern = /claude(?![xX])|anthropic/i;
  for (const locale of ["zh-Hans.json", "en-US.json"]) {
    const catalog = JSON.parse(
      fs.readFileSync(path.join(uiRoot, "i18n", locale), "utf8"),
    ) as Record<string, string>;
    const leaks: string[] = [];
    for (const [key, value] of Object.entries(catalog)) {
      if (typeof value !== "string") continue;
      const scrubbed = value.replace(
        /\{[A-Za-z0-9_]+\s*,\s*select\s*,\s*anthropic_api_key\s*\{/g,
        "{kind, select, __ok__ {",
      );
      if (leakPattern.test(scrubbed)) leaks.push(`${key}: ${value.slice(0, 80)}`);
    }
    assert.deepEqual(leaks, [], `Brand leaks found in ${locale}`);
  }

  const assetsDir = path.join(uiRoot, "assets/v1");
  const codeSettingsJs = fs.readFileSync(path.join(assetsDir, "c71860c77-xpQs7C5Y.js"), "utf8");
  assert.equal(codeSettingsJs.includes('placeholder:"claudex"'), true);
  assert.equal(codeSettingsJs.includes('placeholder:"claude"'), false);
  assert.equal(codeSettingsJs.includes('??"claudex"'), true);
  assert.equal(codeSettingsJs.includes('??"claude"'), false);

  const themesJs = fs.readFileSync(path.join(assetsDir, "shared-44-5Alglz-T.js"), "utf8");
  assert.equal(themesJs.includes('"Claudex Light"'), true);
  assert.equal(themesJs.includes('"Claudex Dark"'), true);
  assert.equal(themesJs.includes('"Claude Light"'), false);
  assert.equal(themesJs.includes('"Claude Dark"'), false);

  const dispatchJs = fs.readFileSync(path.join(assetsDir, "claudex-host-dispatch.js"), "utf8");
  assert.equal(/\bClaude\b/.test(dispatchJs), false);

  const wellbeingJs = fs.readFileSync(path.join(assetsDir, "claudex-host-wellbeing.js"), "utf8");
  assert.equal(leakPattern.test(wellbeingJs), false);

  // Verify /customize shadowing fix, Wellbeing/Reflect host panels, Cowork upsell suppression, and framed reload fix.
  const dirAccessJs = fs.readFileSync(path.join(assetsDir, "cb7314775-BhSVIfeb.js"), "utf8");
  assert.equal(dirAccessJs.includes("__directoryAccount().account?.claudex_directory_submissions===true"), true);
  assert.equal(dirAccessJs.includes("host=n().account"), false);

  const timeLimitsJs = fs.readFileSync(path.join(assetsDir, "c71860c77-B-MpskOm.js"), "utf8");
  assert.equal(timeLimitsJs.includes("claudex-host-wellbeing.js"), true);
  assert.equal(timeLimitsJs.includes("cai_delightful_candy"), false);

  const reflectJs = fs.readFileSync(path.join(assetsDir, "c71860c77-BhWOzIOG.js"), "utf8");
  assert.equal(reflectJs.includes("claudex-host-wellbeing.js"), true);

  const accountMenuJs = fs.readFileSync(path.join(assetsDir, "shared-46-COUEDbjK.js"), "utf8");
  assert.equal(accountMenuJs.includes("O=!__claudexHostBound&&!C&&!g.loading&&!x&&!D&&!T&&E"), true);

  const chunkRecoveryJs = fs.readFileSync(path.join(assetsDir, "shared-19-Cl57LTk8.js"), "utf8");
  assert.equal(
    chunkRecoveryJs.includes("window.parent!==window?window.parent.location.reload():window.location.reload()"),
    true,
  );

  // Verify localized gated_messages & server_localizations overlays exist with zero visible brand leaks.
  const dataRoot = path.resolve("build/official-ui/data");
  const zhGated = JSON.parse(
    fs.readFileSync(path.join(dataRoot, "gated-messages-zh-Hans.json"), "utf8"),
  ) as Record<string, string>;
  assert.equal(zhGated["secret:1udivdq"], "专注与健康");
  assert.equal(zhGated["secret:1b6psx5"], "头像");
  assert.equal(zhGated["secret:1idxixu"], "回顾");
  const stripIcu = (s: string) =>
    s
      .replace(/\{[A-Za-z0-9_]+(?:\s*,\s*(?:number|date|time|plural|select|selectordinal))?/g, "{")
      .replace(/\b[a-z0-9_]+(?=\s*\{)/g, "");
  for (const overlay of [
    "gated-messages-zh-Hans.json",
    "gated-messages-en-US.json",
    "server-localizations-zh-Hans.json",
    "server-localizations-en-US.json",
  ]) {
    const map = JSON.parse(fs.readFileSync(path.join(dataRoot, overlay), "utf8")) as Record<string, string>;
    const overlayLeaks = Object.entries(map)
      .filter(([, v]) => leakPattern.test(stripIcu(v)))
      .map(([k, v]) => `${k}: ${v.slice(0, 60)}`);
    assert.deepEqual(overlayLeaks, [], `Brand leaks found in ${overlay}`);
  }

  // Verify key zh-Hans sidebar & host translations.
  const zhCatalog = JSON.parse(fs.readFileSync(path.join(uiRoot, "i18n/zh-Hans.json"), "utf8")) as Record<string, string>;
  assert.equal(zhCatalog["1x3dHqTRHu"], "设计");
  assert.equal(zhCatalog["Y2q5SU8kAQ"], "作品");
  assert.equal(zhCatalog["DXuqGvOW78"], "技能");
  assert.equal(zhCatalog["claudex.privacy.reporting"], "帮助改进 Claudex");

  const indexJs = fs.readFileSync(path.join(assetsDir, "index-D4cbgaZ8.js"), "utf8");
  assert.equal(indexJs.includes("anthropic.com/careers"), false);
  assert.equal(indexJs.includes("Claude can help with many things"), false);

  const indexHtml = fs.readFileSync(path.join(uiRoot, "index.html"), "utf8");
  assert.equal(/Claude\.ai|Anthropic PBC|anthropic\.com/i.test(indexHtml), false);
  assert.equal(/"aria-label":"[^"]*Claude(?![xX])[^"]*"/.test(indexHtml), false);
  assert.equal(indexHtml.includes("app-id=6473753684"), false);
  assert.equal(indexHtml.includes('href="/manifest.json"'), false);
  assert.equal(indexHtml.includes('href="/opensearch.xml?v=2"'), false);
  assert.equal(indexHtml.includes("다리오 아모데이"), false);
  assert.equal(indexHtml.includes('id="static-composer-korea-disclosure"'), false);
  assert.equal(indexHtml.includes("m19.6 66.5"), false);
  assert.equal(indexHtml.includes('id="static-sidebar-wordmark-path-brand"'), false);
  assert.equal(indexHtml.includes('id="static-sidebar-wordmark-path-serif"'), false);
  assert.equal(indexHtml.includes('<svg id="static-sidebar-wordmark"'), true);
  assert.equal(indexHtml.includes('aria-label="Claudex"'), true);

  const frameShellHtml = fs.readFileSync(path.join(uiRoot, "frame-shell.html"), "utf8");
  assert.match(frameShellHtml, /data-shipped="[^"]*\bzh-Hans\b[^"]*"/);
  assert.match(frameShellHtml, /data-catalogs="[^"]*\bzh-Hans:[0-9a-f]{8}\b[^"]*"/);

  const appNameJs = fs.readFileSync(path.join(assetsDir, "shared-47-C_RIhYCN.js"), "utf8");
  assert.equal(appNameJs.includes('e==="code"?`Claudex ${YN}`:"Claudex"'), true);
  assert.equal(appNameJs.includes('e==="code"?`Claude ${YN}`:"Claudex"'), false);

  assert.equal(accountMenuJs.includes('!s&&(!S||m)?"chat":"cowork"'), true);
  assert.equal(accountMenuJs.includes("__claudexWebHost"), true);
  assert.equal(
    indexJs.includes('!t&&!(typeof window!=="undefined"&&!!window.__claudexOfficialAccountContext)&&N(fle,{className:"draggable-none"})'),
    true,
  );

  const disclaimerJs = fs.readFileSync(path.join(assetsDir, "ca2ef848d-DB7vm2Fo.js"), "utf8");
  assert.equal(disclaimerJs.includes("children:X===null&&g(H8,{inline:!0"), true);
  assert.equal(disclaimerJs.includes("wn===void 0&&!ss&&!ve&&X===null"), true);
  assert.equal(disclaimerJs.includes("support.claude.com"), false);

  const chinJs = fs.readFileSync(path.join(assetsDir, "shared-36-Ca-J0nGa.js"), "utf8");
  assert.equal(chinJs.includes("centred:!0,lineLeads:!1,"), true);

  assert.equal(indexJs.includes('path:"chat/$uuid",component:__claudexChatRoute'), true);
  assert.equal(indexJs.includes('t("chat/$uuid")'), false);

  const hubRuntimeJs = fs.readFileSync(path.join(assetsDir, "shared-3-BSvr9NdN.js"), "utf8");
  assert.equal(
    hubRuntimeJs.includes('var FM=z(()=>({status:"absent",failureSource:null,bootstrapGaveUp:!1,restarts:0}));'),
    true,
  );

  assert.equal(chunkRecoveryJs.includes("function G0(){return!0}function q0(){return!0}"), true);

  const completionChunkJs = fs.readFileSync(path.join(assetsDir, "c1ed6bbed-DRoypHu1.js"), "utf8");
  assert.equal(completionChunkJs.includes("__claudexCanSearchRef=__claudexUseRef(null)"), true);
  assert.equal(completionChunkJs.includes("__claudexCanSearchRef=c(null)"), false);

  const switcherJs = fs.readFileSync(path.join(assetsDir, "shared-32-E3MluA75.js"), "utf8");
  assert.equal(switcherJs.includes('function n3(e,t,n,r){return{control:"none"};'), true);
  assert.equal(switcherJs.includes("function w2(){return null}"), true);
  assert.equal(switcherJs.includes("function O2(e){return null}"), true);

  assert.equal(indexJs.includes("let s=o?(n.get(e)??a.claudexFile):void 0,"), true);
  assert.equal(indexJs.includes("let __claudexHoverRow=__claudexDocs?.documentHoverCard?.("), true);
  assert.equal(indexJs.includes("errorCardTitle:Je?Xe:void 0,titleGhosted:U,"), true);
  assert.equal(indexJs.includes("a=YP(t,i);"), true);
  assert.equal(indexJs.includes("return YP(Uat(),t)}"), true);

  const plusMenuStateJs = fs.readFileSync(path.join(assetsDir, "shared-35-pVyqMFDc.js"), "utf8");
  assert.equal(plusMenuStateJs.includes("m||i?_=!0:a?!g&&!f&&!d?_=!0:!l&&!h&&(v=!0):_=!0;"), true);
  for (const file of fs.readdirSync(assetsDir).filter((name) => name.endsWith(".js")))
    assert.equal(
      fs.readFileSync(path.join(assetsDir, file), "utf8").includes("__claudexUnifiedResearch"),
      false,
      `${file} must read Research from its own composer store, not a window global`,
    );
  const composerDispatchJs = fs.readFileSync(path.join(assetsDir, "shared-31-CKsaN19w.js"), "utf8");
  assert.equal(
    composerDispatchJs.includes('research:e.store.getState().pendingConversationSettings?.compass_mode==="advanced"'),
    true,
  );
  const sessionDispatchJs = fs.readFileSync(path.join(assetsDir, "shared-45-kbnHPesJ.js"), "utf8");
  assert.equal(
    sessionDispatchJs.includes('!e.startAhead&&!e.scheduledTaskId&&!V&&(typeof e.research=="boolean"?e.research:__claudexComposerResearch("chorus-unified-composer"))?{research:!0}:{}'),
    true,
  );

  const officePreviewJs = fs.readFileSync(path.join(assetsDir, "cf947c24d-CUFapjde.js"), "utf8");
  assert.equal(officePreviewJs.includes("function t(){return!e()}"), true);

  const timelineRenderPlanJs = fs.readFileSync(path.join(assetsDir, "c15d0fe8c-Czb7T0Bn.js"), "utf8");
  assert.equal(timelineRenderPlanJs.includes("__claudexStoppedText"), true);
  assert.equal(timelineRenderPlanJs.includes("if(!tD(u)&&!__claudexStoppedText)return c;"), true);
  const timelineTurnStatusJs = fs.readFileSync(path.join(assetsDir, "c3e2391e3-DtHt1vTr.js"), "utf8");
  assert.equal(timelineTurnStatusJs.includes("working:!U&&(!!co||pt)||Le||_t||ft,"), true);
  assert.equal(timelineTurnStatusJs.includes("narrating:!1,answering:(!Ka||!!qa)&&Qa&&!U,"), true);
  const surfaceGatesJs = fs.readFileSync(path.join(assetsDir, "c09a4f97e-CoM5QrLi.js"), "utf8");
  assert.equal(
    surfaceGatesJs.includes("turnContinuesBelowCards:!0,turnStatusPlanLine:!0,turnStatusPlanLineFlagGated:!0,turnStatusShellNoteLabels:!0,turnStatusSoleToolCaption:!0"),
    true,
  );
  assert.equal(
    surfaceGatesJs.includes("compactionBoundaryNotes:!0,narrationTailShownEarly:!0,sessionToolApprovalDocked:!0"),
    true,
  );

  const feedbackEntryJs = fs.readFileSync(path.join(assetsDir, "shared-27-CqODibFK.js"), "utf8");
  assert.equal(
    feedbackEntryJs.includes('function $D(allowHost=!0){const flag=pn("cowork_feedback_bundle"),host=__claudexCanSendProductFeedback(xn()?.account,ut);return(allowHost&&host)||flag}'),
    true,
  );

  const vendorHrefLeaks: string[] = [];
  for (const file of fs.readdirSync(assetsDir)) {
    if (!file.endsWith(".js")) continue;
    const text = fs.readFileSync(path.join(assetsDir, file), "utf8");
    const matches = text.match(/(?:[A-Za-z0-9_$]*[Hh]ref|docsUrl):"(?:https?:\/\/)?(?:[\w-]+\.)*(?:claude\.com|claude\.ai|anthropic\.com)[^"]*"/gi);
    if (matches) vendorHrefLeaks.push(`${file}: ${matches[0]}`);
  }
  assert.deepEqual(vendorHrefLeaks, [], "Vendor href leaks found in built JS chunks");
});

test("codexModelCatalog emits explicit serde-default booleans for Codex 0.144.1 runner compatibility", () => {
  const { models } = codexModelCatalog({
    modelEfforts: [{ model: "gpt-6.2-sol", efforts: ["low", "medium", "high", "xhigh"] }],
  });
  assert.ok(models.length > 0);
  for (const model of models) {
    assert.equal(
      typeof model.supports_reasoning_summaries,
      "boolean",
      `Missing boolean supports_reasoning_summaries on ${String(model.slug)}`,
    );
    assert.equal(
      typeof model.supports_parallel_tool_calls,
      "boolean",
      `Missing boolean supports_parallel_tool_calls on ${String(model.slug)}`,
    );
  }
});

test("Design gallery query params and Web startup probes are accepted cleanly", () => {
  const org = "11111111-1111-4111-8111-111111111111";
  const viewed = officialDesignArtifactTarget(
    "GET",
    `/api/frame/frames?rel=viewed&empty=exclude&thumb=1&limit=20&org=${org}`,
  );
  assert.equal(viewed?.kind, "list");
  assert.equal(viewed?.query?.rel, "viewed");
  assert.equal(viewed?.query?.empty, "exclude");

  const compact = officialDesignArtifactTarget(
    "GET",
    `/api/frame/frames?limit=12&org=${org}&view=compact`,
  );
  assert.equal(compact?.kind, "list");
  assert.equal(compact?.query?.view, "compact");

  assert.equal(isOfficialUiQuery("GET", "/api/banners", ""), true);
  assert.equal(isOfficialUiQuery("GET", "/api/account/current_appeal", ""), true);
  assert.equal(isOfficialUiQuery("GET", "/api/accounts/acc-123/invites", ""), true);
  assert.equal(isOfficialUiQuery("GET", "/api/frame/frames/external", `?org=${org}`), true);
  assert.equal(isOfficialUiQuery("GET", `/api/organizations/${org}/reflections/settings`, "?timezone=UTC"), true);
  assert.equal(isOfficialUiQuery("GET", "/api/account/standing", ""), true);
  assert.equal(isOfficialUiQuery("GET", `/api/bootstrap/${org}/cowork_sysprompt_map`, ""), true);
  assert.equal(isOfficialUiAction("PATCH", `/api/organizations/${org}/reflections/settings`), true);
  assert.equal(isOfficialUiAction("POST", `/api/organizations/${org}/reflections/time_spent`), true);
  assert.equal(isOfficialUiAction("POST", `/api/organizations/${org}/reflections/recaps/generate`), true);
  assert.equal(isOfficialUiAction("POST", "/api/banners/home-banner/dismiss"), true);
});

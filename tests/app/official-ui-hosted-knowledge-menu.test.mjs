import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { deriveSessionKnowledge } from "../../scripts/official-ui-host-session-knowledge.mjs";
import { defaultOfficial18Root } from "../../scripts/official-ui-resolve.mjs";

const file = "cb44b8460-Dh5QeHnB.js";
const asset = path.join(defaultOfficial18Root(), "ion-dist/assets/v1", file);

test("hosted Cowork reports failed knowledge changes and updates the checkbox only on success", { skip: !fs.existsSync(asset) }, async () => {
  const source = deriveSessionKnowledge(file, fs.readFileSync(asset, "utf8"));
  const action = source.match(/onAction:(\(\)=>\{\s*if\(w\|\|G\|\|X\)return;\s*let e=!V;[\s\S]*?\}),closeOnClick:!1/);
  assert.ok(action, "hosted knowledge row action");
  for (const { checked, response, expected } of [
    { checked: false, response: () => new Response(null, { status: 409 }), expected: ["enable-error"] },
    { checked: true, response: () => { throw Error("offline"); }, expected: ["disable-error"] },
    { checked: false, response: () => new Response(null, { status: 200 }), expected: [true] },
  ]) {
    const events = [];
    const requests = [];
    const onAction = vm.runInNewContext(action[1], {
      w: false, G: false, X: false, V: checked, s: false, l: "Manuals", P: false,
      __claudexManagedCowork: true, __claudexKnowledgeNew: false, __claudexHostedCowork: true,
      __claudexKnowledgeAccountUuid: "account", __claudexKnowledgeOrg: { uuid: "org" },
      __claudexKnowledgeSessionId: "session",
      fetch: async (url, options) => {
        requests.push([url, options.method, JSON.parse(options.body)]);
        return response();
      },
      __claudexKnowledgeStore: { getState: () => ({ write: (_account, _mode, _session, enabled) => events.push(enabled) }) },
      __claudexReportSaveError: () => events.push("enable-error"),
      ie: () => events.push("disable-error"),
    });
    await onAction();
    assert.deepEqual(requests, [[
      "/api/organizations/org/cowork/sessions/session/mcp-servers", "PUT",
      { builtin_servers: { knowledge_huaner_tech: !checked } },
    ]]);
    assert.deepEqual(events, expected);
  }
});

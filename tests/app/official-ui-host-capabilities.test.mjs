import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import {
  deriveOfficialUiHostCapabilityModule,
  hostCapabilityInputHashes,
  hostCapabilityRules,
  prepareOfficialUiHostCapabilities,
} from "../../scripts/official-ui-host-capabilities.mjs";
import { brandedModule } from "../../scripts/official-web-assets.mjs";
import { deriveOfficialCodeModes } from "../../scripts/official-ui-host-code-modes.mjs";

const official18Assets = path.join(
  process.env.CLAUDEX_OFFICIAL_18_ROOT ?? "work/official-18.35363.2",
  "ion-dist/assets/v1",
);

const fixtures = (anchor = (rule) => rule.before) => {
  const sources = new Map();
  for (const rule of hostCapabilityRules) {
    sources.set(rule.file, `${sources.get(rule.file) ?? ""}\n${anchor(rule)}`);
  }
  return sources;
};

test("SSH draft menus keep the selected host's command names", () => {
  const modules = prepareOfficialUiHostCapabilities(fixtures());
  const merge = vm.runInNewContext(
    modules.get("c5cd1b4dc-DK0YzQn2.js") + "\nkr",
  );
  const local = [{ name: "desktop-skill", description: "Desktop skill" }];
  const remote = [{ name: "remote-skill" }, { name: "example" }];
  assert.deepEqual(
    Array.from(merge(local, remote), ({ name }) => name),
    ["example", "remote-skill"],
  );
  assert.equal(merge(local, undefined).length, 0);
});

test("SSH drafts honor the remote model below user choices and above the account fallback", () => {
  const name = "c4710d990-BvPbrrOS.js";
  const raw = fs.readFileSync(path.join(official18Assets, name), "utf8");
  const module = deriveOfficialCodeModes(name, raw);
  const from = module.indexOf("const __claudexStoredDraftModel=");
  const to = module.indexOf(",Wn=Ki(", from);
  assert.ok(from >= 0 && to > from);
  const choose = (input) =>
    vm.runInNewContext(module.slice(from, to) + ";\nQ", {
      $: [],
      n: null,
      a: "ssh",
      Be: "default",
      ze: "account",
      ht: "remote",
      qt: "account",
      qe: false,
      c: null,
      vt: null,
      ln: null,
      dn: null,
      yt: undefined,
      t: { localPickInFlight: null },
      q: { sessionIsRemoteControlHost: false },
      Qe: new Set(),
      Tn: (model) => model !== null,
      Ut: () => false,
      Kt: () => null,
      N: (x) => x,
      Pt: () => [null, () => {}],
      S: () => {},
      b: (...args) => args,
      wa: { subscribe: () => () => {} },
      N0: () => false,
      N1: (_s, _i, _a, fn) => fn,
      N2: (_s, _i, _a, _b, fn) => fn,
      J2: () => true,
      J5: () => true,
      K2: (...args) => args.at(-1),
      K5: (...args) => args.at(-1),
      ...input,
    });
  assert.equal(choose({}), "remote");
  assert.equal(choose({ Be: "user_setting", ze: "saved" }), "saved");
  assert.equal(choose({ dn: "picked" }), "picked");
  assert.equal(
    choose({ n: { type: "local", id: "session" }, ln: "session-model" }),
    "session-model",
  );
  assert.equal(choose({ a: "local" }), "account");
  assert.equal(choose({ ht: null }), "account");
});

test("Code disables Send while an SSH draft's permission mode is loading", () => {
  const name = "cd96f2f13-5LkiueD2.js";
  const raw = fs.readFileSync(path.join(official18Assets, name), "utf8");
  const module = deriveOfficialCodeModes(name, raw);
  const from = module.indexOf("__claudexSshPermissionPending=");
  const to = module.indexOf(",io=", from);
  assert.ok(from >= 0 && to > from);
  const isSendDisabled = (envType, startIntent, input = {}) =>
    vm.runInNewContext("const " + module.slice(from, to) + ";\nro", {
      q: { envType, startIntent },
      Ln: "draft",
      i: false,
      Ut: false,
      _: false,
      s: false,
      c: false,
      ...input,
    });
  const pending = { kind: "local", permissionDefaultPending: true };
  assert.equal(isSendDisabled("ssh", pending), true);
  assert.equal(isSendDisabled("ssh", { kind: "local" }), false);
  assert.equal(isSendDisabled("ssh", { kind: "blocked", code: "no_folder" }), false);
  assert.equal(isSendDisabled("ssh", pending, { Ln: "active" }), false);
  assert.equal(isSendDisabled("local", pending), false);
  assert.equal(isSendDisabled("wsl", pending), false);
  assert.equal(
    isSendDisabled("bridge", { kind: "bridge-spawn", permissionDefaultPending: true }),
    false,
  );
  assert.equal(isSendDisabled("anthropic_cloud", { kind: "cloud" }), false);
  assert.equal(isSendDisabled("ssh", { kind: "local" }, { c: true }), true);
});

test("reopening an active local Code turn uses its start time before the new prompt arrives", () => {
  const name = "c06cf64bb-DitpWflo.js";
  const raw = fs.readFileSync(path.join(official18Assets, name), "utf8");
  const module = deriveOfficialCodeModes(name, raw);
  const from = module.indexOf("armResumedTurn(");
  const to = module.indexOf("clearMetaArmedTurn(", from);
  const scan = module.slice(module.indexOf("function sh("), module.indexOf("function ch("));
  assert.ok(from >= 0 && to > from && scan.length > 0);
  const now = 1_800_000_000_000;
  const startedAt = now - 2_000;
  const previousPrompt = { type: "user", timestamp: new Date(now - 25 * 60_000).toISOString() };
  const newPrompt = { type: "user", timestamp: new Date(startedAt).toISOString() };
  const assistantUpdate = { type: "assistant", message: { content: "working" } };
  const resume = (messages) => {
    const updates = [];
    const bucket = {
      pendingTurn: null,
      compactionStatus: null,
      engineCompaction: null,
      messages: { getSnapshot: () => messages },
    };
    const store = vm.runInNewContext(scan + "\n({" + module.slice(from, to) + "})", {
      Date: { now: () => now },
      Math,
      B: () => {},
      ch: () => null,
      Yh: () => null,
      ah: () => false,
      Sn: () => false,
      bn: () => false,
      Bn: () => false,
      oh: () => false,
      Ai: () => false,
      dh: () => [],
      rh: (message) => Date.parse(message.timestamp),
      J: () => bucket,
      G: {
        get: () => null,
        seedFromTail: (_id, rows) => updates.push(Array.from(rows)),
      },
      Y: (_id, change) => Object.assign(bucket, change(bucket)),
    });
    store.armResumedTurn("session", startedAt);
    return { runningFor: now - bucket.pendingTurn.startTime, seeded: updates[0] };
  };

  assert.deepEqual(resume([previousPrompt]), { runningFor: 2_000, seeded: [] });
  assert.deepEqual(resume([previousPrompt, newPrompt, assistantUpdate]), {
    runningFor: 2_000,
    seeded: [assistantUpdate],
  });
});

test("all pinned anchors are required; duplicate/missing/already transformed inputs fail closed", () => {
  const input = fixtures();
  assert.deepEqual(
    [...prepareOfficialUiHostCapabilities(input).keys()],
    [...input.keys()],
  );
  assert.deepEqual(input, fixtures(), "preparation never edits source inputs");
  for (const rule of hostCapabilityRules) {
    const missing = fixtures();
    missing.delete(rule.file);
    assert.throws(
      () => prepareOfficialUiHostCapabilities(missing),
      /Missing pinned/,
    );
    const duplicate = fixtures((entry) =>
      entry === rule ? entry.before + entry.before : entry.before,
    );
    assert.throws(
      () => prepareOfficialUiHostCapabilities(duplicate),
      /anchor mismatch/,
    );
    const changed = fixtures((entry) =>
      entry === rule ? entry.before.slice(1) : entry.before,
    );
    assert.throws(
      () => prepareOfficialUiHostCapabilities(changed),
      /anchor mismatch/,
    );
  }
  assert.throws(
    () =>
      prepareOfficialUiHostCapabilities(
        prepareOfficialUiHostCapabilities(input),
      ),
    /anchor mismatch/,
  );
});

test("readonly marker fixes personal ownership without granting edit/remove or overriding real org policy", () => {
  const rule = hostCapabilityRules.find(
    (r) => r.name === "separate-skill-ownership-from-edit-capability",
  );
  const Et = vm.runInNewContext(`${rule.after}; Et`, {
    P: (e) => e.canEdit === true,
    R: (e) => e.source === "plugin",
  });
  const base = {
    source: "custom",
    creatorType: "user",
    partitionBy: "account",
    canEdit: false,
    canRemove: false,
  };
  assert.equal(Et(base), "org", "unmarked upstream behavior untouched");
  assert.equal(Et({ ...base, claudexReadOnly: true }), "you");
  assert.equal(Et({ ...base, claudexReadOnly: "true" }), "org");
  assert.equal(
    Et({ ...base, claudexReadOnly: true, partitionBy: "organization" }),
    "org",
  );
  assert.equal(Et({ ...base, claudexReadOnly: true, isShared: true }), "org");
  assert.equal(
    Et({ ...base, claudexReadOnly: true, creatorType: "anthropic" }),
    "anthropic",
  );
  assert.equal(base.canEdit, false);
  assert.equal(base.canRemove, false);
});

test("only marked personal skill readonly gets host explanation; all other restrictions remain upstream", () => {
  const rule = hostCapabilityRules.find(
    (r) =>
      r.name ===
      "explain-personal-skill-host-readonly-without-fake-org-policy",
  );
  const V = vm.runInNewContext(`${rule.after}\n return 'original-policy'; }\nV`);
  const base = {
    claudexReadOnly: true,
    source: "custom",
    creatorType: "user",
    partitionBy: "account",
    canRemove: false,
  };
  assert.equal(V(base), "host_read_only");
  for (const change of [
    { claudexReadOnly: false },
    { claudexReadOnly: "true" },
    { partitionBy: "organization" },
    { isShared: true },
    { backingPluginRequired: true },
    { source: "plugin" },
    { canRemove: true },
  ]) {
    assert.equal(V({ ...base, ...change }), "original-policy");
  }
});

test("full pinned derivation rejects forged modules missing semantic fingerprints", () => {
  for (const rule of hostCapabilityRules) {
    assert.match(hostCapabilityInputHashes[rule.file], /^[a-f0-9]{64}$/);
    assert.throws(
      () => deriveOfficialUiHostCapabilityModule(rule.file, "/* forged */"),
      /anchor mismatch/,
    );
  }
  assert.equal(
    deriveOfficialUiHostCapabilityModule("unrelated.js", "unchanged"),
    "unchanged",
  );
});

test("normalizer preserves boolean host capabilities independently of upstream edit access", () => {
  const rule = hostCapabilityRules.find(
    (r) => r.name === "preserve-skill-host-capabilities",
  );
  const normalize = vm.runInNewContext(`(e) => ({${rule.after}})`);
  for (const marker of [true, false, "true", undefined]) {
    const result = normalize({
      viewer: {
        installed: {
          claudex_read_only: marker,
          claudex_can_edit_contents: marker,
          can_edit: false,
        },
      },
    });
    assert.equal(result.claudexReadOnly, marker === true);
    assert.equal(result.claudexCanEditContents, marker === true);
    assert.equal(result.canEdit, false);
  }
});

test("host readonly wording is narrow and unknown/upstream reasons retain their branch", () => {
  const rule = hostCapabilityRules.find(
    (r) => r.name === "display-skill-host-readonly-reason",
  );
  const render = vm.runInNewContext(
    `${rule.after}\n default: return 'original-reason'; } }\n _`,
  );
  assert.equal(render({}, "host_read_only"), "Read-only in this Web connection");
  assert.equal(render({}, "required"), "original-reason");
  assert.equal(render({}, null), "original-reason");
});

test("readonly control mapping uses existing neutral reason without enabling removal", () => {
  const rule = hostCapabilityRules.find(
    (r) => r.name === "preserve-neutral-readonly-control-reason",
  );
  const map = vm.runInNewContext(
    `${rule.after}\n default: return 'upstream'; } }\n bo`,
  );
  assert.equal(map("host_read_only"), "other");
  assert.equal(map("org_required"), "upstream");
});

test("18.35363.2 Contents editor accepts only explicit host contents grant", () => {
  const file = "c24c8737b-DhwRpcpG.js";
  const source = fs.readFileSync(path.join(official18Assets, file), "utf8");
  const detail = deriveOfficialUiHostCapabilityModule(file, brandedModule(source));
  const match = detail.match(/ze=J4\(\$,21,g,Le,W,Re\)\?K4\(\$,21,g,Le,W,Re,[^)]+\):\$\[25\]/);
  assert.ok(match);
  const canEditContents = vm.runInNewContext(
    `(W, g = null, Le = false, Re = false) => { const ${match[0]}; return ze; }`,
    {
      $: [],
      J4: () => true,
      K4: (...args) => args.at(-1),
    },
  );
  const own = { source: "custom", creatorType: "user", partitionBy: "account", canEdit: false };
  const granted = { ...own, claudexCanEditContents: true };
  assert.equal(canEditContents(granted, null), true);
  assert.equal(canEditContents(own, null), false);
  assert.equal(canEditContents(granted, "wrapped-plugin"), false);
  assert.equal(canEditContents({ ...own, claudexCanEditContents: "true" }, null), false);
});

test("18.35363.2 toggle helper requires explicit canToggle === true for readonly skills", () => {
  const file = "ce5782205-DP6cBM5H.js";
  const source = fs.readFileSync(path.join(official18Assets, file), "utf8");
  const transformed = deriveOfficialUiHostCapabilityModule(file, brandedModule(source));
  const fn = transformed.match(/function d\(e\)\{[^}]+\}/)?.[0];
  assert.ok(fn);
  const canToggleSkill = vm.runInNewContext(`${fn}\nd`, { a: () => true });
  for (const enabled of [true, false]) {
    const skill = { enabled, source: "custom", skillName: "review", canToggle: false };
    const readOnly = { ...skill, claudexReadOnly: true };
    assert.equal(canToggleSkill(readOnly), false);
    assert.equal(canToggleSkill({ ...readOnly, canToggle: true }), true);
    assert.equal(canToggleSkill({ ...readOnly, canToggle: "true" }), false);
    assert.equal(canToggleSkill({ ...readOnly, canToggle: undefined }), false);
    assert.equal(canToggleSkill({ ...skill, canToggle: true }), true);
  }
});

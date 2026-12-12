import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import test from "node:test";
import ts from "typescript";
import { retiredChatPages, unifiedChatFiles } from "../scripts/official-ui-unified-chat.mjs";

const directory = "build/official-ui/ui/assets/v1";
const source = (file) => fs.readFileSync(path.join(directory, file), "utf8");
const parse = (file) => ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true);
function declaration(file, name) {
  return parse(file).statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
}
function callable(file, name, globals) {
  const node = declaration(file, name);
  assert.ok(node, name);
  return vm.runInNewContext("(" + node.getText() + ")", globals);
}

test("the shipped interface contains no standalone Cowork creation page or task command", () => {
  const manifest = JSON.parse(fs.readFileSync("build/official-ui/manifest.json", "utf8"));
  assert.equal(manifest.hostParity?.steps?.includes("unifiedChat"), true);
  for (const name of retiredChatPages) assert.equal(fs.existsSync(path.join(directory, name)), false);
  for (const file of fs.readdirSync(directory)) {
    if (!file.endsWith(".js")) continue;
    const text = source(file);
    for (const name of retiredChatPages) assert.ok(!text.includes(name), `${file} still loads ${name}`);
    assert.ok(!text.includes("new_task_nav"), `${file} still registers a separate task command`);
  }
});

test("all reported combinations of legacy areas have one Chat home and at most Code", () => {
  const file = "shared-46-COUEDbjK.js";
  for (const reported of [[], ["chat"], ["cowork"], ["code"], ["chat", "cowork"], ["cowork", "code"], ["chat", "cowork", "code"]]) {
    for (const home of ["chat", "cowork"]) {
      const modes = callable(file, "NK", {
        Fd: () => reported,
        Om: () => false,
        pK: () => ({ reason: null, discoveryUpsell: undefined, hidden: false }),
        AK: () => home,
        MK: [],
      })();
      assert.ok(modes.length <= 2);
      assert.ok(modes.filter((mode) => mode !== "code").length <= 1);
      const labels = callable(file, "sK", { AK: () => home, oK: { code: { mode: "code", label: "Code" } } })();
      assert.deepEqual(
        Array.from(modes, (mode) => labels[mode].label),
        reported.some((mode) => mode !== "code") && reported.includes("code")
          ? ["Claudex", "Code"]
          : [],
      );
    }
  }
});

test("cold-boot iO clamp and Bz keep chat mode without cowork Beta flicker on host Web", () => {
  const file = "shared-46-COUEDbjK.js";
  const text = source(file);
  assert.ok(text.includes('!s&&(!S||m)?"chat":"cowork"'));
  assert.ok(text.includes("let __claudexWebHost=typeof window!==\"undefined\"&&!!window.__claudexOfficialAccountContext"));

  const Bz = callable(file, "Bz", {
    window: { __claudexOfficialAccountContext: { accountUuid: "acc-1" } },
    J9: () => new Array(20),
    J1: () => true,
    I1: (_s, _i, v) => v,
    J5: () => true,
    K5: () => {},
    K1: () => {},
    N1: (_s, _i, _d, v) => v,
    kt: () => false,
    hf: () => false,
    Oc: () => ({ loading: true, status: "unknown", featureGateEnabled: false }),
    Yv: () => true,
    af: () => false,
    ar: () => false,
    yc: () => ({ status: "unavailable" }),
    xo: () => ({ onThisDevice: false }),
    Xy: () => false,
    ml: () => false,
    Jn: () => false,
    qz: () => false,
    Vv: () => false,
    Lv: () => ({ reason: null }),
    Jv: () => false,
    Om: () => false,
    Wz: () => false,
    Qd: true,
    Hz: (e) => e !== "chat" && e !== "cowork",
    Vz: (e) => e !== "chat" && e !== "cowork",
    Uz: (e) => e !== "code",
    kr: (v) => v,
    N: () => {},
    k: (v) => [v],
    Nd: () => {},
  });
  const modes = Bz();
  assert.equal(modes.includes("chat"), true);
  assert.equal(modes.includes("cowork"), false);
});

test("old task links resolve to Chat before any stored layout or feature selection", () => {
  const route = callable("index-D4cbgaZ8.js", "NBt", {
    URLSearchParams,
    FC: (value) => value,
  });
  for (const pathname of ["/task", "/task/new", "/task/examples", "/cowork", "/cowork/new", "/new"]) {
    assert.throws(
      () => route({ location: { pathname, searchStr: "?mode=cowork&surface=cowork&prompt=keep" } }),
      (result) => result.href === "/new?prompt=keep" && result.replace === true,
    );
  }
  assert.throws(
    () => route({ location: { pathname: "/settings/cowork", searchStr: "" } }),
    (result) => result.href === "/settings/general",
  );
});

test("Windows unified sessions lift the title row into the single chrome strip and redirect official downloads", () => {
  const frameSource = source("ca2ef848d-DB7vm2Fo.js");
  assert.ok(
    frameSource.includes("ju=Ss.show,Nu=!wt,Pu=S!==void 0,"),
    "titleRowRidesChromeStrip must stay enabled for unified cowork sessions on Windows WCO",
  );

  const indexSource = source("index-D4cbgaZ8.js");
  assert.ok(
    indexSource.includes('path:"downloads",component:__claudexDownloadsRoute,'),
    "/downloads SPA route must redirect to Claudex downloads",
  );
  assert.ok(
    indexSource.includes('{path:"download",component:__claudexDownloadsRoute,'),
    "/download singular SPA route must redirect to Claudex downloads",
  );

  for (const file of fs.readdirSync(directory)) {
    if (!file.endsWith(".js")) continue;
    const text = source(file);
    assert.ok(
      !text.includes("claude.ai/download"),
      `${file} still links to official claude.ai/download`,
    );
  }
});

test("the shared modules expose only valid JS syntax", () => {
  for (const file of unifiedChatFiles)
    execFileSync(process.execPath, ["--check", path.join(directory, file)], { stdio: "pipe" });
});

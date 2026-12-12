import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { deriveOfficialUiHostProjectWorkspaceModule } from "../../scripts/official-ui-host-project-workspace.mjs";
import { deriveOfficialUiHostProjectKnowledgeModule } from "../../scripts/official-ui-host-project-knowledge.mjs";
import { frame, original, rendererImports } from "../support/official-project-runtime.mjs";

const renderer = readFileSync(new URL("../../scripts/official-host/project-workspace.mjs", import.meta.url), "utf8")
  .replace(/^import .+;\n/gm, "")
  .replace(/^export /gm, "");

function mount(workspaces) {
  const selection = { selection: null, select: (value) => { selection.selection = value; } };
  const ctx = { account: { uuid: "account-a", claudex_project_workspaces: workspaces }, activeOrganization: { uuid: "personal-a" } };
  const requests = [];
  let result;
  const render = vm.runInNewContext(`${renderer}\n({ ClaudexProjectScope, ClaudexProjectChatRoute, useClaudexProjectMenu, rememberClaudexProjectChat, isClaudexProjectChat })`, {
    createContext() {},
    useContext: () => selection,
    useAccount: () => ctx,
    useGet(path, options) {
      if (options.enabled) requests.push({ path, queryKey: Array.from(options.queryKey) });
      return result ?? {};
    },
    ClaudexProjectAccount: ({ workspace }) => workspace?.uuid ?? ctx.activeOrganization.uuid,
    jsx: (component, props) => component(props),
  });
  return {
    ctx, requests,
    show(projectUuid, lookup) {
      result = lookup;
      return render.ClaudexProjectScope({ projectUuid, pending: "Loading", renderError: () => "Retry" });
    },
    showChat(conversationUuid, lookup) {
      result = lookup;
      return render.ClaudexProjectChatRoute({ conversationUuid, pending: "Loading", children: "Chat" });
    },
    remember: render.rememberClaudexProjectChat,
    isProjectChat: (conversation) => render.isClaudexProjectChat(ctx.account.uuid, conversation),
    menu: (onSelect = () => {}) => render.useClaudexProjectMenu({ formatMessage: (message) => message.defaultMessage }, onSelect),
  };
}

test("the project workspace choice changes lists for the current account without changing its personal organization", () => {
  const fixture = mount([{ uuid: "alpha", name: "Alpha" }, { uuid: "beta", name: "Beta" }]);
  assert.equal(fixture.show(), "personal-a");
  assert.deepEqual(Array.from(fixture.menu().items, ({ label }) => label), ["Personal", "Alpha", "Beta"]);
  fixture.menu((category) => assert.equal(category, "mine")).items[2].onSelect();
  assert.equal(fixture.show(), "beta");
  assert.equal(fixture.menu().items[2].checked, true);
  assert.deepEqual(fixture.ctx.activeOrganization, { uuid: "personal-a" });
  fixture.ctx.account.uuid = "account-b";
  fixture.ctx.activeOrganization.uuid = "personal-b";
  assert.equal(fixture.show(), "personal-b");
  assert.deepEqual(fixture.requests, []);
});

test("a copied project link resolves the authorized workspace before the project renders", () => {
  const fixture = mount([{ uuid: "alpha", name: "Alpha" }, { uuid: "beta", name: "Beta" }]);
  fixture.menu().items[2].onSelect();
  assert.equal(fixture.show("project", { isPending: true }), "Loading");
  assert.equal(fixture.show("project", { isSuccess: true, data: { organization_uuid: "alpha" } }), "alpha");
  assert.equal(fixture.show("project", { isSuccess: true, data: { organization_uuid: "another" } }), "Retry");
  assert.equal(fixture.show("project", { isError: true, error: { statusCode: 503 } }), "Retry");
  assert.equal(fixture.show("project", { isError: true, error: { statusCode: 404 } }), "personal-a");
  assert.deepEqual(fixture.requests[0], {
    path: "/api/claudex/project-organizations/resolve/project",
    queryKey: ["claudex_project_organization", "account-a", "project"],
  });
  assert.equal(fixture.show(), "beta");
});

test("project Chat uses the current account's original REST conversation across navigation and reopen", () => {
  const fixture = mount([{ uuid: "alpha", name: "Alpha" }]);
  fixture.remember("account-a", "launched");
  assert.equal(fixture.showChat("launched", { isPending: true }), "Chat");
  assert.deepEqual(fixture.requests, []);
  assert.equal(fixture.isProjectChat("launched"), true);
  assert.equal(fixture.showChat("reopened", { isPending: true }), "Loading");
  assert.deepEqual(fixture.requests[0], {
    path: "/api/organizations/personal-a/chat_conversations/reopened?claudex_project_binding=1",
    queryKey: ["claudex_project_chat", "account-a", "personal-a", "reopened"],
  });
  assert.equal(fixture.showChat("reopened", { data: { claudex_project_organization_uuid: "alpha" } }), "Chat");
  assert.equal(fixture.isProjectChat("reopened"), true);
  assert.equal(fixture.showChat("ordinary", { data: { claudex_project_organization_uuid: null } }), "Chat");
  assert.equal(fixture.isProjectChat("ordinary"), false);
  fixture.ctx.account.uuid = "account-b";
  assert.equal(fixture.isProjectChat("launched"), false);
  assert.equal(fixture.isProjectChat("reopened"), false);
});

function mountComponent(t, component) {
  const node = document.body.appendChild(document.createElement("div"));
  const root = frame.S(node);
  t.after(() => { frame.Wo.flushSync(() => root.unmount()); node.remove(); });
  let result;
  function Capture(props) {
    result = component(props);
    return null;
  }
  return props => {
    frame.Wo.flushSync(() => root.render(frame.Qo(Capture, props)));
    return result;
  };
}

function declarations(source, names) {
  const tree = ts.createSourceFile("project.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  return tree.statements.flatMap(node => {
    if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) return [node.getText()];
    if (!ts.isVariableStatement(node)) return [];
    return node.declarationList.declarations.filter(d => names.includes(d.name.getText()))
      .map(d => "const " + d.getText() + ";");
  }).join("\n");
}

test("the official project detail selects Cowork only for a local Cowork project", t => {
  const file = "c71dee58b-YJuZfrlt.js";
  const source = deriveOfficialUiHostProjectWorkspaceModule(file, original(file));
  let project;
  const route = mountComponent(t, vm.runInNewContext(declarations(source, ["rE"]) + ";rE", {
    ...rendererImports(source),
    gc: () => ({}), Kc: () => true, Yn: () => true, Zn: () => false,
    Va: uuid => ({ data: { ...project, uuid } }),
    Gn: "layout", us: { chat: "chat" }, Ue: value => value, Ja: { Haystack: "haystack", Meeting: "meeting" },
    Cn: value => value, Ru() {}, kn() {}, $T: () => false, WT() {}, Co() {}, tl() {}, yb() {},
    vi: () => ({}), ki() {}, Ke() {}, dm() {}, Bn: () => ({}), QT: () => false, Aa: new Set(),
    Qe: () => ({ activeOrganization: { uuid: "org" } }), zT: "project",
  }));
  project = { name: "Shared" };
  const shared = route({ uuid: "shared", composer: "cowork" });
  assert.equal(shared.props.shows, "chat");
  assert.equal(shared.props.children.props.composer, "chat");
  project = { name: "Personal", claudex_local_cowork: true };
  const local = route({ uuid: "local", composer: "cowork" });
  assert.equal(local.props.shows, "address");
  assert.equal(local.props.children.props.composer, "cowork");
  assert.equal(route({ uuid: "local" }).props.children.props.composer, "chat");
});

test("the official project preview separates shared file bytes from personal aliases", async t => {
  const file = "ca12e49f2-CTHhEeDS.js";
  const source = deriveOfficialUiHostProjectKnowledgeModule(file, original(file));
  const paths = original("shared-26-X6pccS4w.js");
  const requested = [];
  let scope, query;
  const render = mountComponent(t, vm.runInNewContext([
    declarations(paths, ["Lx", "Rx", "Bx"]), "const le=Bx;",
    declarations(source, ["zt", "En"]), "En",
  ].join("\n"), {
    ...rendererImports(source),
    P: () => ({}), __claudexProjectAccount: () => scope, ae: () => ({ displayFileType: "rich" }),
    ue: () => false, T: () => async url => { requested.push(url); return new Response("data"); },
    N: options => { query = options; return { isPending: true }; }, pe: "loading",
  }));
  const shared = "/api/organizations/shared/projects/project/knowledge/file";
  const row = { file_uuid: "file", file_name: "data.csv", preview_url: shared };
  scope = { activeOrganization: { uuid: "shared" }, claudexProjectWorkspace: { uuid: "shared" } };
  render({ file: row });
  assert.equal(query.staleTime, 0);
  assert.equal(query.queryKey[2], shared);
  await query.queryFn({});
  render({ file: { ...row, preview_url: null } });
  await query.queryFn({});
  scope = { activeOrganization: { uuid: "personal" } };
  render({ file: row });
  assert.equal(query.staleTime, Infinity);
  assert.equal(query.queryKey[1], "personal");
  await query.queryFn({});
  render({ file: { ...row, file_name: "data.XLS" } });
  await query.queryFn({});
  assert.deepEqual(requested, [
    shared,
    "/api/organizations/shared/files/file/contents",
    "/api/organizations/personal/files/file/contents",
    "/api/organizations/personal/files/file/preview",
  ]);
});

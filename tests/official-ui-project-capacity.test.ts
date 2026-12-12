import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { bootstrapOf } from "../electron/official-ui/api/bootstrap";
import { organizationUuid, type AdapterContext } from "../electron/official-ui/api/context";
import { organizationProjectRoute } from "../electron/official-ui/api/organization-projects";
import { projectsRoute } from "../electron/official-ui/api/projects";
import { ProjectKnowledgeStore } from "../electron/projects/project-knowledge";
import type { Project } from "../shared/types";

const directory = path.resolve("build/official-ui/ui/assets/v1");

function functions(file: string, ...names: string[]) {
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(directory, file), "utf8"),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  return names.map(name => {
    const fn = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
    assert.ok(fn, `${file} contains ${name}`);
    return fn.getText(source);
  }).join("\n");
}

const consumer = [
  functions("shared-160-FX4Old8v.js", "PS"),
  functions("shared-25-BAC41CMj.js", "RS", "HS", "KS", "GS"),
  functions("c71dee58b-YJuZfrlt.js", "ab", "Tv", "uy"),
].join("\n");

test("the original project meter and Add control use the store's byte quota", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "project-capacity-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const recorded = {
    org_growthbook: {
      features: {
        "2014784443": { defaultValue: true },
        "815173524": { defaultValue: { limit: 2_000_000, search_threshold: 50_000 } },
      },
    },
  };
  fs.mkdirSync(path.join(root, "data"));
  fs.writeFileSync(path.join(root, "data/bootstrap-defaults.json"), JSON.stringify(recorded));
  const project = {
    id: "capacity-project", kind: "chat", name: "Capacity",
    description: "", instructions: "", createdAt: 1,
  } satisfies Project;
  const store = new ProjectKnowledgeStore(root, () => [project]);
  const folder = store.folder(project.id);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "notes.txt"), Buffer.alloc(7_808, "x"));
  const pdf = path.join(folder, "scan.pdf");
  fs.writeFileSync(pdf, "%PDF-1.7\n");
  fs.truncateSync(pdf, 30 * 1024 * 1024);
  const ctx = {
    root,
    readOnly: true,
    account: () => ({ id: "owner", name: "Owner" }),
    settings: () => ({ providers: [] }),
    modelCatalog: async () => null,
    snapshot: async () => ({ projects: [project] }),
    call: async (method: string) => method === "listProjectKnowledge" ? store.list(project.id) : undefined,
    log: () => {},
  } as unknown as AdapterContext;
  const bootstrap = await bootstrapOf(ctx);
  let stats: { knowledge_size: number; max_knowledge_size: number; use_project_knowledge_search: boolean; percentage_used: number };
  const route = `/api/organizations/${organizationUuid("owner")}/projects/${project.id}/kb/stats`;
  const readStats = async () => {
    await projectsRoute(
      { method: "GET" } as Parameters<typeof projectsRoute>[0],
      {
        writeHead: (status: number) => assert.equal(status, 200),
        end: (body: string) => { stats = JSON.parse(body); },
      } as unknown as Parameters<typeof projectsRoute>[1],
      route, new URL(route, "http://fixture.invalid"), ctx,
    );
  };
  const last = (...values: unknown[]) => values.at(-1);
  const disabled = (...args: unknown[]) => {
    assert.equal(last(...args), false);
    return {};
  };
  const context = vm.createContext({
    features: bootstrap.org_growthbook.features,
    J9: () => [], J1: () => true, J2: () => true,
    K1: last, K2: last, N0: last, N1: last, N2: last, N3: last, N4: last, N5: last, G1: last, G2: last,
    Ad: () => false, Ze: () => ({ isAvailable: false }), Qt: () => false,
    Jd: () => ({ models: [] }), tr: undefined,
    Df: disabled, Gd: disabled, zf: disabled,
    yf: (id: string, enabled: boolean) => {
      assert.equal(id, project.id);
      assert.equal(enabled, true);
      return { data: stats };
    },
    Z: () => ({}), c: () => ({}), l: (initial: unknown) => [initial, () => {}],
    Ev: () => ({}), pv: () => ({}), Bn: () => ({}), wv: {}, Sp: () => ({}), Va: () => ({}),
    Ya: () => ({}), Mr: () => false, Cp: () => ({}),
    ob: "meter", Av: "add", zv: "dialog", s: "fragment",
    d: (_tag: unknown, props: unknown) => props, o: last, g: (...nodes: unknown[]) => nodes,
  });
  const capacity = vm.runInContext(`${consumer}
    function Jt(name) { return features[PS(name)].defaultValue; }
    function tn(name, key, fallback) { return Jt(name)[key] ?? fallback; }
    const dc = GS, Sc = HS;
    projectUuid => {
      const props = { projectUuid };
      const [, add] = Tv(props);
      return { pct: ab(props).pct, full: add.isOverProjectKnowledgeLimit, dropFull: uy(props).atCapacity };
    }
  `, context);
  await readStats();
  assert.equal(stats!.knowledge_size, 31_465_088);
  assert.equal(stats!.max_knowledge_size, 100_000_000);
  assert.equal(stats!.use_project_knowledge_search, false);
  const verify = (pct: number, full: boolean) => {
    const view = capacity(project.id);
    assert.equal(view.pct, pct);
    assert.equal(view.full, full);
    assert.equal(view.dropFull, full);
    assert.equal(stats.percentage_used, pct);
  };
  verify(32, false);

  const extra = ["second.pdf", "third.pdf", "fourth.pdf"].map(name => path.join(folder, name));
  for (const file of extra) fs.writeFileSync(file, "%PDF-1.7\n");
  fs.truncateSync(extra[0], 30 * 1024 * 1024);
  fs.truncateSync(extra[1], 30 * 1024 * 1024);
  const remainder = 100_000_000 - 3 * 30 * 1024 * 1024 - 7_808;
  fs.truncateSync(extra[2], remainder + 1);
  await readStats();
  verify(100, true);

  fs.truncateSync(extra[2], remainder);
  await readStats();
  verify(100, false);
  await assert.rejects(store.add(project.id, [{ name: "new.txt", data: Buffer.from("x") }]),
    { code: "project_storage_full" });
  const replaced = await store.add(project.id, [{ name: "notes.txt", data: Buffer.from("x") }]);
  assert.equal(replaced.bytes, 100_000_000 - 7_807);
  for (const file of [pdf, ...extra]) fs.unlinkSync(file);
  await readStats();
  verify(1, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, "data/bootstrap-defaults.json"), "utf8")), recorded);
});

test("organization project capacity counts all file bytes with the same meter rounding", async () => {
  const organization = organizationUuid("shared");
  const id = "11111111-1111-4111-8111-111111111111";
  const url = new URL(`http://fixture.invalid/api/organizations/${organization}/projects/${id}/kb/stats`);
  const ctx = {
    account: () => ({ id: "owner" }),
    organizationProjects: {
      baseUrl: "https://fixture.invalid",
      call: async () => ({
        limitBytes: 100_000_000,
        files: [{ id, name: "note.txt", size: 7808, mime: "text/plain", createdAt: "", updatedAt: "" }],
      }),
      readKnowledge: assert.fail,
      uploadKnowledge: assert.fail,
    },
  } as unknown as AdapterContext;
  let result: unknown;
  const handled = await organizationProjectRoute(
    { method: "GET" } as Parameters<typeof organizationProjectRoute>[0],
    {
      writeHead: (status: number) => assert.equal(status, 200),
      end: (body: string) => { result = JSON.parse(body); },
    } as unknown as Parameters<typeof organizationProjectRoute>[1],
    url, ctx,
  );
  assert.equal(handled, true);
  assert.deepEqual(result, {
    use_project_knowledge_search: false,
    knowledge_size: 7808, max_knowledge_size: 100_000_000, percentage_used: 1,
  });
});

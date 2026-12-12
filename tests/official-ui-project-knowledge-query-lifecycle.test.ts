import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
// @ts-expect-error The renderer fixture loads the official JavaScript runtime.
import { frame, query, original, rendererImports } from "./support/official-project-runtime.mjs";

const source = original("shared-18-Bt3NXvw5.js");
const tree = ts.createSourceFile("project.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const functions = tree.statements.filter(node =>
  ts.isFunctionDeclaration(node) && ["$I", "eL", "tL", "oL", "fL", "sL", "cL"].includes(node.name?.text ?? ""),
).map(node => node.getText(tree)).join("\n");
const panel = fs.readFileSync("scripts/official-host/project-knowledge-error.mjs", "utf8")
  .replace(/^import .*;$/gm, "").replace(/^export /gm, "");
const { Qo: jsx, $o: jsxs, Ns: useState, Ms: useRef, ws: useEffect, S: createRoot } = frame;
const { s: useQuery, p: useQueryClient, m: QueryClient, f: Provider } = query;

function fixture(t: TestContext, forceEnabled: boolean) {
  const node = document.body.appendChild(document.createElement("div"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const root = createRoot(node);
  t.after(() => { root.unmount(); client.clear(); node.remove(); });
  let docs = 0, files = 0;
  const hooks = vm.runInNewContext(functions + "\n({ useDocs: oL, useFiles: fL })", {
    ...rendererImports(source),
    Y: () => ({ activeOrganization: { uuid: "org" } }),
    lr: () => false, mp: true, Sp: null, Cp: null,
    W: (url: string, options: object) => useQuery({
      ...options,
      queryFn: async () => {
        if (url.endsWith("/files")) files++;
        else {
          assert.equal(url, "/api/organizations/org/projects/project/docs?compact=true");
          if (++docs <= 4) throw Error("Read failed");
        }
        return [];
      },
    }),
  });
  const wrap = vm.runInNewContext(panel + "\nwithProjectKnowledgeError", {
    jsx, jsxs, useState, useRef, useEffect, useQueryClient, syncQueryName: "project_sync_list",
    useIntl: () => ({ formatMessage: (message: any) => message.defaultMessage }),
    useDocs: (id: string, enabled: boolean) => hooks.useDocs(id, forceEnabled || enabled),
    useFiles: (id: string, enabled: boolean) => hooks.useFiles(id, forceEnabled || enabled),
    Status: ({ headline, ctaLabel, ctaBusy, onCtaClick }: any) => jsxs("div", {
      children: [headline, jsx("button", { children: ctaLabel, disabled: ctaBusy, onClick: onCtaClick })],
    }),
  });
  function Parent() {
    const docs = hooks.useDocs("project"), files = hooks.useFiles("project");
    return wrap(docs.isError || files.isError, 1, {
      projectUuid: "project", organizationUuid: "org", accountUuid: "owner",
    }, jsx("span", { children: "Available file" }));
  }
  frame.Wo.flushSync(() => root.render(jsx(Provider, { client, children: jsx(Parent, {}) })));
  return { reads: () => ({ docs, files }), node };
}

async function until(check: () => boolean) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail("Project query did not settle");
}

test("mounting another enabled observer retries the failed query without a user action", async t => {
  const f = fixture(t, true);
  await until(() => f.reads().docs >= 3);
});

test("the partial knowledge panel waits for Retry and retains the available file", async t => {
  const f = fixture(t, false);
  await until(() => !!f.node.querySelector("button"));
  assert.deepEqual(f.reads(), { docs: 1, files: 1 });
  assert.match(f.node.textContent!, /Something went wrong/);
  assert.match(f.node.textContent!, /Available file/);
  f.node.querySelector("button")!.click();
  await until(() => f.reads().docs >= 2 && f.reads().files >= 2 && !!f.node.querySelector("button:enabled"));
  assert.deepEqual(f.reads(), { docs: 2, files: 2 });
  assert.match(f.node.textContent!, /Something went wrong/);
});

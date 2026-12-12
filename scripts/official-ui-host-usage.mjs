/** Authorized exact host-only readonly plan view & context popover balance for 18.35363.2. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostUsageRevision =
  "claudex-readonly-usage-v3+zecous-transfer-v1+context-balance-v2";

export const hostUsageAssets = [
  ["assets/v1/claudex-host-usage.js", "scripts/official-host/usage-panel.mjs"],
  ["assets/v1/claudex-zecous-migration.js", "scripts/official-host/zecous-migration.mjs"],
];

export const hostUsageOriginalHashes = {
  "c2d611398-4cDlLS42.js":
    "fb6c8dc594a4bba61770941ead7ea32464cde5fcb93cb819830ffc1afaa9d596",
  "cbd002ec3-C8GUiIRT.js":
    "1cc02f71158c17d04d95cd452e4c386315900af11587b2e6dedd52b00d1a6f8f",
  "c71860c77-k3wuUsJQ.js":
    "84a8684226b0fa9498ca6785e0c94123bbe78cadc2af9ed0d42ec7bb04bc3cab",
  "cbbbe68ed-BSLTlbTH.js":
    "97a9546ad45d06f0185416103ff0362c2ea7b227dbf10d7a1737e27a1a38da69",
  "shared-35-pVyqMFDc.js":
    "8f62ad612694b0de2306f9b08f912bd858df4c9b045b58612ec0cd2bdbb90efe",
};

export const hostUsageInputHashes = { ...hostUsageOriginalHashes };

const imported =
  'import {hasHostUsage as __claudexHasUsage, HostUsagePanel as __claudexUsagePanel} from "./claudex-host-usage.js";\n';

export const hostUsageRules = [
  {
    file: "c2d611398-4cDlLS42.js",
    name: "host-context-popover-balance-footer",
    before:
      '(b||x)&&t(n,s((r||z||N||T!==void 0||D!==void 0)&&a("div",{className:"mx-pad-lg my-xs h-px bg-alpha-2 first:hidden"}),b&&a(W,{link:b}),x&&a(G,{onClick:x})))',
    after:
      'b||x?t(n,s((r||z||N||T!==void 0||D!==void 0)&&a("div",{className:"mx-pad-lg my-xs h-px bg-alpha-2 first:hidden"}),b&&a(W,{link:b}),x?a(G,{onClick:x}):a(__claudexContextBalance,{standalone:!0}))):a(__claudexContextBalance,{standalone:!0,ruled:Boolean(r||z||N||T!==void 0||D!==void 0)})',
  },
  {
    file: "c2d611398-4cDlLS42.js",
    name: "host-context-popover-balance-breakdown-row",
    before:
      'function G(e){let $=J9(3),{onClick:t}=e,n=N0($,0,0)||($[0]=a(M,{defaultMessage:"See detailed breakdown",id:"x/GsNfUEi/"}));return N1($,1,t,0)||($[2]=o("div","flex px-lg py-xs",a(b.Close,{render:a(_,{size:"xs",onClick:t,children:n})})))}',
    after:
      'function G(p){let $=J9(3),{onClick:t}=p,n=N0($,0,0)||($[0]=a(M,{defaultMessage:"See detailed breakdown",id:"x/GsNfUEi/"}));return N1($,1,t,0)||($[2]=e("div",{className:"flex items-center justify-between gap-sm px-lg py-xs",children:s(a(b.Close,{render:a(_,{size:"xs",onClick:t,children:n})}),a(__claudexContextBalance,{}))}))}',
  },
  {
    file: "cbd002ec3-C8GUiIRT.js",
    name: "host-readonly-usage-pane",
    before:
      "function pa(){let $=J9(1);return N0($,0,0)||($[0]=c(jr,{Pace:fa.Component,Plan:da}))}",
    after:
      'function pa(){const {account,activeOrganization}=N();return __claudexHasUsage(account,activeOrganization)?c(__claudexUsagePanel,{account,organization:activeOrganization,view:"Usage"}):c(jr,{Pace:fa.Component,Plan:da})}',
  },
  {
    file: "c71860c77-k3wuUsJQ.js",
    name: "host-readonly-usage-modal-pane",
    before:
      "function ds(){let $=J9(1);return N0($,0,0)||($[0]=d(ns,{}))}",
    after:
      'function ds(){const {account,activeOrganization}=V();return __claudexHasUsage(account,activeOrganization)?d(__claudexUsagePanel,{account,organization:activeOrganization,view:"Usage"}):d(ns,{})}',
  },
  {
    file: "cbbbe68ed-BSLTlbTH.js",
    name: "host-readonly-billing-pane",
    before: "var Z_=e({BillingPaneClient:()=>nv}),",
    after:
      'function __claudexBillingPane(props){const {account,activeOrganization,refetch}=Ie();return __claudexHasUsage(account,activeOrganization)?f(__claudexBillingPanel,{account,organization:activeOrganization,BillingRow:Tt,refreshBootstrap:refetch},account.uuid):f(nv,props)}\nvar Z_=e({BillingPaneClient:()=>__claudexBillingPane}),',
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-readonly-billing-nav",
    before: "h=eZ(),g=jZ(),_=AZ(),v=lm(),y=vc(),",
    after:
      "h=eZ(),g=jZ(),_=AZ()||__claudexHasUsage(c,l),v=lm(),y=vc()||__claudexHasUsage(c,l),",
  },
];

const sha = (s) => createHash("sha256").update(s).digest("hex");

export function deriveOfficialUiHostUsageModule(name, source) {
  if (!Object.hasOwn(hostUsageOriginalHashes, name)) return source;
  let next = source;
  for (const rule of hostUsageRules.filter((r) => r.file === name)) {
    const at = next.indexOf(rule.before);
    if (at < 0 || next.indexOf(rule.before, at + rule.before.length) !== -1)
      throw Error("Pinned host usage anchor mismatch: " + rule.name);
    next = next.slice(0, at) + rule.after + next.slice(at + rule.before.length);
  }
  if (name === "c2d611398-4cDlLS42.js") {
    return (
      'import {ContextPopoverBalance as __claudexContextBalance} from "./claudex-host-usage.js";\n' +
      next
    );
  }
  if (name === "shared-35-pVyqMFDc.js") {
    return (
      '/* hasHostUsage from claudex-host-usage.js (inlined to keep shared-35 acyclic) */\n' +
      'function __claudexHasUsage(a,o){const t=a?.claudex_host_authentication,c=a?.claudex_usage_summary;return typeof a?.uuid==="string"&&a.uuid.length>0&&typeof o?.uuid==="string"&&o.uuid.length>0&&t?.version===1&&t.status==="authenticated"&&t.account_uuid===a.uuid&&c?.version===1&&c.read_only===true&&c.account_uuid===a.uuid&&c.organization_uuid===o.uuid;}\n' +
      next
    );
  }
  const billingImport =
    name === "cbbbe68ed-BSLTlbTH.js"
      ? 'import {HostBillingPanel as __claudexBillingPanel} from "./claudex-host-usage.js";\n'
      : "";
  return imported + billingImport + next;
}

export function applyOfficialUiHostUsage(directory) {
  directory = fs.realpathSync(directory);
  if (directory.split(path.sep).includes(".restore"))
    throw Error("Recovered sources are immutable");
  const rows = Object.keys(hostUsageOriginalHashes).map((file) => {
    const full = path.join(directory, file);
    if (fs.lstatSync(full).isSymbolicLink())
      throw Error("Symlink output rejected");
    const input = fs.readFileSync(full, "utf8");
    const output = deriveOfficialUiHostUsageModule(file, input);
    return { file, input, output };
  });
  for (const r of rows)
    fs.writeFileSync(path.join(directory, r.file), r.output);
  return {
    revision: hostUsageRevision,
    modules: rows.map((r) => ({
      file: r.file,
      originalSha256: hostUsageOriginalHashes[r.file],
      inputSha256: sha(r.input),
      outputSha256: sha(r.output),
      rules: hostUsageRules.filter((x) => x.file === r.file).map((x) => x.name),
    })),
  };
}

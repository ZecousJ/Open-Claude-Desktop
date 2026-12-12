/** Claudex has no vendor subscriptions. Presentation-only; never grants entitlements. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostSubscriptionRevision = "claudex-no-vendor-subscription-v4";
export const hostSubscriptionOriginalHashes = {
  "shared-35-pVyqMFDc.js":
    "8f62ad612694b0de2306f9b08f912bd858df4c9b045b58612ec0cd2bdbb90efe",
  "ca2ef848d-DB7vm2Fo.js":
    "d9efe8dd7baf3b40d41f04f59bc65dffeba82c7381d25ed9e050625b69f542fe",
  "shared-46-COUEDbjK.js":
    "527ab3ba957c03af4afe8395e49b094758100e046904ca9cac42173f15c81153",
  "index-D4cbgaZ8.js":
    "996b1dc867eaf4c0ee00c5dcf1dd26fdc727f95e36ddfd42949140e100484c21",
};
export const hostSubscriptionInputHashes = { ...hostSubscriptionOriginalHashes };

// Reuse the existing host product marker. This is not a capability or billing API gate.
export const noVendorSubscriptionSource = `function __claudexNoVendorSubscription(e) { return ${hostAuthenticatedExpression}; }\n`;

export const subscriptionRouteSource = `function __claudexSubscriptionRoute(original) {
  return function(props) {
    const {account} = vl();
    return __claudexNoVendorSubscription(account)
      ? N(Sp, {to: "/new", replace: true}) : N(original, props);
  };
}\n`;

// Resolve only catalog-listed, actually selectable models. Never changes a plan flag.
export const hostModelSubscriptionSource = `function __claudexHostModelIds(account, catalog, vendor) {
  if (!__claudexNoVendorSubscription(account)) return vendor;
  if (!catalog || !Array.isArray(catalog.models) || typeof catalog.isSelectable !== "function") return [];
  return catalog.models.filter(e => e && typeof e.id === "string" && !e.unsupported && !e.disabled && !e.disabled_reason && catalog.isSelectable(e.id) === true).map(e => e.id);
}
function mh(surface) {
  const vendor = __claudexVendorAvailableModels(), {account} = Rn(), catalog = Bp(surface);
  return __claudexHostModelIds(account, catalog, vendor);
}
function __claudexModelPresentation(account, entry, intl) {
  if (!__claudexNoVendorSubscription(account) || entry?.selection_notice?.cta?.intent !== "upgrade") return entry;
  const {cta, ...notice} = entry.selection_notice;
  return {...entry, selection_notice: {...notice, text: notice.text || entry.disabled_reason?.message || intl?.formatMessage({defaultMessage: "Unsupported model", id: "PCrwsn5Duz"})}};
}
`;

export const hostSubscriptionRules = [
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-model-catalog-not-vendor-free-tier",
    before: "zf as mh,",
    after: "zf as __claudexVendorAvailableModels,",
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-model-explicit-surface",
    before: "X=mh(),",
    after: "X=mh(e.catalogSurface),",
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-disabled-model-no-subscription-cta",
    before: "let B=te,V=!N&&(d||f||R||p),",
    after:
      'const __host=__claudexNoVendorSubscription(Rn().account),__hostSubscriptionBlocked=__host&&ee;if(__host&&ee){R=!0;ee=!1;te=void 0}else if(__host&&(te==="PRO"||te==="MAX"||te==="ULTRA"))te=void 0;let B=te,V=!N&&(d||f||R||p),',
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-disabled-model-no-upgrade-tooltip",
    before: "ie=R&&z?.message||s||I,",
    after:
      'ie=__hostSubscriptionBlocked?z?.message||I||T(pd,{defaultMessage:"Unsupported model",id:"PCrwsn5Duz"}):R&&z?.message||s||I,',
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-catalog-strip-vendor-action-only",
    before:
      'return r&&!a&&o.section==="main"&&l({section:"overflow"}),r&&a&&o.section!=="main"&&l({section:"main"}),{row:o,offer:c}})',
    after:
      'return r&&!a&&o.section==="main"&&l({section:"overflow"}),r&&a&&o.section!=="main"&&l({section:"main"}),{row:__claudexModelPresentation(je,o,t),offer:__claudexNoVendorSubscription(je)?void 0:c}})',
  },
  {
    file: "shared-35-pVyqMFDc.js",
    name: "host-billing-nav-never-upgrade-plan",
    before:
      "o=r!==void 0&&r;Zd();let s=sd(),{account:c,activeOrganization:l}=Rn(),",
    after:
      "o=r!==void 0&&r;Zd();let s=sd(),{account:c,activeOrganization:l}=Rn(),__claudexBillingNavGuard=(o=o&&!__claudexNoVendorSubscription(c)),",
  },
  {
    file: "ca2ef848d-DB7vm2Fo.js",
    name: "remove-vendor-upgrade-pill-account",
    before: "let r=n===void 0||n,{isLoading:i,activeOrganization:a}=It(),",
    after:
      "let r=n===void 0||n,{account:__hostAccount,isLoading:i,activeOrganization:a}=It(),",
  },
  {
    file: "ca2ef848d-DB7vm2Fo.js",
    name: "remove-vendor-upgrade-pill",
    before: 'return i||!l||!r||u||d||!m?"hide":',
    after:
      'return i||!l||!r||u||d||!m||__claudexNoVendorSubscription(__hostAccount)?"hide":',
  },
  {
    file: "shared-46-COUEDbjK.js",
    name: "remove-vendor-upgrade-menu",
    before:
      "upgradePlan:!1,installHub:y,guestPasses:o,memberInvite:N,joinTeam:P,gift:F,",
    after:
      "upgradePlan:!1,installHub:y,guestPasses:o&&!__claudexNoVendorSubscription(l),memberInvite:N,joinTeam:P,gift:F&&!__claudexNoVendorSubscription(l),",
  },
  {
    file: "shared-46-COUEDbjK.js",
    name: "hide-host-plan-in-account-trigger",
    before: "_=n?void 0:p,",
    after:
      '_=n||(a?.capabilities?.includes("raven")!==!0&&__claudexNoVendorSubscription(i))?void 0:p,',
  },
  {
    file: "index-D4cbgaZ8.js",
    name: "leave-vendor-upgrade-route",
    before: 'sGt=WC(H_t,"UpgradeLayoutRoute",void 0,s$),',
    after: 'sGt=__claudexSubscriptionRoute(WC(H_t,"UpgradeLayoutRoute",void 0,s$)),',
  },
  {
    file: "index-D4cbgaZ8.js",
    name: "leave-vendor-downgrade-route",
    before:
      'lGt=Z({getParentRoute:()=>u$,path:"/",component:fQ("DowngradeIndexRoute")}),uGt=Z({getParentRoute:()=>u$,path:"pro",component:fQ("DowngradeProRoute")}),dGt=Z({getParentRoute:()=>u$,path:"max",component:fQ("DowngradeMaxRoute")}),',
    after:
      'lGt=Z({getParentRoute:()=>u$,path:"/",component:__claudexSubscriptionRoute(fQ("DowngradeIndexRoute"))}),uGt=Z({getParentRoute:()=>u$,path:"pro",component:__claudexSubscriptionRoute(fQ("DowngradeProRoute"))}),dGt=Z({getParentRoute:()=>u$,path:"max",component:__claudexSubscriptionRoute(fQ("DowngradeMaxRoute"))}),',
  },
  {
    file: "index-D4cbgaZ8.js",
    name: "leave-vendor-pricing-route",
    before: 'path:"pricing",component:WC(IR,"PricingRoute")',
    after: 'path:"pricing",component:__claudexSubscriptionRoute(WC(IR,"PricingRoute"))',
  },
];

const sha = (value) => createHash("sha256").update(value).digest("hex");

export function deriveOfficialUiHostSubscriptionModule(file, source) {
  if (!Object.hasOwn(hostSubscriptionOriginalHashes, file)) return source;
  let result = source;
  for (const rule of hostSubscriptionRules.filter((r) => r.file === file)) {
    const at = result.indexOf(rule.before);
    if (at < 0 || result.indexOf(rule.before, at + rule.before.length) >= 0) {
      throw Error("Pinned host-subscription anchor mismatch: " + rule.name);
    }
    result =
      result.slice(0, at) + rule.after + result.slice(at + rule.before.length);
  }
  return (
    noVendorSubscriptionSource +
    (file === "index-D4cbgaZ8.js" ? subscriptionRouteSource : "") +
    (file === "shared-35-pVyqMFDc.js" ? hostModelSubscriptionSource : "") +
    result
  );
}

export function applyOfficialUiHostSubscription(directory) {
  directory = fs.realpathSync(directory);
  if (directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  const rows = Object.keys(hostSubscriptionOriginalHashes).map((file) => {
    const location = path.join(directory, file);
    if (fs.lstatSync(location).isSymbolicLink()) {
      throw Error("Subscription output symlink rejected");
    }
    const source = fs.readFileSync(location, "utf8");
    return {
      file,
      source,
      output: deriveOfficialUiHostSubscriptionModule(file, source),
    };
  });
  for (const row of rows) {
    fs.writeFileSync(path.join(directory, row.file), row.output);
  }
  return {
    revision: hostSubscriptionRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256: hostSubscriptionOriginalHashes[row.file],
      inputSha256: sha(row.source),
      outputSha256: sha(row.output),
      rules: hostSubscriptionRules
        .filter((rule) => rule.file === row.file)
        .map((rule) => rule.name),
    })),
  };
}

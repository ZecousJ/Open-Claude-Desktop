/** Narrow host-specific routing integration for 18.35363.2. Never changes vendor verification facts or backend authorization. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostAuthRevision = "claudex-host-auth-routing-v3";
export const hostAuthSourceHashes = {
  "shared-8-D3Hz4OMv.js":
    "66420d67eae39454e422d50ecde2e035803d85eec3b562654131ff1b00b894e1",
  "shared-47-C_RIhYCN.js":
    "ea50a0ada147497449cb663699aab62ed730c7a912a40baae0a47abf17635a57",
  "c3e61dd2f-DCMJHbIa.js":
    "bec65dac134c13383c47160b04c4643e3d2b5045cd4d5d694ca51c31f8def59a",
  "shared-0-Bs78JH-j.js":
    "9858ac2da69ee67d824f4f1afb41db3448dc14ffe49abf459c57e9c7ea616ea6",
  "shared-1-qLGsD3NA.js":
    "24562f939b77cf18424d69dd23d9707cb643eed0b0b320b907d4dbe63fa317bf",
  "shared-46-COUEDbjK.js":
    "527ab3ba957c03af4afe8395e49b094758100e046904ca9cac42173f15c81153",
  "cf6c0e3a1--IjtNvPl.js":
    "d3e1eb86bbe4f198fd85190407fb77642afa65f2e66c137123ee8b8d9eb44fe9",
};

// Marker describes an existing Claudex host session, NOT age/email/identity proof.
export const hostAuthenticatedExpression =
  '!!e && typeof e.uuid === "string" && e.uuid.length > 0 && e.claudex_host_authentication?.version === 1 && e.claudex_host_authentication?.status === "authenticated" && e.claudex_host_authentication?.account_uuid === e.uuid';

const boundHost = (account) =>
  hostAuthenticatedExpression.replace(/\be\b/g, account);

export const hostAuthRules = [
  {
    file: "shared-8-D3Hz4OMv.js",
    name: "host-authenticated-history-page-read",
    before: "v=m*1e3,y=!!d&&!!u?.is_verified&&l&&f.isAvailable,",
    after: `v=m*1e3,y=!!d&&(!!u?.is_verified||(${boundHost("u")}))&&l&&f.isAvailable,`,
  },
  {
    file: "shared-47-C_RIhYCN.js",
    name: "host-authenticated-recents-live-read",
    before: "m=t&&!!a&&!!i?.is_verified&&o.isAvailable,",
    after: `m=t&&!!a&&(!!i?.is_verified||(${boundHost("i")}))&&o.isAvailable,`,
  },
  {
    file: "c3e61dd2f-DCMJHbIa.js",
    name: "host-authenticated-transcript-freshness-read",
    before: "D=x.enabled&&r&&n!==void 0&&E!==void 0&&w?.is_verified===!0,",
    after: `D=x.enabled&&r&&n!==void 0&&E!==void 0&&(w?.is_verified===!0||(${boundHost("w")})),`,
  },
  {
    file: "shared-0-Bs78JH-j.js",
    name: "carry-independent-host-auth-routing-state",
    before: "function Su(e){return{get is_verified(){",
    after: `function Su(e){return{get hostAuthenticated(){return ${hostAuthenticatedExpression}},get is_verified(){`,
  },
  {
    file: "shared-0-Bs78JH-j.js",
    name: "route-host-session-without-claiming-vendor-verification",
    before:
      'function wu(e){if(!e.is_verified)return"identity_verification";if(!e.has_membership)return"organization_membership";if(!e.onboarding_complete)return"onboarding";if(!e.age_verified)return"age_verification";if(e.pending_invite)return"pending_invites"}',
    after:
      'function wu(e){if(!e.hostAuthenticated&&!e.is_verified)return"identity_verification";if(!e.has_membership)return"organization_membership";if(!e.onboarding_complete)return"onboarding";if(!e.hostAuthenticated&&!e.age_verified)return"age_verification";if(e.pending_invite)return"pending_invites"}',
  },
  {
    file: "shared-1-qLGsD3NA.js",
    name: "scope-identity-route-to-vendor-host",
    before: "function MZ(e,t){return t&&na(e)}",
    after: `function MZ(e,t){return t&&!(${hostAuthenticatedExpression})&&na(e)}`,
  },
  {
    file: "shared-1-qLGsD3NA.js",
    name: "scope-age-route-to-vendor-host",
    before: "function LZ(e,t,n=!1){return n&&t&&Ui(e)}",
    after: `function LZ(e,t,n=!1){return n&&t&&!(${hostAuthenticatedExpression})&&Ui(e)}`,
  },
  {
    file: "shared-46-COUEDbjK.js",
    name: "preserve-host-auth-in-direct-post-login-route",
    before: 'return n&&!n.is_verified?hi.identity_verification:"/new"',
    after: 'return n&&!n.hostAuthenticated&&!n.is_verified?hi.identity_verification:"/new"',
  },
  {
    file: "cf6c0e3a1--IjtNvPl.js",
    name: "import-account-for-comparison",
    before: 'import{Ag as i}from"./shared-0-Bs78JH-j.js";',
    after: 'import{Ag as i,Eh as __claudexCompareAccount}from"./shared-0-Bs78JH-j.js";',
  },
  {
    file: "cf6c0e3a1--IjtNvPl.js",
    name: "open-comparison-for-supported-host",
    before: 'function v(){let $=J9(7),l=i("__gb__2366236732"),',
    after: `function v(){let $=J9(7),__vendorCompare=i("__gb__2366236732"),{account:__compareAcc}=__claudexCompareAccount(),l=__vendorCompare||(__compareAcc?.claudex_comparison_supported===!0&&(${boundHost("__compareAcc")})),`,
  },
];

const hash = (source) => createHash("sha256").update(source).digest("hex");

export function deriveOfficialUiHostAuthModule(name, source) {
  if (!Object.hasOwn(hostAuthSourceHashes, name)) return source;
  let output = source;
  for (const rule of hostAuthRules.filter((rule) => rule.file === name)) {
    const at = output.indexOf(rule.before);
    if (at < 0 || output.indexOf(rule.before, at + 1) !== -1) {
      throw Error(`Pinned host-auth anchor mismatch: ${name}/${rule.name}`);
    }
    output =
      output.slice(0, at) + rule.after + output.slice(at + rule.before.length);
  }
  return output;
}

export function applyOfficialUiHostAuth(assetsDir) {
  const directory = fs.realpathSync(assetsDir);
  if (directory.split(path.sep).includes(".restore")) {
    throw Error("Recovered official sources are immutable.");
  }
  const prepared = Object.keys(hostAuthSourceHashes).map((file) => {
    const location = path.join(directory, file);
    if (fs.lstatSync(location).isSymbolicLink()) {
      throw Error("Host-auth derived output cannot be a symlink.");
    }
    const source = fs.readFileSync(location, "utf8");
    return {
      file,
      source,
      output: deriveOfficialUiHostAuthModule(file, source),
    };
  });
  for (const item of prepared) {
    fs.writeFileSync(path.join(directory, item.file), item.output);
  }
  return {
    revision: hostAuthRevision,
    modules: prepared.map((item) => ({
      file: item.file,
      originalSha256: hash(item.source),
      outputSha256: hash(item.output),
      rules: hostAuthRules
        .filter((rule) => rule.file === item.file)
        .map((rule) => rule.name),
    })),
  };
}

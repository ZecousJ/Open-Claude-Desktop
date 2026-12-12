/**
 * Account security presentation for 18.35363.2.
 * In 18.35363.2/ion-dist (custom-3p desktop build), the account settings chunk
 * (`c71860c77-C5Pe98U3.js`) omits upstream MFA setup and account-deletion panels
 * and redirects `/settings/account` directly to `/settings/general`.
 * Keep exports and fail-closed verification intact so callers & tests stay compatible.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostSecurityRevision = "claudex-security-unavailable-v3-18";
export const hostSecurityTarget = "c71860c77-C5Pe98U3.js";
export const hostSecurityInputHashes = {};
export const hostSecurityOriginalHashes = {
  "c71860c77-C5Pe98U3.js": "4992bba00766785807160c2527aadff5bfafa122205d7327e1bb80708f769f86",
};
export const securityEligibilityExplanation =
  "Claudex cannot verify account deletion eligibility in this interface. No account has been deleted. Return to Settings and retry, or close this page.";
export const mfaUnavailableBefore = "  if (!r && !he(a)) return null;";
export const mfaUnavailableAfter = `  if (!r && he(a)) {
    const zh = String(t.locale).toLowerCase().startsWith("zh");
    return u(G, {
      id: "two-factor-authentication",
      title: zh ? "多因素认证" : "Multi-factor authentication",
      description: zh ? "此界面无法读取 Claudex 的多因素认证设置，不代表你的账号未启用认证。现有安全设置未改变。请返回设置后重试，或关闭此页面。" : "Claudex multi-factor authentication settings cannot be read in this interface. This does not mean authentication is disabled. Existing security settings are unchanged. Return to Settings and retry, or close this page.",
      children: null,
    });
  }
  if (!r && !he(a)) return null;`;

export const hostSecurityRules = [];

const sha = (value) => createHash("sha256").update(value).digest("hex");

export function isHostSecurityChunk(source) {
  return (
    typeof source === "string" &&
    source.includes('"/api/account/deletion-allowed"') &&
    source.includes('"/logout/all-sessions"')
  );
}

export function deriveOfficialUiHostSecurityModule(name, source) {
  if (!isHostSecurityChunk(source)) return source;
  // In 18.35363.2/ion-dist, account settings redirects directly to /settings/general;
  // assert that MFA setup and account-deletion UI remain absent so no silent regression occurs.
  if (source.includes('id:"two-factor-authentication"') || source.includes("display_message")) {
    throw Error(`Unexpected upstream MFA/deletion UI resurfaced in ${name}`);
  }
  return source;
}

export function applyOfficialUiHostSecurity(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const directory = fs.realpathSync(dirOrIndex);
    if (directory.split(path.sep).includes(".restore")) {
      throw Error("Recovered sources are immutable");
    }
    const files = fs.readdirSync(directory).filter((name) => name.endsWith(".js"));
    const matched = files.filter((name) =>
      isHostSecurityChunk(fs.readFileSync(path.join(directory, name), "utf8")),
    );
    if (matched.length !== 1) {
      throw Error(`Expected unique host security chunk, found ${matched.length}`);
    }
    const target = path.join(directory, matched[0]);
    if (fs.lstatSync(target).isSymbolicLink()) {
      throw Error("Symlink output rejected");
    }
    const input = fs.readFileSync(target, "utf8");
    const output = deriveOfficialUiHostSecurityModule(matched[0], input);
    if (output !== input) fs.writeFileSync(target, output);
    return {
      revision: hostSecurityRevision,
      nativeIn18: true,
      modules: [
        {
          file: matched[0],
          originalSha256: hostSecurityOriginalHashes[matched[0]] ?? sha(input),
          inputSha256: sha(input),
          outputSha256: sha(output),
          rules: [],
        },
      ],
    };
  }
  const matched = [];
  for (const [name, source] of dirOrIndex.entries()) {
    if (isHostSecurityChunk(source)) matched.push(name);
  }
  if (matched.length !== 1) {
    throw Error(`Expected unique host security chunk, found ${matched.length}`);
  }
  const input = dirOrIndex.get(matched[0]);
  const output = deriveOfficialUiHostSecurityModule(matched[0], input);
  if (output !== input) dirOrIndex.set(matched[0], output);
  return {
    revision: hostSecurityRevision,
    nativeIn18: true,
    modules: [
      {
        file: matched[0],
        originalSha256: hostSecurityOriginalHashes[matched[0]] ?? sha(input),
        inputSha256: sha(input),
        outputSha256: sha(output),
        rules: [],
      },
    ],
  };
}

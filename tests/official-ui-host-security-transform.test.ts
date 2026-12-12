import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {
  applyOfficialUiHostSecurity,
  deriveOfficialUiHostSecurityModule,
  hostSecurityOriginalHashes,
  hostSecurityTarget,
  mfaUnavailableAfter,
  mfaUnavailableBefore,
  securityEligibilityExplanation,
  // @ts-expect-error Build-time pinned JavaScript helper has no declaration file.
} from "../scripts/official-ui-host-security.mjs";

const official18Root =
  process.env.CLAUDEX_OFFICIAL_18_ROOT ??
  "work/official-18.35363.2";
const targetPath = path.join(official18Root, "ion-dist/assets/v1", hostSecurityTarget);

test("18.35363.2 account settings chunk omits upstream MFA setup and deletion UI and passes fail-closed check", () => {
  const source = fs.readFileSync(targetPath, "utf8");
  assert.match(hostSecurityOriginalHashes[hostSecurityTarget], /^[a-f0-9]{64}$/);
  assert.equal(deriveOfficialUiHostSecurityModule(hostSecurityTarget, source), source);
  assert.equal(deriveOfficialUiHostSecurityModule("unrelated.js", "untouched"), "untouched");
  assert.throws(
    () =>
      deriveOfficialUiHostSecurityModule(
        hostSecurityTarget,
        source + '\n/* id:"two-factor-authentication" */',
      ),
    /Unexpected upstream MFA\/deletion UI/,
  );
  assert.throws(
    () => applyOfficialUiHostSecurity(path.join(os.tmpdir(), ".restore")),
    /immutable|ENOENT/,
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "security-transform-18-"));
  try {
    fs.writeFileSync(path.join(root, hostSecurityTarget), source);
    const result = applyOfficialUiHostSecurity(root);
    assert.equal(result.nativeIn18, true);
    assert.equal(result.modules[0].file, hostSecurityTarget);
    fs.unlinkSync(path.join(root, hostSecurityTarget));
    fs.symlinkSync(path.resolve(targetPath), path.join(root, hostSecurityTarget));
    assert.throws(() => applyOfficialUiHostSecurity(root), /Symlink/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("exported MFA unavailable explanation remains safe and localized", () => {
  assert.ok(securityEligibilityExplanation.includes("Claudex"));
  for (const locale of ["en-US", "zh-CN"]) {
    const check = (r: unknown, a: unknown) =>
      vm.runInNewContext(
        `(() => { ${mfaUnavailableAfter} return { normal: true }; })()`,
        {
          r,
          a,
          t: { locale },
          he: (value: any) => value?.errorCode === "mfa_unavailable",
          u: (tag: any, props: any) => ({ tag, props }),
          G: "section",
        },
        { timeout: 1000 },
      );
    const unavailable = check(undefined, { errorCode: "mfa_unavailable" });
    assert.equal(unavailable.tag, "section");
    assert.equal(unavailable.props.id, "two-factor-authentication");
    assert.equal(unavailable.props.children, null);
    assert.match(
      unavailable.props.description,
      locale === "zh-CN" ? /不代表.*未启用/ : /does not mean authentication is disabled/,
    );
    assert.equal(check(undefined, undefined), null);
    assert.equal(check({ methods: [] }, undefined).normal, true);
  }
  assert.ok(mfaUnavailableBefore.includes("he(a)"));
});

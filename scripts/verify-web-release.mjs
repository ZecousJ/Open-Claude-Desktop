/**
 * Permanent 3-Tier Pre-Deploy Web Release Gate (<90s target)
 *
 * Runs all 3 isolated read-only verification tiers concurrently for <90s wall time:
 *   - Tier 1.1: Membership guard tests (`npm run test:membership`)
 *   - Tier 1.2: TypeScript typecheck (`npx tsc --noEmit`)
 *   - Tier 1.3: Official UI package & asset verification (`verify-official-ui-package.mjs`)
 *   - Tier 1.4: Active 18.35363.2 `.test.mjs` official patch suites (`npm run test:official-patches`)
 *   - Tier 2:   Curated core Chat, Streaming, History, Boot, Connectors & Runner
 *               resilience unit/integration tests
 *   - Tier 3:   Isolated Headless Chrome Official Web E2E smoke against built
 *               `dist-official-web/` and live `runner/src/official-ui-read.ts`
 *               (Desktop 1280x800 expanded & collapsed + Mobile 393x851)
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const nodeCmd = process.execPath;

const tier2Tests = [
  "tests/official-ui-artifacts-read.test.ts",
  "tests/official-ui-project-capacity.test.ts",
  "tests/official-ui-project-knowledge-error.test.ts",
  "tests/official-ui-project-knowledge-query-lifecycle.test.ts",
  "tests/official-ui-project-selector-search.test.ts",
  "tests/official-ui-project-move.test.ts",
  "tests/official-ui-project-doc-identity.test.ts",
  "tests/runner/official-memory-usage.test.ts",
  "tests/runner/f005-rest-feedback.test.ts",
  "tests/app/official-web-frame-organization.test.ts",
  "tests/official-ui-streaming-citations.test.ts",
  "tests/official-ui-connectors-integrity.test.ts",
  "tests/official-ui-18-compat.test.ts",
  "tests/official-ui-settings-and-branding.test.ts",
  "tests/app/official-startup-paint.test.ts",
  "tests/app/web-official-event-source.test.ts",
  "tests/runner/official-rest-completion-integration.test.ts",
  "tests/runner/official-code-settings.test.ts",
  "tests/official-ui-web-side-question.test.ts",
  "tests/official-ui-side-question-context.test.ts",
  "tests/runner/official-ui-rest-history.test.ts",
  "tests/runner/official-ui-conversation-mutation.test.ts",
  "tests/f046-web-connector-preferences.test.ts",
  "tests/runner/official-cowork-runtime-resilience.test.ts",
  "tests/runner/official-cowork-followup.test.ts",
  "tests/runner/official-strict-text-negotiation.test.ts",
];

const steps = [
  {
    tier: "Tier 1.1",
    name: "Membership guard tests",
    cmd: npmCmd,
    args: ["run", "test:membership"],
  },
  {
    tier: "Tier 1.2",
    name: "TypeScript typecheck (tsc --noEmit)",
    cmd: npxCmd,
    args: ["tsc", "--noEmit"],
  },
  {
    tier: "Tier 1.3",
    name: "Official UI package & asset verification",
    cmd: nodeCmd,
    args: ["scripts/verify-official-ui-package.mjs"],
  },
  {
    tier: "Tier 1.4",
    name: "Active 18.35363.2 official patch suites (.test.mjs)",
    cmd: npmCmd,
    args: ["run", "test:official-patches"],
  },
  {
    tier: "Tier 2",
    name: `Core Chat / Streaming / History / Runner unit gate (${tier2Tests.length} suites)`,
    cmd: npxCmd,
    args: [
      "tsx",
      "--import",
      "./tests/support/css-stub.mjs",
      "--test-timeout=60000",
      "--test",
      ...tier2Tests,
    ],
  },
  {
    tier: "Tier 3",
    name: "Isolated Headless Chrome Official Web E2E smoke",
    cmd: npxCmd,
    args: ["tsx", "scripts/verify-official-web-e2e.mts"],
  },
];

function runStep(step) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(step.cmd, step.args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    let output = "";
    child.stdout?.on("data", (d) => { output += d.toString("utf8"); });
    child.stderr?.on("data", (d) => { output += d.toString("utf8"); });
    child.on("close", (code, signal) => {
      resolve({
        ...step,
        ms: Date.now() - start,
        code: code ?? (signal ? 1 : 0),
        output,
      });
    });
  });
}

const totalStart = Date.now();
console.log("========== Running 3-Tier Web Release Gate (Tier 1 + Tier 2 + Tier 3) ==========");
const results = await Promise.all(steps.map((step) => runStep(step)));

let failed = false;
console.log("\n========== WEB RELEASE GATE SUMMARY ==========");
for (const res of results) {
  const status = res.code === 0 ? "PASS" : "FAIL";
  const summaryLines = res.output
    .split("\n")
    .filter((l) => /^ℹ (tests|pass|fail|skipped)/.test(l) || /verified\.$/.test(l) || /ALL TIER 3/.test(l))
    .slice(-4);
  console.log(
    `  ${status}  ${res.tier.padEnd(9)} ${(res.ms / 1000).toFixed(1).padStart(5)}s  ${res.name}` +
      (summaryLines.length ? `  (${summaryLines.join(", ").replace(/ℹ /g, "")})` : ""),
  );
  if (res.code !== 0) {
    failed = true;
  }
}

const totalMs = Date.now() - totalStart;
console.log(`  WALL            ${(totalMs / 1000).toFixed(1).padStart(5)}s`);

if (failed) {
  for (const res of results) {
    if (res.code !== 0) {
      console.error(`\n--- ${res.tier} (${res.name}) FAILED OUTPUT ---\n${res.output.slice(-4000)}\n`);
    }
  }
  process.exit(1);
}

const tier3 = results.find((r) => r.tier === "Tier 3");
if (tier3) {
  console.log("\n--- Tier 3 Headless Chrome E2E Details ---");
  console.log(tier3.output.trim());
}

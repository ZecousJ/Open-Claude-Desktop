/**
 * Desktop release gate. Every step must pass before a build may be published.
 * On success it writes .runtime/release-gate.json naming the exact commit, tree
 * and version it checked; scripts/release/publish.ts refuses --upload without it.
 *
 *   node scripts/verify-release.mjs [--skip-e2e]
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const npm = win ? "npm.cmd" : "npm";
const npx = win ? "npx.cmd" : "npx";
const node = process.execPath;
const skipE2e = process.argv.includes("--skip-e2e");

const gateSuites = [
  "tests/official-ui-ipc-contract.test.ts",
  "tests/official-ui-settings-and-branding.test.ts",
  "tests/official-ui-artifacts-read.test.ts",
  "tests/official-ui-project-capacity.test.ts",
  "tests/official-ui-project-knowledge-error.test.ts",
  "tests/official-ui-project-knowledge-query-lifecycle.test.ts",
  "tests/official-ui-project-selector-search.test.ts",
  "tests/official-ui-project-move.test.ts",
  "tests/official-ui-project-doc-identity.test.ts",
  "tests/runner/official-memory-usage.test.ts",
  "tests/runner/f005-rest-feedback.test.ts",
  "tests/official-ui-server.test.ts",
  "tests/engine/code-limit-auto-resume.test.ts",
  "tests/official-ui-extension-reads.test.ts",
  "tests/settings/settings-extension-lifecycle.test.ts",
  "tests/official-ui-code-management.test.ts",
  "tests/official-ui-code-slash-original.test.ts",
  "tests/official-ui-state-pending.test.ts",
  "tests/f008-edit-acceptance.test.ts",
  "tests/official-ui-cowork-elicitation.test.ts",
  "tests/official-ui-streaming-citations.test.ts",
  "tests/official-ui-native-rest-completion.test.ts",
  "tests/official-ui-side-question-context.test.ts",
  "tests/official-ui-native-side-question.test.ts",
  "tests/official-ui-connectors-integrity.test.ts",
  "tests/official-ui-18-compat.test.ts",
  "tests/official-ui-cowork-start-stop.test.ts",
  "tests/official-ui-cowork-stream.test.ts",
  "tests/official-ui-native-file-downloads.test.ts",
  "tests/official-ui-static-preview-wiring.test.ts",
  "tests/official-native-theme-transport.test.ts",
  "tests/mcp-transcript-events.test.ts",
  "tests/artifacts/frame-0299-whiteboard.test.ts",
  "tests/engine/published-model-effort-wire.test.ts",
  "tests/engine/claudex-devices.test.ts",
  "tests/app/app-update.test.ts",
  "tests/app/shell-window-chrome.test.ts",
  "tests/app/official-startup-paint.test.ts",
  "tests/chat/activity.test.ts",
  "tests/chat/computer-use-cua-driver.test.ts",
  "tests/windows/win32-hardening.test.ts",
  "tests/runner/official-ui-artifacts-read.test.ts",
  "tests/runner/official-ui-design-artifacts.test.ts",
  "tests/runner/official-code-compaction.test.ts",
  "tests/runner/official-code-settings.test.ts",
  "tests/runner/official-rest-completion-integration.test.ts",
  "tests/runner/official-ui-rest-history.test.ts",
  "tests/runner/official-cowork-runtime-resilience.test.ts",
];

const steps = [
  { name: "Official UI package", cmd: node, args: ["scripts/verify-official-ui-package.mjs"] },
  { name: "TypeScript (desktop)", cmd: npx, args: ["tsc", "--noEmit"] },
  { name: "TypeScript (web)", cmd: npx, args: ["tsc", "--noEmit", "-p", "tsconfig.web.json"] },
  { name: "Membership guards", cmd: npm, args: ["run", "-s", "test:membership"] },
  { name: "Official UI patch suites", cmd: npm, args: ["run", "-s", "test:official-patches"] },
  {
    name: `Behavioural gate (${gateSuites.length} suites)`,
    cmd: npx,
    args: ["tsx", "--import", "./tests/support/css-stub.mjs", "--test-timeout=120000", "--test", ...gateSuites],
  },
  { name: "Engine and session regressions", cmd: npx, args: ["tsx", "tests/regression/engine-sessions.regression.mts"] },
  { name: "Official UI surface regressions", cmd: npx, args: ["tsx", "tests/regression/official-ui-surfaces.regression.mts"] },
  ...(skipE2e ? [] : [{ name: "Desktop Electron E2E", cmd: node, args: ["scripts/verify-desktop-e2e.mjs"] }]),
];

function run(step) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(step.cmd, step.args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code, signal) => resolve({ ...step, code: code ?? (signal ? 1 : 0), output, ms: Date.now() - started }));
  });
}

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
const head = git("rev-parse", "HEAD");
const dirty = git("status", "--porcelain");
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;

console.log(`Release gate for ${version} at ${head.slice(0, 9)}${dirty ? " (uncommitted changes)" : ""}`);
let failed = false;
for (const step of steps) {
  const result = await run(step);
  const summary = result.output.split("\n").filter((l) => /^ℹ (pass|fail) /.test(l)).join(", ").replace(/ℹ /g, "");
  console.log(`  ${result.code === 0 ? "PASS" : "FAIL"}  ${(result.ms / 1000).toFixed(1).padStart(6)}s  ${step.name}${summary ? `  (${summary})` : ""}`);
  if (result.code !== 0) {
    failed = true;
    console.error(result.output.slice(-6000));
    break;
  }
}

const stamp = path.join(ROOT, ".runtime", "release-gate.json");
fs.rmSync(stamp, { force: true });
if (failed) process.exit(1);
fs.mkdirSync(path.dirname(stamp), { recursive: true });
fs.writeFileSync(stamp, JSON.stringify({ head, version, clean: !dirty, e2e: !skipE2e, at: new Date().toISOString() }, null, 2));
console.log(dirty ? "Gate passed, but the tree is dirty: commit before publishing." : "Gate passed.");

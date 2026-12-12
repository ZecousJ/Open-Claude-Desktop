/**
 * Refuses to publish anything the release gate did not check: the gate stamp must
 * name the current commit and version, and the tree must be clean.
 *
 *   node scripts/release/assert-release-gate.mjs   (exit 1 with the reason)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function releaseGateRefusal(root, artifactVersion) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
  if (artifactVersion !== undefined && artifactVersion !== version)
    return `The artifact version ${artifactVersion} differs from package.json ${version}.`;
  if (git("status", "--porcelain")) return "The working tree has uncommitted changes. Commit them and rerun the release gate.";
  let stamp;
  try {
    stamp = JSON.parse(fs.readFileSync(path.join(root, ".runtime", "release-gate.json"), "utf8"));
  } catch {
    return "No release gate result. Run `node scripts/verify-release.mjs` first.";
  }
  if (stamp.head !== git("rev-parse", "HEAD")) return `The release gate checked ${String(stamp.head).slice(0, 9)}, not the current commit.`;
  if (stamp.version !== version) return `The release gate checked ${stamp.version}, not ${version}.`;
  if (!stamp.clean) return "The release gate ran on a dirty tree. Commit and rerun it.";
  if (!stamp.e2e) return "The release gate skipped the desktop E2E run.";
  return undefined;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const refusal = releaseGateRefusal(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
  if (refusal) {
    console.error(refusal);
    process.exit(1);
  }
  console.log("Release gate verified for this commit.");
}

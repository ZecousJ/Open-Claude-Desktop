import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const archiveSha256 = "1908f011fab0000852b4504f8ce3e98e3a7575097459a15f923023fa237d8099";
const sourceSha256 = "5de22ca9eafbd3ad50265e0f30d6964ac5cde111215749bf5cc389839963b8d0";
export const bootstrapOutputSha256 =
  "e75a70118f968641ce61094d4be6763bf4ff58de55bbddb9476b38704cc4ba61";
const sourceEntry = "claude-frontend-4.4212.0/recovery/claudex-bootstrap-defaults.json";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function ordinaryFile(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw Error("Bootstrap source must be a regular file.");
  }
}

function resolveSharedRepoRoot(projectRoot) {
  try {
    const commonDir = execFileSync("git", ["rev-parse", "--git-common-dir"], {
      cwd: projectRoot,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf8")
      .trim();
    const resolved = path.resolve(projectRoot, commonDir);
    if (path.basename(resolved) === ".git") return path.dirname(resolved);
  } catch {
    // Not a git worktree; fall back to projectRoot only.
  }
  return projectRoot;
}

/**
 * Load the pinned sanitized bootstrap defaults, verifying exact SHA-256.
 * Accepts either the existing verified output file (in project or main worktree)
 * or the legacy pinned archive/source pair.
 */
export function verifiedBootstrapDefaults(source, archive, projectRoot = process.cwd()) {
  const sharedRoot = resolveSharedRepoRoot(projectRoot);
  const candidates = [
    process.env.CLAUDEX_OFFICIAL_BOOTSTRAP_DEFAULTS?.trim() || null,
    path.join(projectRoot, "build/official-ui/data/bootstrap-defaults.json"),
    path.join(sharedRoot, "build/official-ui/data/bootstrap-defaults.json"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    ordinaryFile(candidate);
    const bytes = fs.readFileSync(candidate);
    if (sha(bytes) === bootstrapOutputSha256) return bytes;
  }

  if (archive && fs.existsSync(archive)) {
    ordinaryFile(archive);
    if (sha(fs.readFileSync(archive)) !== archiveSha256) {
      throw Error("Pinned official source archive checksum mismatch.");
    }
    const rows = JSON.parse(
      execFileSync("tar", ["-xOf", archive, "./source-files.json"], {
        maxBuffer: 8 * 1024 * 1024,
      }).toString("utf8"),
    );
    const matching = rows.filter((row) => row.path === sourceEntry);
    if (
      matching.length !== 1 ||
      matching[0].sha256 !== sourceSha256 ||
      matching[0].bytes !== 1639477
    ) {
      throw Error("Pinned bootstrap manifest mismatch.");
    }
    const raw = execFileSync("tar", ["-xOf", archive, "./" + sourceEntry], {
      maxBuffer: 8 * 1024 * 1024,
    });
    if (raw.length !== matching[0].bytes || sha(raw) !== sourceSha256) {
      throw Error("Pinned bootstrap source checksum mismatch.");
    }
    const output = Buffer.from(JSON.stringify(JSON.parse(raw.toString("utf8"))) + "\n");
    if (sha(output) !== bootstrapOutputSha256) {
      throw Error("Pinned bootstrap output checksum mismatch.");
    }
    return output;
  }

  throw Error(
    "Pinned bootstrap-defaults.json could not be located with expected SHA-256 " +
      bootstrapOutputSha256,
  );
}

export function verifyPackagedBootstrap(root) {
  const directory = path.join(root, "data");
  const rootStat = fs.lstatSync(root);
  const dataStat = fs.lstatSync(directory);
  if (
    !rootStat.isDirectory() ||
    rootStat.isSymbolicLink() ||
    !dataStat.isDirectory() ||
    dataStat.isSymbolicLink()
  ) {
    throw Error("Packaged bootstrap directory must not be a symlink.");
  }
  const file = path.join(directory, "bootstrap-defaults.json");
  ordinaryFile(file);
  if (sha(fs.readFileSync(file)) !== bootstrapOutputSha256) {
    throw Error("Packaged bootstrap checksum mismatch.");
  }
}

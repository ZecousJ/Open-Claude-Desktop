/** Pinned official LibreOffice build; installed privately inside Claudex resources. */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import {
  LIBREOFFICE_PRUNE_VERSION,
  pruneLibreOfficeMac,
} from "./release/prune-libreoffice.mjs";

const exec = promisify(execFile);
const version = "26.2.4.2";
const sha256 =
  "64e0ad05564554eeee639d49b08b20908a38d4722ec95f1620d05c99bcbe9fb1";
const url =
  "https://downloadarchive.documentfoundation.org/libreoffice/old/" +
  version +
  "/mac/aarch64/LibreOffice_" +
  version +
  "_MacOS_aarch64.dmg";
if (process.platform !== "darwin" || process.arch !== "arm64")
  throw Error(
    "Document conversion runtime is currently packaged for macOS arm64; other targets remain unverified.",
  );
const root = path.resolve("build/document-runtime");
const appPath = path.join(root, "LibreOffice.app");
const manifestPath = path.join(root, "manifest.json");
const info = await fs
  .readFile(manifestPath, "utf8")
  .then(JSON.parse)
  .catch(() => null);
const hasSoffice = Boolean(
  await fs
    .stat(path.join(appPath, "Contents/MacOS/soffice"))
    .catch(() => null),
);

async function writeManifest(pruneStats) {
  await fs.writeFile(
    manifestPath,
    JSON.stringify(
      {
        version,
        url,
        sha256,
        license: "MPL-2.0 / LGPL-3.0+; bundled notices inside LibreOffice.app",
        preparedAt: new Date().toISOString(),
        pruned: true,
        pruneVersion: LIBREOFFICE_PRUNE_VERSION,
        prunedAt: new Date().toISOString(),
        pruneStats: {
          beforeBytes: pruneStats.beforeBytes,
          afterBytes: pruneStats.afterBytes,
          savedBytes: pruneStats.savedBytes,
          beforeFiles: pruneStats.beforeFiles,
          afterFiles: pruneStats.afterFiles,
          removedFiles: pruneStats.removedFiles,
        },
      },
      null,
      2,
    ) + "\n",
  );
}

if (
  info?.sha256 === sha256 &&
  info?.pruned === true &&
  info?.pruneVersion === LIBREOFFICE_PRUNE_VERSION &&
  hasSoffice
) {
  process.exit(0);
}

// Fast upgrade path: if an unpruned copy of the exact pinned DMG already exists
// on disk, prune it in place instead of re-downloading the 300 MB DMG.
if (info?.sha256 === sha256 && !info?.pruned && hasSoffice) {
  const pruneStats = await pruneLibreOfficeMac(appPath);
  await writeManifest(pruneStats);
  console.log(
    "Pruned cached private document runtime",
    version,
    `saved ${(pruneStats.savedBytes / 1048576).toFixed(2)} MiB (${pruneStats.removedFiles} files)`,
  );
  process.exit(0);
}

const temporary = await fs.mkdtemp(
  path.join(os.tmpdir(), "claudex-document-runtime-"),
);
const mount = path.join(temporary, "mount");
const dmg =
  process.env.CLAUDEX_DOCUMENT_RUNTIME_DMG ||
  path.join(temporary, "runtime.dmg");
let mounted = false;
try {
  if (!process.env.CLAUDEX_DOCUMENT_RUNTIME_DMG)
    await exec(
      "curl",
      ["--fail", "--location", "--retry", "2", url, "-o", dmg],
      { timeout: 600000 },
    );
  if (
    createHash("sha256")
      .update(await fs.readFile(dmg))
      .digest("hex") !== sha256
  )
    throw Error("Document runtime checksum mismatch");
  await fs.mkdir(mount);
  await exec("hdiutil", [
    "attach",
    "-readonly",
    "-nobrowse",
    "-mountpoint",
    mount,
    dmg,
  ]);
  mounted = true;
  await fs.mkdir(root, { recursive: true });
  await fs.rm(appPath, { recursive: true, force: true });
  await exec("ditto", [
    "--norsrc",
    "--noextattr",
    path.join(mount, "LibreOffice.app"),
    appPath,
  ]);
  const pruneStats = await pruneLibreOfficeMac(appPath);
  await writeManifest(pruneStats);
  console.log(
    "Prepared pruned private document runtime",
    version,
    sha256,
    `saved ${(pruneStats.savedBytes / 1048576).toFixed(2)} MiB (${pruneStats.removedFiles} files)`,
  );
} finally {
  if (mounted) await exec("hdiutil", ["detach", mount]);
  await fs.rm(temporary, { recursive: true, force: true });
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractFile, uncache } from "@electron/asar";
import { verifyPackagedBootstrap } from "./official-ui-bootstrap-defaults.mjs";
import { verifyPackagedHostWindowManager } from "./official-ui-host-window-manager.mjs";

export function readAsarManifest(asarPath) {
  try {
    uncache(asarPath);
    return extractFile(asarPath, "manifest.json").toString("utf8");
  } catch {
    return null;
  } finally {
    try {
      uncache(asarPath);
    } catch {}
  }
}

export function assertFreshOfficialAsars(root = process.cwd()) {
  for (const name of ["official-ui", "official-usercontent"]) {
    const dirManifestPath = path.join(root, "build", name, "manifest.json");
    const asarPath = path.join(root, "build", `${name}.asar`);
    if (fs.existsSync(asarPath) && fs.existsSync(dirManifestPath)) {
      const expected = fs.readFileSync(dirManifestPath, "utf8");
      const actual = readAsarManifest(asarPath);
      if (actual !== expected) {
        throw new Error(
          `Stale build/${name}.asar does not match build/${name}/manifest.json. Rebuild with \`node scripts/build-official-ui.mjs --pack-asar\` or remove the stale .asar archive.`,
        );
      }
    }
  }
}

export function verifyOfficialUiPackage(root = process.cwd()) {
  const officialUi = path.join(root, "build", "official-ui");
  if (!fs.existsSync(officialUi)) return false;
  if (
    !fs.existsSync(path.join(officialUi, "ui", "index.html")) ||
    !fs.existsSync(path.join(officialUi, "manifest.json"))
  ) {
    throw new Error("Official UI assembly is incomplete.");
  }
  assertFreshOfficialAsars(root);
  verifyPackagedHostWindowManager(officialUi);
  verifyPackagedBootstrap(officialUi);
  const { buildId, entry } = JSON.parse(fs.readFileSync(path.join(officialUi, "manifest.json"), "utf8"));
  const pin = JSON.parse(fs.readFileSync(path.join(root, "scripts", "official-ui-source-pin.json"), "utf8"));
  if (buildId !== pin.buildId || entry !== pin.entry || !fs.existsSync(path.join(officialUi, "ui", entry)))
    throw Error("The desktop workspace does not match this release.");
  if (!fs.existsSync(path.join(root, "build", "official-usercontent", "index.html")))
    throw Error("The desktop preview resources are missing.");
  return true;
}

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
) {
  if (verifyOfficialUiPackage()) {
    console.log("Official UI package resources verified.");
  } else if (!process.argv.includes("--allow-missing")) {
    console.error("Official UI assembly directory build/official-ui is missing.");
    process.exit(1);
  }
}

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  codesignWithRetry,
  isPrunedLibreOfficeManifest,
  signPrunedLibreOffice,
} from "./sign-libreoffice.mjs";

const releaseScriptsDir = path.dirname(fileURLToPath(import.meta.url));
const appEntitlementsPath = path.join(releaseScriptsDir, "entitlements.mac.plist");
const helperEntitlementsPath = path.join(releaseScriptsDir, "entitlements.mac.inherit.plist");

const MACHO_MAGICS = new Set([
  "feedface",
  "cefaedfe",
  "feedfacf",
  "cffaedfe",
  "cafebabe",
  "bebafeca",
  "cafebabf",
  "bfbafeca",
]);

function isMachO(filePath) {
  let stat;
  try {
    stat = fs.lstatSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 4) return false;
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(4);
    if (fs.readSync(fd, buf, 0, 4, 0) < 4) return false;
    return MACHO_MAGICS.has(buf.toString("hex"));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

function collectMachOs(dir, { skipDirs = new Set(), skipFiles = new Set() } = {}) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      const resolved = path.resolve(full);
      if (entry.isDirectory()) {
        if (skipDirs.has(resolved) || skipDirs.has(entry.name)) continue;
        walk(full);
      } else if (entry.isFile()) {
        if (skipFiles.has(resolved)) continue;
        if (isMachO(full)) results.push(full);
      }
    }
  };
  walk(dir);
  results.sort((a, b) => b.split(path.sep).length - a.split(path.sep).length || b.localeCompare(a));
  return results;
}

function frameworkPrimaryBinaries(frameworksDir) {
  const primaries = new Set();
  if (!fs.existsSync(frameworksDir)) return primaries;
  for (const name of fs.readdirSync(frameworksDir)) {
    const full = path.join(frameworksDir, name);
    if (name.endsWith(".framework")) {
      const stem = name.slice(0, -".framework".length);
      const versionsDir = path.join(full, "Versions");
      if (fs.existsSync(versionsDir)) {
        for (const ver of fs.readdirSync(versionsDir)) {
          const verPath = path.join(versionsDir, ver);
          if (fs.lstatSync(verPath).isSymbolicLink()) continue;
          const primary = path.join(verPath, stem);
          if (fs.existsSync(primary) && !fs.lstatSync(primary).isSymbolicLink()) {
            primaries.add(path.resolve(primary));
          }
        }
      }
      const direct = path.join(full, stem);
      if (fs.existsSync(direct) && !fs.lstatSync(direct).isSymbolicLink()) {
        primaries.add(path.resolve(direct));
      }
    } else if (name.endsWith(".app")) {
      const macosDir = path.join(full, "Contents", "MacOS");
      if (fs.existsSync(macosDir)) {
        for (const bin of fs.readdirSync(macosDir)) {
          primaries.add(path.resolve(macosDir, bin));
        }
      }
    }
  }
  return primaries;
}

function stripMetadataXattrs(targetPath) {
  // Remove quarantine/provenance/Finder/resource-fork xattrs so neither
  // codesign nor release zip creation generates __MACOSX/._* AppleDouble bloat.
  execFileSync("/usr/bin/xattr", ["-cr", targetPath], { stdio: "inherit" });
}

/**
 * Fast signature verification (and optional pruned re-signing hook) for the
 * bundled LibreOffice.app before signing the outer Claudex.app or uploading
 * to Apple Notary Service.
 */
export function verifyBundledLibreOffice(resourcesDir, { identity, runtimeAndTimestamp } = {}) {
  const docRuntimeDir = path.join(resourcesDir, "document-runtime");
  const libreOfficeApp = path.join(docRuntimeDir, "LibreOffice.app");
  if (!fs.existsSync(libreOfficeApp)) return;

  // Integration hook: if LibreOffice.app has been pruned for headless-only use,
  // re-sign it inside-out synchronously before verifying.
  if (isPrunedLibreOfficeManifest(docRuntimeDir) && identity) {
    console.log("[sign-macos] Pruned LibreOffice.app detected; invoking sign-libreoffice.mjs...");
    signPrunedLibreOffice(libreOfficeApp, {
      identity,
      runtimeAndTimestamp: runtimeAndTimestamp ?? [],
    });
  }

  console.log("[sign-macos] Pre-checking LibreOffice.app code signature (--deep --strict)...");
  const check = spawnSync(
    "/usr/bin/codesign",
    ["--verify", "--deep", "--strict", "--verbose=2", libreOfficeApp],
    { encoding: "utf8" },
  );
  if (check.status !== 0) {
    const details = [check.stdout, check.stderr].filter(Boolean).join("\n").trim();
    throw new Error(
      `LibreOffice.app failed codesign --verify --deep --strict before notarization. ` +
        `Re-sign pruned LibreOffice.app (or restore an intact upstream copy) before releasing.\n${details}`,
    );
  }
}

function notarizeAndStaple(appPath, notaryProfile) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-notarize-"));
  const submitZip = path.join(tmpDir, `${path.basename(appPath, ".app")}-notarize.zip`);
  try {
    // Fast pre-check on nested LibreOffice.app before spending time uploading to Apple Notary Service.
    verifyBundledLibreOffice(path.join(appPath, "Contents", "Resources"));

    console.log(`[sign-macos] Zipping ${path.basename(appPath)} for Apple notarization (without AppleDouble bloat)...`);
    stripMetadataXattrs(appPath);
    execFileSync(
      "/usr/bin/ditto",
      ["-c", "-k", "--norsrc", "--keepParent", appPath, submitZip],
      { stdio: "inherit", env: { ...process.env, COPYFILE_DISABLE: "1" } },
    );

    console.log(`[sign-macos] Submitting to Apple Notary Service (profile=${notaryProfile})...`);
    const submit = spawnSync(
      "/usr/bin/xcrun",
      [
        "notarytool",
        "submit",
        submitZip,
        "--keychain-profile",
        notaryProfile,
        "--wait",
        "--output-format",
        "json",
      ],
      { encoding: "utf8" },
    );

    let payload = {};
    try {
      payload = JSON.parse((submit.stdout || "").trim() || "{}");
    } catch {
      payload = { rawStdout: submit.stdout };
    }

    const status = String(payload.status || "");
    const submissionId = String(payload.id || "");
    if (submit.status !== 0 || status !== "Accepted") {
      console.error(`[sign-macos] Notarization failed (exit=${submit.status}, status=${status}, id=${submissionId})`);
      if (submit.stderr) console.error(submit.stderr);
      if (submissionId) {
        const logRes = spawnSync(
          "/usr/bin/xcrun",
          ["notarytool", "log", submissionId, "--keychain-profile", notaryProfile],
          { encoding: "utf8" },
        );
        if (logRes.stdout) console.error("=== Apple Notarization Log ===\n" + logRes.stdout);
        if (logRes.stderr) console.error(logRes.stderr);
      }
      throw new Error(`Apple notarization failed for ${path.basename(appPath)}: status=${status || "error"} id=${submissionId || "unknown"}`);
    }

    console.log(`[sign-macos] Notarization Accepted (submission id=${submissionId})`);
    execFileSync("/usr/bin/xcrun", ["stapler", "staple", appPath], { stdio: "inherit" });
    // Clear any xattrs written during stapling before electron-builder zips the final release artifact.
    stripMetadataXattrs(appPath);
    execFileSync("/usr/bin/xcrun", ["stapler", "validate", appPath], { stdio: "inherit" });
    execFileSync("/usr/sbin/spctl", ["-a", "-vvv", "-t", "exec", appPath], { stdio: "inherit" });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export default function signMacRelease({ electronPlatformName, appOutDir, packager, targets }) {
  if (electronPlatformName !== "darwin") return;
  const identity = process.env.CLAUDEX_MAC_SIGNING_IDENTITY;
  if (!identity) {
    if (targets.some((target) => target.name === "zip" || target.name === "dmg")) {
      throw Error("Set CLAUDEX_MAC_SIGNING_IDENTITY to the Claudex macOS release certificate before building a release.");
    }
    return;
  }

  const app = path.join(appOutDir, packager.appInfo.productFilename + ".app");
  const contents = path.join(app, "Contents");
  const isDevId =
    identity.startsWith("Developer ID Application:") || /^[0-9A-Fa-f]{40}$/.test(identity);
  const runtimeAndTimestamp = isDevId
    ? ["--options", "runtime", "--timestamp"]
    : ["--timestamp=none"];

  const codesign = (args, file) => codesignWithRetry(args, file);

  // Strip extended attributes so codesign seals cleanly for notarization.
  stripMetadataXattrs(app);

  // 0. Ensure bundled LibreOffice.app has a valid signature (re-signing pruned
  //    copies if sign-libreoffice.mjs is available) before sealing outer Claudex.app.
  verifyBundledLibreOffice(path.join(contents, "Resources"), {
    identity,
    runtimeAndTimestamp,
  });

  // 1. Sign bundled computer-use driver (either nested .app bundle like
  //    Open Computer Use.app or standalone Mach-O like cua-driver) and refresh
  //    its manifest hashes before signing outer Claudex.app so runtime
  //    verification and outer sealing both pass.
  const driver = path.join(contents, "Resources", "computer-use");
  const manifestPath = path.join(driver, "manifest.json");
  let signedComputerUseDir = null;
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const executable = path.join(driver, manifest.executable);
    const helperExec = path.resolve(executable);
    const isNestedApp =
      typeof manifest.executable === "string" &&
      manifest.executable.includes(".app/");
    if (isNestedApp) {
      const computerUseHelper = path.resolve(
        driver,
        manifest.executable.slice(0, manifest.executable.indexOf(".app/") + 4),
      );
      for (const innerMachO of collectMachOs(computerUseHelper, { skipFiles: new Set([helperExec]) })) {
        codesign(["--force", "--sign", identity, ...runtimeAndTimestamp], innerMachO);
      }
      codesign(
        ["--force", "--sign", identity, "--identifier", "com.ifuryst.opencomputeruse", ...runtimeAndTimestamp],
        computerUseHelper,
      );
    } else {
      for (const driverMachO of collectMachOs(driver)) {
        codesign(["--force", "--sign", identity, ...runtimeAndTimestamp], driverMachO);
      }
    }
    signedComputerUseDir = path.resolve(driver);
    for (const name of Object.keys(manifest.installedFiles)) {
      manifest.installedFiles[name] = createHash("sha256")
        .update(fs.readFileSync(path.join(driver, name)))
        .digest("hex");
    }
    manifest.executableSha256 = manifest.installedFiles[manifest.executable];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  }

  // 2. Sign all standalone Mach-O binaries under Contents/Resources (including
  //    app.asar.unpacked/dist-electron/claudex-native.node, notification-authorization.node,
  //    device-key-mac, quick-access-monitor, codex/*, chrome-native-host/*), while
  //    preserving LibreOffice.app's upstream Developer ID signature (The Document Foundation)
  //    and skipping computer-use (already signed and manifest-hashed in step 1).
  const resourcesDir = path.join(contents, "Resources");
  const skipResourceDirs = new Set([
    path.resolve(resourcesDir, "document-runtime", "LibreOffice.app"),
  ]);
  if (signedComputerUseDir) skipResourceDirs.add(signedComputerUseDir);
  const resourceMachOs = collectMachOs(resourcesDir, { skipDirs: skipResourceDirs });
  console.log(`[sign-macos] Signing ${resourceMachOs.length} standalone Mach-O files in Contents/Resources...`);
  for (const binary of resourceMachOs) {
    codesign(["--force", "--sign", identity, ...runtimeAndTimestamp], binary);
  }

  // 3. Sign Contents/Frameworks inside-out (auxiliary dylibs/helpers -> .framework -> Helper .app).
  const frameworks = path.join(contents, "Frameworks");
  const primaryBins = frameworkPrimaryBinaries(frameworks);
  const frameworkAuxMachOs = collectMachOs(frameworks, { skipFiles: primaryBins });
  console.log(`[sign-macos] Signing ${frameworkAuxMachOs.length} auxiliary Mach-O files in Contents/Frameworks...`);
  for (const binary of frameworkAuxMachOs) {
    codesign(["--force", "--sign", identity, ...runtimeAndTimestamp], binary);
  }

  const frameworkEntries = fs.readdirSync(frameworks);
  for (const name of frameworkEntries) {
    if (name.endsWith(".framework")) {
      codesign(
        ["--force", "--sign", identity, "--preserve-metadata=identifier", ...runtimeAndTimestamp],
        path.join(frameworks, name),
      );
    }
  }
  for (const name of frameworkEntries) {
    if (name.endsWith(".app")) {
      const extra = fs.existsSync(helperEntitlementsPath)
        ? ["--entitlements", helperEntitlementsPath]
        : ["--preserve-metadata=entitlements"];
      codesign(
        ["--force", "--sign", identity, "--preserve-metadata=identifier", ...extra, ...runtimeAndTimestamp],
        path.join(frameworks, name),
      );
    }
  }

  // 4. Sign the outer Claudex.app bundle with Electron hardened-runtime entitlements.
  const outerEntitlements = fs.existsSync(appEntitlementsPath)
    ? ["--entitlements", appEntitlementsPath]
    : ["--preserve-metadata=entitlements"];
  codesign(
    ["--force", "--sign", identity, "--identifier", packager.appInfo.id, ...outerEntitlements, ...runtimeAndTimestamp],
    app,
  );
  codesign(["--verify", "--deep", "--strict", "--verbose=2"], app);

  // 5. Optional Apple Notarization + offline ticket stapling (runs before electron-builder zips .app).
  const notaryProfile = (process.env.CLAUDEX_MAC_NOTARY_PROFILE || "").trim();
  if (notaryProfile) {
    notarizeAndStaple(app, notaryProfile);
  } else {
    // Ensure electron-builder's final ZIP does not inherit AppleDouble xattrs on non-notarized builds.
    stripMetadataXattrs(app);
  }
}

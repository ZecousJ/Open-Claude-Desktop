/**
 * Inside-out macOS Developer ID + Hardened Runtime re-signer for a pruned
 * `LibreOffice.app` bundle, compatible with Apple Notarization.
 *
 * Synchronous by design so `scripts/release/sign-macos.mjs` can invoke
 * `signPrunedLibreOffice(...)` directly inside its synchronous `afterSign`
 * hook without returning an unawaited Promise.
 */
import { execFileSync, spawnSync } from "node:child_process";

const sleepBuf = new Int32Array(new SharedArrayBuffer(4));

export function codesignWithRetry(args, target, maxAttempts = 6) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = spawnSync("/usr/bin/codesign", [...args, target], { encoding: "utf8" });
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    if (res.status === 0) return;
    const transient = /timestamp service is not available|errSecTimestamp|A timestamp was expected/i.test(
      `${res.stdout || ""}\n${res.stderr || ""}`,
    );
    if (!transient || attempt === maxAttempts) {
      throw new Error(`codesign failed (exit=${res.status}) for ${target}`);
    }
    const delayMs = Math.min(1000 * 2 ** (attempt - 1), 10000);
    console.warn(`[codesign] transient TSA error on ${path.basename(target)}, retrying (${attempt}/${maxAttempts}) in ${delayMs}ms...`);
    Atomics.wait(sleepBuf, 0, 0, delayMs);
  }
}
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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

const NESTED_BUNDLE_SUFFIXES = [
  ".framework",
  ".app",
  ".appex",
  ".mdimporter",
  ".xpc",
  ".bundle",
];

/**
 * Minimal Hardened Runtime entitlements required for headless LibreOffice on
 * Apple Silicon / macOS:
 * - `allow-jit` & `allow-unsigned-executable-memory`: UNO gcc3 C++ bridge
 *   dynamically generates executable vtable trampolines.
 * - `disable-library-validation`: allows LibreOffice's dynamic UNO/filter
 *   `dlopen` paths cleanly under Hardened Runtime.
 *
 * Intentionally omits upstream's `addressbook` and `automation.apple-events`
 * entitlements which are unused in headless mode.
 */
export const LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.cs.allow-jit</key>
  <true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
  <true/>
  <key>com.apple.security.cs.disable-library-validation</key>
  <true/>
</dict>
</plist>
`;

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

function isNestedBundleName(name) {
  return NESTED_BUNDLE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function depthDescendingCompare(a, b) {
  return (
    b.split(path.sep).length - a.split(path.sep).length || b.localeCompare(a)
  );
}

function readBundleExecutableName(infoPlistPath) {
  if (!fs.existsSync(infoPlistPath)) return null;
  try {
    const raw = fs.readFileSync(infoPlistPath, "utf8");
    const match = raw.match(
      /<key>\s*CFBundleExecutable\s*<\/key>\s*<string>([^<]+)<\/string>/,
    );
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function collectBundlePrimaryExecutables(bundlePath) {
  const primaries = new Set();
  const base = path.basename(bundlePath);

  if (base.endsWith(".framework")) {
    const stem = base.slice(0, -".framework".length);
    const versionsDir = path.join(bundlePath, "Versions");
    if (fs.existsSync(versionsDir)) {
      for (const ver of fs.readdirSync(versionsDir)) {
        const verPath = path.join(versionsDir, ver);
        if (fs.lstatSync(verPath).isSymbolicLink()) continue;
        const plistExec = readBundleExecutableName(
          path.join(verPath, "Resources", "Info.plist"),
        );
        for (const candidateName of new Set([plistExec, stem].filter(Boolean))) {
          const candidate = path.join(verPath, candidateName);
          if (
            fs.existsSync(candidate) &&
            !fs.lstatSync(candidate).isSymbolicLink()
          ) {
            primaries.add(path.resolve(candidate));
          }
        }
      }
    }
    const direct = path.join(bundlePath, stem);
    if (fs.existsSync(direct) && !fs.lstatSync(direct).isSymbolicLink()) {
      primaries.add(path.resolve(direct));
    }
    return primaries;
  }

  const contentsDir = path.join(bundlePath, "Contents");
  const macosDir = path.join(contentsDir, "MacOS");
  const plistExec = readBundleExecutableName(path.join(contentsDir, "Info.plist"));
  if (plistExec) {
    const mainExec = path.join(macosDir, plistExec);
    if (fs.existsSync(mainExec) && !fs.lstatSync(mainExec).isSymbolicLink()) {
      primaries.add(path.resolve(mainExec));
      return primaries;
    }
  }
  if (fs.existsSync(macosDir)) {
    const entries = fs
      .readdirSync(macosDir)
      .map((name) => path.join(macosDir, name))
      .filter((full) => {
        try {
          const st = fs.lstatSync(full);
          return st.isFile() && !st.isSymbolicLink();
        } catch {
          return false;
        }
      });
    if (entries.length === 1) {
      primaries.add(path.resolve(entries[0]));
    }
  }
  return primaries;
}

/**
 * Checks whether `<documentRuntimeDir>/manifest.json` marks the bundled
 * LibreOffice runtime as pruned (`pruned: true`), so `sign-macos.mjs` knows
 * to call `signPrunedLibreOffice(...)` instead of preserving upstream TDF
 * signatures.
 *
 * @param {string} documentRuntimeDir Path to `document-runtime` directory (or `LibreOffice.app`)
 * @returns {boolean}
 */
export function isPrunedLibreOfficeManifest(documentRuntimeDir) {
  const resolved = path.resolve(documentRuntimeDir);
  const candidates =
    path.basename(resolved) === "LibreOffice.app"
      ? [path.join(path.dirname(resolved), "manifest.json")]
      : [path.join(resolved, "manifest.json")];

  for (const manifestPath of candidates) {
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      return parsed?.pruned === true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Pure discovery helper that validates bundle structure and returns the exact
 * inside-out signing plan for `LibreOffice.app`.
 *
 * @param {string} libreOfficeApp Path to `LibreOffice.app`
 */
export function collectLibreOfficeSigningTargets(libreOfficeApp) {
  const appPath = path.resolve(libreOfficeApp);
  const contentsDir = path.join(appPath, "Contents");
  const macosDir = path.join(contentsDir, "MacOS");
  const mainExecutable = path.resolve(macosDir, "soffice");

  if (!fs.existsSync(mainExecutable)) {
    throw new Error(
      `LibreOffice.app main executable not found: ${mainExecutable}`,
    );
  }

  const nestedBundles = [];
  const brokenSymlinks = [];
  const allMachOs = [];

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (!fs.existsSync(full)) {
          brokenSymlinks.push(path.relative(appPath, full));
        }
        continue;
      }
      if (entry.isDirectory()) {
        if (entry.name === "_CodeSignature") continue;
        if (isNestedBundleName(entry.name)) {
          nestedBundles.push(path.resolve(full));
        }
        walk(full);
      } else if (entry.isFile()) {
        if (isMachO(full)) {
          allMachOs.push(path.resolve(full));
        }
      }
    }
  };
  walk(contentsDir);

  if (brokenSymlinks.length > 0) {
    brokenSymlinks.sort();
    throw new Error(
      `Refusing to sign LibreOffice.app with broken symlinks: ${brokenSymlinks.join(", ")}`,
    );
  }

  nestedBundles.sort(depthDescendingCompare);

  const primaryExecutables = new Set([mainExecutable]);
  for (const bundle of nestedBundles) {
    for (const primary of collectBundlePrimaryExecutables(bundle)) {
      primaryExecutables.add(primary);
    }
  }

  const standaloneMachOs = allMachOs
    .filter((file) => !primaryExecutables.has(file))
    .sort(depthDescendingCompare);

  const resolvedMacosDir = path.resolve(macosDir);
  const auxiliaryExecutables = new Set(
    standaloneMachOs.filter((file) => path.dirname(file) === resolvedMacosDir),
  );

  return {
    appPath,
    mainExecutable,
    standaloneMachOs,
    auxiliaryExecutables,
    nestedBundles,
  };
}

function defaultRuntimeFlags(identity) {
  const isDevId =
    identity.startsWith("Developer ID Application:") ||
    /^[0-9A-Fa-f]{40}$/.test(identity);
  return isDevId
    ? ["--options", "runtime", "--timestamp"]
    : ["--timestamp=none"];
}

/**
 * Strips extended attributes and signs a pruned `LibreOffice.app` bundle
 * inside-out (standalone Mach-O libraries/executables deepest-first ->
 * remaining nested bundles deepest-first -> outer `LibreOffice.app` with
 * minimal Hardened Runtime entitlements), then verifies with
 * `codesign --verify --deep --strict`.
 *
 * @param {string} libreOfficeApp Path to `LibreOffice.app`
 * @param {{
 *   identity: string,
 *   runtimeAndTimestamp?: string[],
 *   entitlementsPath?: string,
 *   verify?: boolean,
 *   dryRun?: boolean,
 * }} options
 */
export function signPrunedLibreOffice(
  libreOfficeApp,
  {
    identity,
    runtimeAndTimestamp,
    entitlementsPath,
    verify = true,
    dryRun = false,
  } = {},
) {
  if (!identity || typeof identity !== "string" || !identity.trim() || identity.includes("\0")) {
    throw new Error(
      "signPrunedLibreOffice requires a non-empty macOS codesigning identity.",
    );
  }

  const targets = collectLibreOfficeSigningTargets(libreOfficeApp);
  const rtFlags =
    Array.isArray(runtimeAndTimestamp) && runtimeAndTimestamp.length > 0
      ? [...runtimeAndTimestamp]
      : defaultRuntimeFlags(identity);
  const hardenedRuntime = rtFlags.includes("runtime");

  if (dryRun) {
    return {
      appPath: targets.appPath,
      identity,
      hardenedRuntime,
      runtimeAndTimestamp: rtFlags,
      signedBinaries: targets.standaloneMachOs.length,
      signedNestedBundles: targets.nestedBundles.length,
      verified: false,
      dryRun: true,
    };
  }

  let tempDir = null;
  let resolvedEntitlements = entitlementsPath
    ? path.resolve(entitlementsPath)
    : null;

  try {
    if (hardenedRuntime && !resolvedEntitlements) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-lo-sign-"));
      resolvedEntitlements = path.join(tempDir, "entitlements.libreoffice.plist");
      fs.writeFileSync(
        resolvedEntitlements,
        LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS,
        "utf8",
      );
    }

    const codesign = (args, target) => codesignWithRetry(args, target);

    // 1. Strip extended attributes (provenance/quarantine/FinderInfo) cleanly.
    execFileSync("/usr/bin/xattr", ["-cr", targets.appPath], {
      stdio: "inherit",
    });

    // Remove stale _CodeSignature so re-sealing starts from a clean slate.
    const oldSigDir = path.join(targets.appPath, "Contents", "_CodeSignature");
    if (fs.existsSync(oldSigDir)) {
      fs.rmSync(oldSigDir, { recursive: true, force: true });
    }

    // 2. Sign all standalone Mach-O dylibs/binaries deepest-first.
    console.log(
      `[sign-libreoffice] Signing ${targets.standaloneMachOs.length} standalone Mach-O binaries inside LibreOffice.app...`,
    );
    for (const binary of targets.standaloneMachOs) {
      const extra =
        hardenedRuntime &&
        resolvedEntitlements &&
        targets.auxiliaryExecutables.has(binary)
          ? ["--entitlements", resolvedEntitlements]
          : [];
      codesign(
        ["--force", "--sign", identity, ...extra, ...rtFlags],
        binary,
      );
    }

    // 3. Sign any remaining nested bundles (.framework/.app/.appex/etc.) deepest-first.
    if (targets.nestedBundles.length > 0) {
      console.log(
        `[sign-libreoffice] Signing ${targets.nestedBundles.length} nested bundles inside LibreOffice.app...`,
      );
      for (const bundle of targets.nestedBundles) {
        const isNestedApp = bundle.endsWith(".app");
        const extra =
          hardenedRuntime && resolvedEntitlements && isNestedApp
            ? ["--entitlements", resolvedEntitlements]
            : [];
        codesign(
          ["--force", "--sign", identity, ...extra, ...rtFlags],
          bundle,
        );
      }
    }

    // 4. Sign the outer LibreOffice.app bundle with minimal Hardened Runtime entitlements.
    const outerEntitlements =
      hardenedRuntime && resolvedEntitlements
        ? ["--entitlements", resolvedEntitlements]
        : [];
    codesign(
      ["--force", "--sign", identity, ...outerEntitlements, ...rtFlags],
      targets.appPath,
    );

    // 5. Verify deep strict integrity before handing off to outer Claudex.app signing.
    if (verify) {
      codesign(["--verify", "--deep", "--strict", "--verbose=2"], targets.appPath);
    }

    return {
      appPath: targets.appPath,
      identity,
      hardenedRuntime,
      runtimeAndTimestamp: rtFlags,
      signedBinaries: targets.standaloneMachOs.length,
      signedNestedBundles: targets.nestedBundles.length,
      verified: verify,
      dryRun: false,
    };
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

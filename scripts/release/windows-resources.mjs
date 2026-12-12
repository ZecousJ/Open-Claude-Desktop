import { createHash } from "node:crypto";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Data, NtExecutable, NtExecutableResource, Resource } from "resedit";
import signMacRelease from "./sign-macos.mjs";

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

async function readBinaryKind(filePath) {
  try {
    const buf = await readFile(filePath);
    if (buf.length < 4) return "unknown";
    if (buf[0] === 0x4d && buf[1] === 0x5a) return "pe";
    if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return "elf";
    if (MACHO_MAGICS.has(buf.subarray(0, 4).toString("hex"))) return "macho";
    return "unknown";
  } catch (err) {
    if (err && err.code === "ENOENT") return "missing";
    throw err;
  }
}

export async function beforePack({ electronPlatformName, packager }) {
  if (
    electronPlatformName === "win32" &&
    packager.platformSpecificBuildOptions.signAndEditExecutable === false
  ) {
    throw Error(
      "Windows packaging requires executable resource editing. Use win.signExecutable=false to skip signing.",
    );
  }
  const project = packager.projectDir;

  // Prevent cross-packaging host-OS native binaries (e.g. macOS Mach-O binaries inside Windows NSIS).
  const expectedKind =
    electronPlatformName === "darwin"
      ? "macho"
      : electronPlatformName === "win32"
        ? "pe"
        : electronPlatformName === "linux"
          ? "elf"
          : null;
  if (expectedKind) {
    const nativeAddon = path.join(project, "dist-electron", "claudex-native.node");
    const kind = await readBinaryKind(nativeAddon);
    if (kind !== "missing" && kind !== expectedKind) {
      if (electronPlatformName !== process.platform) {
        await rm(nativeAddon, { force: true });
      } else {
        throw Error(
          `Native addon ${nativeAddon} has binary format ${kind}, expected ${expectedKind} for ${electronPlatformName}.`,
        );
      }
    }
    if (electronPlatformName !== "darwin") {
      for (const macOnly of [
        "device-key-mac",
        "quick-access-monitor",
        "notification-authorization.node",
      ]) {
        const filePath = path.join(project, "dist-electron", macOnly);
        if ((await readBinaryKind(filePath)) === "macho") {
          await rm(filePath, { force: true });
        }
      }
    }
  }
  for (const [source, bundled] of [
    ["scripts/official-host/api-panel.mjs", "ui/assets/v1/claudex-host-api.js"],
    ["scripts/official-host/usage-panel.mjs", "ui/assets/v1/claudex-host-usage.js"],
    ["electron/official-ui/page-shim.cjs", "host/claudex-shim.cjs"],
  ]) {
    const [expected, actual] = await Promise.all([
      readFile(path.join(project, source)),
      readFile(path.join(project, "build/official-ui", bundled)),
    ]);
    if (!actual.equals(expected)) throw Error(`Rebuild the official UI before packaging: ${bundled} is stale.`);
  }
}

export default async function afterSign(context) {
  const { electronPlatformName, appOutDir, packager } = context;
  if (electronPlatformName === "darwin") {
    signMacRelease(context);
    return;
  }
  if (electronPlatformName !== "win32") return;
  const packedNative = path.join(
    appOutDir,
    "resources",
    "app.asar.unpacked",
    "dist-electron",
    "claudex-native.node",
  );
  const packedNativeKind = await readBinaryKind(packedNative);
  if (packedNativeKind !== "missing" && packedNativeKind !== "pe") {
    throw Error(
      `Refusing to ship non-Windows native addon (${packedNativeKind}) in Windows build: ${packedNative}`,
    );
  }
  for (const file of [
    "document-runtime/program/soffice.exe",
    "document-runtime/program/soffice.bin",
    "computer-use/manifest.json",
  ]) {
    const entry = await stat(path.join(appOutDir, "resources", file));
    if (!entry.isFile() || entry.size === 0) throw Error(`Missing Windows runtime file: ${file}`);
  }
  const cuDir = path.join(appOutDir, "resources", "computer-use");
  const cuManifestPath = path.join(cuDir, "manifest.json");
  const cuManifest = JSON.parse(await readFile(cuManifestPath, "utf8"));
  if (typeof cuManifest.executable !== "string" || !cuManifest.executable) {
    throw Error("computer-use/manifest.json does not declare an executable.");
  }
  const cuExecutablePath = path.join(cuDir, cuManifest.executable);
  const cuEntry = await stat(cuExecutablePath);
  if (!cuEntry.isFile() || cuEntry.size === 0) {
    throw Error(`Missing Windows computer-use executable: computer-use/${cuManifest.executable}`);
  }
  const cuKind = await readBinaryKind(cuExecutablePath);
  if (cuKind !== "pe") {
    throw Error(
      `Refusing to ship non-Windows computer-use binary (${cuKind}): computer-use/${cuManifest.executable}`,
    );
  }
  const sha256Hex = (buf) => createHash("sha256").update(buf).digest("hex");
  if (cuManifest.installedFiles && typeof cuManifest.installedFiles === "object") {
    for (const name of Object.keys(cuManifest.installedFiles)) {
      try {
        cuManifest.installedFiles[name] = sha256Hex(await readFile(path.join(cuDir, name)));
      } catch (err) {
        if (!err || err.code !== "ENOENT") throw err;
      }
    }
  }
  const cuExeSha256 = sha256Hex(await readFile(cuExecutablePath));
  cuManifest.executableSha256 = cuExeSha256;
  if (cuManifest.installedFiles && typeof cuManifest.installedFiles === "object") {
    cuManifest.installedFiles[cuManifest.executable] = cuExeSha256;
  }
  await writeFile(cuManifestPath, JSON.stringify(cuManifest, null, 2) + "\n", "utf8");
  const { productFilename, productName } = packager.appInfo;
  const file = path.join(appOutDir, productFilename + ".exe");
  const iconPath = await packager.getIconPath();
  if (!iconPath) throw Error("No Windows application icon is configured.");

  const [exeBytes, iconBytes] = await Promise.all([
    readFile(file),
    readFile(iconPath),
  ]);
  const image = NtExecutable.from(exeBytes, { ignoreCert: true });
  const { entries } = NtExecutableResource.from(image);
  const [group] = Resource.IconGroupEntry.fromEntries(entries);
  const iconData = (item) => Buffer.from(item.generate?.() ?? item.bin);
  const expected = Data.IconFile.from(iconBytes).icons.map(({ data }) =>
    iconData(data),
  );
  const actual = group?.getIconItemsFromEntries(entries).map(iconData) ?? [];
  if (
    !expected.length ||
    expected.length !== actual.length ||
    expected.some((icon) => !actual.some((candidate) => candidate.equals(icon)))
  ) {
    throw Error(
      `${productFilename}.exe does not contain the configured Windows icon.`,
    );
  }

  const [version] = Resource.VersionInfo.fromEntries(entries);
  const matchesProduct = version
    ?.getAllLanguagesForStringValues()
    .some((lang) => version.getStringValues(lang).ProductName === productName);
  if (!matchesProduct)
    throw Error(`${productFilename}.exe does not identify as ${productName}.`);
}

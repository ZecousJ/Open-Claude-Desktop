import { readFile } from "node:fs/promises";
import path from "node:path";
import { Data, NtExecutable, NtExecutableResource, Resource } from "resedit";

export function beforePack({ electronPlatformName, packager }) {
  if (
    electronPlatformName === "win32" &&
    packager.platformSpecificBuildOptions.signAndEditExecutable === false
  ) {
    throw Error(
      "Windows packaging requires executable resource editing. Use win.signExecutable=false to skip signing.",
    );
  }
}

export default async function afterSign({
  electronPlatformName,
  appOutDir,
  packager,
}) {
  if (electronPlatformName !== "win32") return;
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

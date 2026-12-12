/**
 * Deterministic headless-only pruner for private bundled LibreOffice runtimes
 * (macOS `LibreOffice.app` and Windows `document-runtime-win`).
 *
 * Keeps everything required by `electron/workspace/office-conversion.ts`
 * (`docx`/`pptx` -> `pdf`, `doc`/`rtf`/`odt` -> `docx`, `xls` -> `xlsx`)
 * as well as general headless Writer/Calc/Impress conversions, fonts,
 * OOXML shape presets (`filter/`), document themes (`themes/`), UI config
 * (`config/soffice.cfg/`), and MPL-2.0 / LGPL-3.0+ license notices.
 */
import fs from "node:fs/promises";
import path from "node:path";

export const LIBREOFFICE_PRUNE_VERSION = 1;

export const KEEP_WIN_RESOURCE_LOCALES = Object.freeze([
  "common",
  "en_US",
  "en_GB",
  "zh_CN",
  "zh_TW",
]);

export const KEEP_WIN_REGISTRY_LOCALES = Object.freeze([
  "en-US",
  "en-GB",
  "zh-CN",
  "zh-TW",
]);

/** Relative to `LibreOffice.app/Contents`. */
export const MAC_PRUNE_PATHS = Object.freeze([
  // Python runtime & PyUNO (prevents runtime __pycache__/*.pyc mutations)
  "Frameworks/LibreOfficePython.framework",
  "Frameworks/libpythonloaderlo.dylib",
  "Frameworks/libpyuno.dylib",
  "Frameworks/pyuno.so",
  "Resources/services/pyuno.rdb",
  "Resources/services/scriptproviderforpython.rdb",
  "Resources/python",
  "Resources/pythonloader.unorc",

  // Help & bundled extensions (dict-*, nlpsolver, wiki-publisher)
  "Resources/help",
  "Resources/extensions",

  // GUI-only assets, gallery, templates, wizards, Basic, Scripts
  "Resources/config/wizard",
  "Resources/gallery",
  "Resources/template",
  "Resources/wizards",
  "Resources/basic",
  "Resources/Scripts",
  "Resources/tipoftheday",
  "Resources/toolbarmode",
  "Resources/readmes",
  "Resources/glade",
  "Resources/intro.png",
  "Resources/intro-highres.png",

  // Interactive editing helpers unused by headless conversion
  "Resources/autocorr",
  "Resources/autotext",
  "Resources/fingerprint",
  "Resources/wordbook",

  // Java JARs & Java scripting providers (libjvmaccesslo/libjvmfwklo are kept
  // because libmergedlo.dylib links them directly)
  "Resources/java",
  "Resources/services/scriptproviderforbeanshell.rdb",
  "Resources/services/scriptproviderforjavascript.rdb",
  "Frameworks/libhsqldb.jnilib",
  "Frameworks/libjava_uno.jnilib",
  "Frameworks/libjpipe.jnilib",
  "Frameworks/libjuh.jnilib",

  // PDF-import poppler subprocess (embedded PDF images use libpdfiumlo.dylib)
  "Resources/xpdfimport",
  "MacOS/xpdfimport",
  "Resources/registry/pdfimport.xcd",

  // Embedded DB engines (libfbclient is kept because libmergedlo.dylib links it)
  "Resources/firebird",
  "Frameworks/libEngine12.dylib",
  "Frameworks/intl",
  "Frameworks/libpostgresql-sdbc-impllo.dylib",
  "Resources/services/postgresql-sdbc.rdb",
  "Resources/registry/postgresql.xcd",

  // Nested QuickLook (.appex) & Spotlight (.mdimporter) plugins
  "PlugIns",
  "Library",

  // Stale upstream signature (re-signed inside-out by sign-libreoffice.mjs)
  "_CodeSignature",
]);

/** Relative to `document-runtime-win`. */
export const WIN_PRUNE_PATHS = Object.freeze([
  // Help & bundled extensions (dict-*, nlpsolver, wiki-publisher)
  "help",
  "share/extensions",

  // GUI-only assets, gallery, templates, wizards, Basic, Scripts
  "share/config/wizard",
  "share/gallery",
  "share/template",
  "share/wizards",
  "program/wizards",
  "share/basic",
  "share/Scripts",
  "share/tipoftheday",
  "share/toolbarmode",
  "share/glade",
  "readmes",

  // Interactive editing helpers unused by headless conversion
  "share/autocorr",
  "share/autotext",
  "share/fingerprint",
  "share/wordbook",

  // Python runtime & PyUNO (prevents runtime __pycache__/*.pyc mutations)
  "program/python.exe",
  "program/pythonloaderlo.dll",
  "program/pyuno.pyd",
  "program/pythonloader.uno.ini",
  "program/services/pyuno.rdb",
  "program/services/scriptproviderforpython.rdb",

  // Java JARs & Java scripting providers
  "program/classes",
  "program/services/scriptproviderforbeanshell.rdb",
  "program/services/scriptproviderforjavascript.rdb",

  // PDF-import poppler subprocess (embedded PDF images use pdfiumlo.dll)
  "share/xpdfimport",
  "program/xpdfimport.exe",
  "share/registry/pdfimport.xcd",

  // Embedded DB engines & Windows Explorer shell extension
  // (program/ifbclient.dll is kept because mergedlo.dll links it)
  "share/firebird",
  "program/Engine12.dll",
  "program/intl",
  "program/postgresql-sdbc-impllo.dll",
  "program/services/postgresql-sdbc.rdb",
  "share/registry/postgresql.xcd",
  "program/shlxthdl",
]);

const MAC_REQUIRED_PATHS = Object.freeze([
  "MacOS/soffice",
  "Frameworks/libmergedlo.dylib",
  "Resources/config/soffice.cfg",
  "Resources/themes/Libreoffice.theme",
  "Resources/filter/oox-drawingml-cs-presets",
  "Resources/services/services.rdb",
  "Resources/registry/main.xcd",
  "Resources/LICENSE",
  "Resources/NOTICE",
]);

const WIN_REQUIRED_PATHS = Object.freeze([
  "program/soffice.exe",
  "program/soffice.bin",
  "program/vcruntime140.dll",
  "program/mergedlo.dll",
  "program/fundamental.ini",
  "program/services/services.rdb",
  "share/config/soffice.cfg",
  "share/themes/Libreoffice.theme",
  "share/filter/oox-drawingml-cs-presets",
  "share/registry/main.xcd",
  "LICENSE.html",
  "NOTICE",
]);

async function exists(targetPath) {
  try {
    await fs.lstat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function measureTree(rootDir) {
  let bytes = 0;
  let files = 0;
  const walk = async (dir) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const st = await fs.lstat(full);
        bytes += st.size;
        files += 1;
      }
    }
  };
  await walk(rootDir);
  return { bytes, files };
}

async function removeIfPresent(baseDir, relPath, removedEntries) {
  const full = path.join(baseDir, relPath);
  if (!(await exists(full))) return false;
  await fs.rm(full, { recursive: true, force: true });
  removedEntries.push(relPath.split(path.sep).join("/"));
  return true;
}

async function removeMatchingInDir(baseDir, relDir, predicate, removedEntries) {
  const fullDir = path.join(baseDir, relDir);
  let entries;
  try {
    entries = await fs.readdir(fullDir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (!predicate(entry)) continue;
    const rel = relDir ? path.join(relDir, entry.name) : entry.name;
    await removeIfPresent(baseDir, rel, removedEntries);
  }
}

async function removePythonBytecode(rootDir, removedEntries) {
  const walk = async (dir) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (entry.name === "__pycache__") {
          const rel = path.relative(rootDir, full).split(path.sep).join("/");
          await fs.rm(full, { recursive: true, force: true });
          removedEntries.push(rel);
          continue;
        }
        await walk(full);
      } else if (
        entry.isFile() &&
        (entry.name.endsWith(".pyc") || entry.name.endsWith(".pyo"))
      ) {
        const rel = path.relative(rootDir, full).split(path.sep).join("/");
        await fs.rm(full, { force: true });
        removedEntries.push(rel);
      }
    }
  };
  await walk(rootDir);
}

export async function findBrokenSymlinks(rootDir) {
  const broken = [];
  const walk = async (dir) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        try {
          await fs.stat(full);
        } catch {
          broken.push(path.relative(rootDir, full).split(path.sep).join("/"));
        }
      } else if (entry.isDirectory()) {
        await walk(full);
      }
    }
  };
  await walk(rootDir);
  broken.sort();
  return broken;
}

async function resolveMacAppPath(targetPath) {
  const resolved = path.resolve(targetPath);
  if (await exists(path.join(resolved, "Contents", "MacOS", "soffice"))) {
    return resolved;
  }
  const nested = path.join(resolved, "LibreOffice.app");
  if (await exists(path.join(nested, "Contents", "MacOS", "soffice"))) {
    return nested;
  }
  throw new Error(
    `Expected LibreOffice.app (or directory containing it) at ${resolved}`,
  );
}

async function verifyRequiredPaths(baseDir, requiredPaths, label) {
  const missing = [];
  for (const rel of requiredPaths) {
    if (!(await exists(path.join(baseDir, rel)))) missing.push(rel);
  }
  if (missing.length > 0) {
    throw new Error(
      `Pruned ${label} is missing required runtime paths: ${missing.join(", ")}`,
    );
  }
}

/**
 * Deterministically prunes a macOS `LibreOffice.app` bundle for headless-only
 * document conversions. Idempotent when run repeatedly.
 *
 * @param {string} appOrRuntimePath Path to `LibreOffice.app` or its parent `document-runtime` dir
 * @param {{ verifyIntegrity?: boolean }} [options]
 */
export async function pruneLibreOfficeMac(
  appOrRuntimePath,
  { verifyIntegrity = true } = {},
) {
  const appPath = await resolveMacAppPath(appOrRuntimePath);
  const contentsDir = path.join(appPath, "Contents");
  const before = await measureTree(appPath);
  const removedEntries = [];

  for (const rel of MAC_PRUNE_PATHS) {
    await removeIfPresent(contentsDir, rel, removedEntries);
  }

  // Remove all GUI icon theme archives (images_*.zip)
  await removeMatchingInDir(
    contentsDir,
    "Resources/config",
    (entry) =>
      entry.isFile() &&
      entry.name.startsWith("images_") &&
      entry.name.endsWith(".zip"),
    removedEntries,
  );

  // Remove loose Python scripts and stubs in Contents/Resources
  await removeMatchingInDir(
    contentsDir,
    "Resources",
    (entry) =>
      entry.isFile() &&
      (entry.name.endsWith(".py") || entry.name.endsWith(".pyi")),
    removedEntries,
  );

  // Recursively remove any __pycache__ directories and .pyc/.pyo files
  await removePythonBytecode(appPath, removedEntries);

  if (verifyIntegrity) {
    await verifyRequiredPaths(contentsDir, MAC_REQUIRED_PATHS, "macOS LibreOffice.app");
    const brokenSymlinks = await findBrokenSymlinks(appPath);
    if (brokenSymlinks.length > 0) {
      throw new Error(
        `Pruned macOS LibreOffice.app contains broken symlinks: ${brokenSymlinks.join(", ")}`,
      );
    }
  }

  const after = await measureTree(appPath);
  removedEntries.sort();

  return {
    platform: "darwin",
    appPath,
    pruneVersion: LIBREOFFICE_PRUNE_VERSION,
    beforeBytes: before.bytes,
    afterBytes: after.bytes,
    savedBytes: Math.max(0, before.bytes - after.bytes),
    beforeFiles: before.files,
    afterFiles: after.files,
    removedFiles: Math.max(0, before.files - after.files),
    removedEntries,
  };
}

/**
 * Deterministically prunes a Windows `document-runtime-win` directory for
 * headless-only document conversions. Idempotent when run repeatedly.
 *
 * @param {string} runtimeDir Path to `build/document-runtime-win`
 * @param {{ verifyIntegrity?: boolean }} [options]
 */
export async function pruneLibreOfficeWin(
  runtimeDir,
  { verifyIntegrity = true } = {},
) {
  const rootDir = path.resolve(runtimeDir);
  if (!(await exists(path.join(rootDir, "program", "soffice.exe")))) {
    throw new Error(
      `Expected Windows LibreOffice runtime containing program/soffice.exe at ${rootDir}`,
    );
  }

  const before = await measureTree(rootDir);
  const removedEntries = [];

  for (const rel of WIN_PRUNE_PATHS) {
    await removeIfPresent(rootDir, rel, removedEntries);
  }

  // Remove all GUI icon theme archives (share/config/images_*.zip)
  await removeMatchingInDir(
    rootDir,
    "share/config",
    (entry) =>
      entry.isFile() &&
      entry.name.startsWith("images_") &&
      entry.name.endsWith(".zip"),
    removedEntries,
  );

  // Remove embedded Python directory, Python DLLs, and loose .py/.pyi scripts
  await removeMatchingInDir(
    rootDir,
    "program",
    (entry) => {
      if (entry.isDirectory() && entry.name.startsWith("python-core-")) {
        return true;
      }
      if (!entry.isFile()) return false;
      const lower = entry.name.toLowerCase();
      if (/^python3\d*\.dll$/.test(lower)) return true;
      if (lower.endsWith(".py") || lower.endsWith(".pyi")) return true;
      return false;
    },
    removedEntries,
  );

  // Keep only common + English + Chinese .mo locale directories under program/resource
  const keepResourceLocales = new Set(KEEP_WIN_RESOURCE_LOCALES);
  await removeMatchingInDir(
    rootDir,
    "program/resource",
    (entry) => entry.isDirectory() && !keepResourceLocales.has(entry.name),
    removedEntries,
  );

  // Keep only English + Chinese localized registry resources under share/registry/res
  const keepResSuffixes = KEEP_WIN_REGISTRY_LOCALES.map(
    (locale) => `_${locale}.xcd`,
  );
  await removeMatchingInDir(
    rootDir,
    "share/registry/res",
    (entry) =>
      entry.isFile() &&
      !keepResSuffixes.some((suffix) => entry.name.endsWith(suffix)),
    removedEntries,
  );

  // Keep only English + Chinese Langpack-*.xcd descriptors (preserving all
  // cjk_*.xcd, ctl_*.xcd, ctlseqcheck_*.xcd, main.xcd, writer.xcd, etc.)
  const keepLangpacks = new Set(
    KEEP_WIN_REGISTRY_LOCALES.map((locale) => `Langpack-${locale}.xcd`),
  );
  await removeMatchingInDir(
    rootDir,
    "share/registry",
    (entry) =>
      entry.isFile() &&
      entry.name.startsWith("Langpack-") &&
      entry.name.endsWith(".xcd") &&
      !keepLangpacks.has(entry.name),
    removedEntries,
  );

  // Recursively remove any __pycache__ directories and .pyc/.pyo files
  await removePythonBytecode(rootDir, removedEntries);

  if (verifyIntegrity) {
    await verifyRequiredPaths(
      rootDir,
      WIN_REQUIRED_PATHS,
      "Windows document-runtime-win",
    );
  }

  const after = await measureTree(rootDir);
  removedEntries.sort();

  return {
    platform: "win32",
    runtimeDir: rootDir,
    pruneVersion: LIBREOFFICE_PRUNE_VERSION,
    beforeBytes: before.bytes,
    afterBytes: after.bytes,
    savedBytes: Math.max(0, before.bytes - after.bytes),
    beforeFiles: before.files,
    afterFiles: after.files,
    removedFiles: Math.max(0, before.files - after.files),
    removedEntries,
  };
}

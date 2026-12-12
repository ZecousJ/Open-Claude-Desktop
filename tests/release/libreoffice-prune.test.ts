import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import JSZip from "jszip";
import {
  KEEP_WIN_REGISTRY_LOCALES,
  KEEP_WIN_RESOURCE_LOCALES,
  LIBREOFFICE_PRUNE_VERSION,
  findBrokenSymlinks,
  pruneLibreOfficeMac,
  pruneLibreOfficeWin,
  // @ts-expect-error Release build JavaScript helper intentionally has no declaration file.
} from "../../scripts/release/prune-libreoffice.mjs";
import {
  LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS,
  collectLibreOfficeSigningTargets,
  isPrunedLibreOfficeManifest,
  signPrunedLibreOffice,
  // @ts-expect-error Release build JavaScript helper intentionally has no declaration file.
} from "../../scripts/release/sign-libreoffice.mjs";
import { convertOfficeDocument } from "../../electron/workspace/office-conversion";
import { extractKnowledgeDocument } from "../../electron/workspace/knowledge-document";
import { knowledgeDocx } from "../support/knowledge-document-fixtures";

const exec = promisify(execFile);
const MACHO_64_LE = Buffer.from("cffaedfe00000000", "hex");

async function writeFixtureFile(
  root: string,
  relPath: string,
  content: string | Buffer = "x",
) {
  const full = path.join(root, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
  return full;
}

async function zipEntries(entries: Record<string, string>) {
  const zip = new JSZip();
  for (const [name, value] of Object.entries(entries)) zip.file(name, value);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

function sampleWorkbook() {
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkgRel = "http://schemas.openxmlformats.org/package/2006/relationships";
  const ct = "http://schemas.openxmlformats.org/package/2006/content-types";
  const ss = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const sheet = (text: string) =>
    `<worksheet xmlns="${ss}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${text}</t></is></c></row></sheetData></worksheet>`;
  return zipEntries({
    "[Content_Types].xml": `<Types xmlns="${ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${pkgRel}"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${ss}" xmlns:r="${rel}"><sheets><sheet name="First" sheetId="1" r:id="rId1"/><sheet name="Second" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pkgRel}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": sheet("华东"),
    "xl/worksheets/sheet2.xml": sheet("华南"),
  });
}

function samplePptx() {
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkgRel = "http://schemas.openxmlformats.org/package/2006/relationships";
  const ct = "http://schemas.openxmlformats.org/package/2006/content-types";
  const p = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const a = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const slide = (text: string) =>
    `<p:sld xmlns:p="${p}" xmlns:a="${a}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="8229600" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
  return zipEntries({
    "[Content_Types].xml": `<Types xmlns="${ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${pkgRel}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    "ppt/presentation.xml": `<p:presentation xmlns:p="${p}" xmlns:a="${a}" xmlns:r="${rel}"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000" type="screen4x3"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": `<Relationships xmlns="${pkgRel}"><Relationship Id="rId1" Type="${rel}/slide" Target="slides/slide1.xml"/></Relationships>`,
    "ppt/slides/slide1.xml": slide("Pruned Slide Preview 幻灯片"),
  });
}

test("pruneLibreOfficeMac removes headless-unused assets idempotently while preserving core runtime", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lo-mac-unit-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = path.join(dir, "LibreOffice.app");
  const contents = path.join(app, "Contents");

  // Required runtime files
  await writeFixtureFile(contents, "MacOS/soffice", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/libmergedlo.dylib", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/libfbclient.dylib.3.0.7", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/libjvmaccesslo.dylib", MACHO_64_LE);
  await writeFixtureFile(contents, "Resources/config/soffice.cfg/modules/swriter/menubar/menubar.xml", "<menu/>");
  await writeFixtureFile(contents, "Resources/themes/Libreoffice.theme", "<theme/>");
  await writeFixtureFile(contents, "Resources/filter/oox-drawingml-cs-presets", "presets");
  await writeFixtureFile(contents, "Resources/services/services.rdb", "<components/>");
  await writeFixtureFile(contents, "Resources/registry/main.xcd", "<oor:data/>");
  await writeFixtureFile(contents, "Resources/fonts/truetype/Carlito-Regular.ttf", "ttf");
  await writeFixtureFile(contents, "Resources/LICENSE", "MPL-2.0");
  await writeFixtureFile(contents, "Resources/NOTICE", "NOTICE");
  await fs.symlink("../Frameworks", path.join(contents, "MacOS/urelibs"));

  // Prunable bloat
  await writeFixtureFile(contents, "Frameworks/LibreOfficePython.framework/Versions/3.12/LibreOfficePython", Buffer.alloc(4096));
  await writeFixtureFile(contents, "Frameworks/libpythonloaderlo.dylib", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/libpyuno.dylib", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/pyuno.so", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/libEngine12.dylib", Buffer.alloc(2048));
  await writeFixtureFile(contents, "Frameworks/libpostgresql-sdbc-impllo.dylib", Buffer.alloc(1024));
  await writeFixtureFile(contents, "Frameworks/intl/libfbintl.dylib", MACHO_64_LE);
  await writeFixtureFile(contents, "Resources/firebird/fbintl.conf", "conf");
  await fs.symlink("../../Resources/firebird/fbintl.conf", path.join(contents, "Frameworks/intl/fbintl.conf"));
  await writeFixtureFile(contents, "Resources/config/images_colibre.zip", Buffer.alloc(8192));
  await writeFixtureFile(contents, "Resources/config/images_karasa_jaga_svg.zip", Buffer.alloc(8192));
  await writeFixtureFile(contents, "Resources/help/en-US/index.html", "<html/>");
  await writeFixtureFile(contents, "Resources/extensions/dict-en/en_US.dic", "words");
  await writeFixtureFile(contents, "Resources/extensions/nlpsolver/nlpsolver.jar", "jar");
  await writeFixtureFile(contents, "Resources/gallery/arrows.sdg", "gal");
  await writeFixtureFile(contents, "Resources/template/common/presnt/Beehive.otp", "tpl");
  await writeFixtureFile(contents, "Resources/java/libreoffice.jar", "jar");
  await writeFixtureFile(contents, "Resources/wizards/common/file.py", "py");
  await writeFixtureFile(contents, "Resources/basic/ScriptForge/script.xlb", "bas");
  await writeFixtureFile(contents, "Resources/Scripts/python/HelloWorld.py", "py");
  await writeFixtureFile(contents, "Resources/xpdfimport/poppler_data/cid", "cid");
  await writeFixtureFile(contents, "MacOS/xpdfimport", MACHO_64_LE);
  await writeFixtureFile(contents, "Resources/scriptforge.py", "py");
  await writeFixtureFile(contents, "Resources/scriptforge.pyi", "pyi");
  await writeFixtureFile(contents, "Resources/__pycache__/uno.cpython-312.pyc", "pyc");
  await writeFixtureFile(contents, "PlugIns/QuickLookPreview.appex/Contents/MacOS/QuickLookPreview", MACHO_64_LE);
  await writeFixtureFile(contents, "Library/Spotlight/OOoSpotlightImporter.mdimporter/Contents/MacOS/OOoSpotlightImporter", MACHO_64_LE);
  await writeFixtureFile(contents, "_CodeSignature/CodeResources", "<plist/>");

  const pass1 = await pruneLibreOfficeMac(dir);
  assert.equal(pass1.platform, "darwin");
  assert.equal(pass1.pruneVersion, LIBREOFFICE_PRUNE_VERSION);
  assert.ok(pass1.savedBytes > 20_000, `expected >20KB saved, got ${pass1.savedBytes}`);
  assert.ok(pass1.removedFiles >= 20);

  // Verify removals
  for (const removed of [
    "Frameworks/LibreOfficePython.framework",
    "Frameworks/libpythonloaderlo.dylib",
    "Frameworks/libEngine12.dylib",
    "Frameworks/intl",
    "Resources/config/images_colibre.zip",
    "Resources/help",
    "Resources/extensions",
    "Resources/gallery",
    "Resources/template",
    "Resources/java",
    "Resources/wizards",
    "Resources/basic",
    "Resources/Scripts",
    "Resources/xpdfimport",
    "MacOS/xpdfimport",
    "Resources/scriptforge.py",
    "Resources/__pycache__",
    "PlugIns",
    "Library",
    "_CodeSignature",
  ]) {
    assert.equal(existsSync(path.join(contents, removed)), false, `${removed} should be pruned`);
  }

  // Verify preserved essentials + zero broken symlinks
  for (const kept of [
    "MacOS/soffice",
    "Frameworks/libmergedlo.dylib",
    "Frameworks/libfbclient.dylib.3.0.7",
    "Frameworks/libjvmaccesslo.dylib",
    "Resources/config/soffice.cfg/modules/swriter/menubar/menubar.xml",
    "Resources/themes/Libreoffice.theme",
    "Resources/filter/oox-drawingml-cs-presets",
    "Resources/fonts/truetype/Carlito-Regular.ttf",
    "Resources/LICENSE",
    "Resources/NOTICE",
  ]) {
    assert.equal(existsSync(path.join(contents, kept)), true, `${kept} must be kept`);
  }
  assert.deepEqual(await findBrokenSymlinks(app), []);

  // Idempotency check
  const pass2 = await pruneLibreOfficeMac(app);
  assert.equal(pass2.savedBytes, 0);
  assert.equal(pass2.removedFiles, 0);
  assert.deepEqual(pass2.removedEntries, []);
});

test("pruneLibreOfficeWin trims locales, Python, icon zips, and bloat while preserving core DLLs and en/zh/cjk/ctl", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lo-win-unit-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  // Core Windows runtime files
  await writeFixtureFile(dir, "program/soffice.exe", "MZ");
  await writeFixtureFile(dir, "program/soffice.bin", "MZ");
  await writeFixtureFile(dir, "program/vcruntime140.dll", "MZ");
  await writeFixtureFile(dir, "program/mergedlo.dll", "MZ");
  await writeFixtureFile(dir, "program/ifbclient.dll", "MZ");
  await writeFixtureFile(dir, "program/fundamental.ini", "[Bootstrap]");
  await writeFixtureFile(dir, "program/services/services.rdb", "<components/>");
  await writeFixtureFile(dir, "share/config/soffice.cfg/modules/scalc/menubar/menubar.xml", "<menu/>");
  await writeFixtureFile(dir, "share/themes/Libreoffice.theme", "<theme/>");
  await writeFixtureFile(dir, "share/filter/oox-drawingml-cs-presets", "presets");
  await writeFixtureFile(dir, "share/registry/main.xcd", "<oor:data/>");
  await writeFixtureFile(dir, "share/registry/cjk_ja.xcd", "<oor:data/>");
  await writeFixtureFile(dir, "share/registry/ctl_ar.xcd", "<oor:data/>");
  await writeFixtureFile(dir, "share/registry/ctlseqcheck_th.xcd", "<oor:data/>");
  await writeFixtureFile(dir, "LICENSE.html", "<html>MPL</html>");
  await writeFixtureFile(dir, "NOTICE", "NOTICE");

  // Kept vs pruned locales
  for (const loc of [...KEEP_WIN_RESOURCE_LOCALES, "de", "fr", "ru"]) {
    await writeFixtureFile(dir, `program/resource/${loc}/LC_MESSAGES/sw.mo`, Buffer.alloc(1024));
  }
  for (const loc of [...KEEP_WIN_REGISTRY_LOCALES, "de", "fr", "ru"]) {
    await writeFixtureFile(dir, `share/registry/res/fcfg_langpack_${loc}.xcd`, "xcd");
    await writeFixtureFile(dir, `share/registry/res/registry_${loc}.xcd`, "xcd");
    await writeFixtureFile(dir, `share/registry/Langpack-${loc}.xcd`, "xcd");
  }

  // Prunable bloat
  await writeFixtureFile(dir, "help/en-US/index.html", "help");
  await writeFixtureFile(dir, "share/extensions/dict-de/de_DE.dic", Buffer.alloc(4096));
  await writeFixtureFile(dir, "share/extensions/nlpsolver/nlpsolver.jar", "jar");
  await writeFixtureFile(dir, "share/extensions/wiki-publisher/wiki.jar", "jar");
  await writeFixtureFile(dir, "share/config/images_colibre.zip", Buffer.alloc(4096));
  await writeFixtureFile(dir, "program/python-core-3.12.13/lib/os.py", "py");
  await writeFixtureFile(dir, "program/python312.dll", Buffer.alloc(4096));
  await writeFixtureFile(dir, "program/python3.dll", "dll");
  await writeFixtureFile(dir, "program/python.exe", "exe");
  await writeFixtureFile(dir, "program/pythonloaderlo.dll", "dll");
  await writeFixtureFile(dir, "program/pyuno.pyd", "pyd");
  await writeFixtureFile(dir, "program/uno.py", "py");
  await writeFixtureFile(dir, "program/services/pyuno.rdb", "rdb");
  await writeFixtureFile(dir, "program/classes/libreoffice.jar", "jar");
  await writeFixtureFile(dir, "program/Engine12.dll", Buffer.alloc(2048));
  await writeFixtureFile(dir, "program/intl/fbintl.dll", Buffer.alloc(1024));
  await writeFixtureFile(dir, "program/postgresql-sdbc-impllo.dll", "dll");
  await writeFixtureFile(dir, "program/shlxthdl/shlxthdl.dll", "dll");
  await writeFixtureFile(dir, "program/xpdfimport.exe", "exe");
  await writeFixtureFile(dir, "share/xpdfimport/poppler_data/cid", "cid");
  await writeFixtureFile(dir, "share/firebird/fbintl.conf", "conf");
  await writeFixtureFile(dir, "share/gallery/bullets.sdg", "gal");
  await writeFixtureFile(dir, "share/template/common/presnt/a.otp", "otp");
  await writeFixtureFile(dir, "share/wizards/a.py", "py");
  await writeFixtureFile(dir, "program/wizards/b.py", "py");
  await writeFixtureFile(dir, "share/basic/a.xlb", "xlb");
  await writeFixtureFile(dir, "share/Scripts/python/a.py", "py");
  await writeFixtureFile(dir, "readmes/readme_en-US.txt", "readme");
  await writeFixtureFile(dir, "program/__pycache__/x.pyc", "pyc");

  const pass1 = await pruneLibreOfficeWin(dir);
  assert.equal(pass1.platform, "win32");
  assert.ok(pass1.savedBytes > 15_000);

  for (const loc of KEEP_WIN_RESOURCE_LOCALES) {
    assert.equal(existsSync(path.join(dir, `program/resource/${loc}/LC_MESSAGES/sw.mo`)), true);
  }
  for (const loc of ["de", "fr", "ru"]) {
    assert.equal(existsSync(path.join(dir, `program/resource/${loc}`)), false);
    assert.equal(existsSync(path.join(dir, `share/registry/res/registry_${loc}.xcd`)), false);
    assert.equal(existsSync(path.join(dir, `share/registry/Langpack-${loc}.xcd`)), false);
  }
  for (const loc of KEEP_WIN_REGISTRY_LOCALES) {
    assert.equal(existsSync(path.join(dir, `share/registry/res/fcfg_langpack_${loc}.xcd`)), true);
    assert.equal(existsSync(path.join(dir, `share/registry/Langpack-${loc}.xcd`)), true);
  }
  for (const kept of [
    "program/soffice.exe",
    "program/soffice.bin",
    "program/vcruntime140.dll",
    "program/mergedlo.dll",
    "program/ifbclient.dll",
    "share/config/soffice.cfg/modules/scalc/menubar/menubar.xml",
    "share/themes/Libreoffice.theme",
    "share/filter/oox-drawingml-cs-presets",
    "share/registry/cjk_ja.xcd",
    "share/registry/ctl_ar.xcd",
    "share/registry/ctlseqcheck_th.xcd",
    "LICENSE.html",
    "NOTICE",
  ]) {
    assert.equal(existsSync(path.join(dir, kept)), true, `${kept} must be kept`);
  }
  for (const removed of [
    "help",
    "share/extensions",
    "share/config/images_colibre.zip",
    "program/python-core-3.12.13",
    "program/python312.dll",
    "program/python3.dll",
    "program/python.exe",
    "program/pythonloaderlo.dll",
    "program/pyuno.pyd",
    "program/uno.py",
    "program/classes",
    "program/Engine12.dll",
    "program/intl",
    "program/shlxthdl",
    "program/xpdfimport.exe",
    "share/xpdfimport",
    "share/firebird",
    "share/gallery",
    "share/template",
    "share/wizards",
    "program/wizards",
    "share/basic",
    "share/Scripts",
    "readmes",
    "program/__pycache__",
  ]) {
    assert.equal(existsSync(path.join(dir, removed)), false, `${removed} should be pruned`);
  }

  const pass2 = await pruneLibreOfficeWin(dir);
  assert.equal(pass2.savedBytes, 0);
  assert.equal(pass2.removedFiles, 0);
});

test("sign-libreoffice collects inside-out targets, checks manifest, and rejects broken symlinks", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lo-sign-unit-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = path.join(dir, "LibreOffice.app");
  const contents = path.join(app, "Contents");

  assert.equal(isPrunedLibreOfficeManifest(dir), false);
  await writeFixtureFile(dir, "manifest.json", JSON.stringify({ pruned: true }));
  assert.equal(isPrunedLibreOfficeManifest(dir), true);
  assert.equal(isPrunedLibreOfficeManifest(app), true);

  await writeFixtureFile(contents, "MacOS/soffice", MACHO_64_LE);
  await writeFixtureFile(contents, "MacOS/uno", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/libmergedlo.dylib", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/Sample.framework/Versions/A/Sample", MACHO_64_LE);
  await writeFixtureFile(contents, "Frameworks/Sample.framework/Versions/A/libaux.dylib", MACHO_64_LE);
  await writeFixtureFile(
    contents,
    "Frameworks/Helper.app/Contents/Info.plist",
    "<plist><dict><key>CFBundleExecutable</key><string>Helper</string></dict></plist>",
  );
  await writeFixtureFile(contents, "Frameworks/Helper.app/Contents/MacOS/Helper", MACHO_64_LE);
  await writeFixtureFile(contents, "Resources/plain.txt", "not a macho");

  const plan = collectLibreOfficeSigningTargets(app);
  // Bundle primary executables must be signed via their enclosing bundles, not as standalone Mach-Os
  assert.equal(plan.standaloneMachOs.includes(path.resolve(contents, "MacOS/soffice")), false);
  assert.equal(
    plan.standaloneMachOs.includes(path.resolve(contents, "Frameworks/Sample.framework/Versions/A/Sample")),
    false,
  );
  assert.equal(
    plan.standaloneMachOs.includes(path.resolve(contents, "Frameworks/Helper.app/Contents/MacOS/Helper")),
    false,
  );
  // Deepest standalone dylib comes before shallower ones
  const auxIdx = plan.standaloneMachOs.indexOf(
    path.resolve(contents, "Frameworks/Sample.framework/Versions/A/libaux.dylib"),
  );
  const mergedIdx = plan.standaloneMachOs.indexOf(
    path.resolve(contents, "Frameworks/libmergedlo.dylib"),
  );
  assert.ok(auxIdx >= 0 && mergedIdx >= 0 && auxIdx < mergedIdx);
  assert.equal(plan.auxiliaryExecutables.has(path.resolve(contents, "MacOS/uno")), true);
  assert.equal(plan.nestedBundles.length, 2);

  // Dry-run Developer ID signing selects Hardened Runtime + timestamp (including when passed [] from sign-macos.mjs)
  for (const runtimeAndTimestamp of [undefined, [] as string[]]) {
    const dry = signPrunedLibreOffice(app, {
      identity: "Developer ID Application: Test Developer (TEAMID1234)",
      runtimeAndTimestamp,
      dryRun: true,
    });
    assert.equal(dry.hardenedRuntime, true);
    assert.deepEqual(dry.runtimeAndTimestamp, ["--options", "runtime", "--timestamp"]);
    assert.equal(dry.signedBinaries, 3);
    assert.equal(dry.signedNestedBundles, 2);
  }

  // Minimal entitlements check
  assert.match(LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS, /com\.apple\.security\.cs\.allow-jit/);
  assert.match(LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS, /com\.apple\.security\.cs\.allow-unsigned-executable-memory/);
  assert.match(LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS, /com\.apple\.security\.cs\.disable-library-validation/);
  assert.doesNotMatch(LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS, /addressbook/);
  assert.doesNotMatch(LIBREOFFICE_HARDENED_RUNTIME_ENTITLEMENTS, /apple-events/);

  // Broken symlink must be rejected fail-closed before signing
  await fs.symlink("does-not-exist", path.join(contents, "Frameworks/broken.conf"));
  assert.throws(() => collectLibreOfficeSigningTargets(app), /broken symlinks/i);
});

test("prepare-document-runtime scripts wire pruner and persist pruned manifest marker", async () => {
  const macScript = await fs.readFile(path.resolve("scripts/prepare-document-runtime.mjs"), "utf8");
  const winScript = await fs.readFile(path.resolve("scripts/prepare-document-runtime-win.mjs"), "utf8");
  assert.match(macScript, /pruneLibreOfficeMac/);
  assert.match(macScript, /LIBREOFFICE_PRUNE_VERSION/);
  assert.match(macScript, /pruned:\s*true/);
  assert.match(winScript, /pruneLibreOfficeWin/);
  assert.match(winScript, /LIBREOFFICE_PRUNE_VERSION/);
  assert.match(winScript, /pruned:\s*true/);
});

const sourceMacApp = [
  process.env.CLAUDEX_SOURCE_LIBREOFFICE_APP,
  path.resolve("build/document-runtime/LibreOffice.app"),
].find((candidate): candidate is string =>
  Boolean(candidate && existsSync(path.join(candidate, "Contents/MacOS/soffice"))),
);

test(
  "real macOS pruned + re-signed LibreOffice.app passes all headless conversions and stays sealed",
  { skip: process.platform !== "darwin" || !sourceMacApp },
  async (t) => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "claudex-lo-prune-smoke-"));
    t.after(() => fs.rm(tmp, { recursive: true, force: true }));

    const runtimeDir = path.join(tmp, "document-runtime");
    const appPath = path.join(runtimeDir, "LibreOffice.app");
    await fs.mkdir(runtimeDir, { recursive: true });
    // Copy without mutating the source LibreOffice.app
    await exec("/bin/cp", ["-R", sourceMacApp!, appPath], { timeout: 60_000 });

    const stats = await pruneLibreOfficeMac(appPath);
    assert.ok(
      stats.afterBytes < 500 * 1024 * 1024,
      `expected pruned macOS app < 500 MiB, got ${(stats.afterBytes / 1048576).toFixed(2)} MiB`,
    );
    assert.equal(existsSync(path.join(appPath, "Contents/Frameworks/LibreOfficePython.framework")), false);
    assert.equal(existsSync(path.join(appPath, "Contents/Resources/help")), false);
    assert.equal(existsSync(path.join(appPath, "Contents/Resources/extensions")), false);
    assert.deepEqual(await findBrokenSymlinks(appPath), []);

    // Re-sign inside-out (uses Developer ID Hardened Runtime if CLAUDEX_TEST_MAC_SIGNING_IDENTITY is set,
    // otherwise ad-hoc "-" so CI without signing certs still exercises full inside-out sealing + verify).
    const identity = process.env.CLAUDEX_TEST_MAC_SIGNING_IDENTITY || "-";
    const signResult = signPrunedLibreOffice(appPath, { identity });
    assert.equal(signResult.verified, true);
    assert.ok(signResult.signedBinaries > 100);

    // Prepare real binary DOC, ODT, XLS fixtures using the pruned+signed soffice
    const fixturesDir = path.join(tmp, "fixtures");
    await fs.mkdir(fixturesDir, { recursive: true });
    const docx = await knowledgeDocx("Pruned LibreOffice Report 报告");
    const pptx = await samplePptx();
    const xlsx = await sampleWorkbook();
    const rtf = Buffer.from(String.raw`{\rtf1\ansi RTF introduction\par Last \u27573?}`);
    await fs.writeFile(path.join(fixturesDir, "sample.docx"), docx);
    await fs.writeFile(path.join(fixturesDir, "sample.pptx"), pptx);
    await fs.writeFile(path.join(fixturesDir, "sample.xlsx"), xlsx);
    await fs.writeFile(path.join(fixturesDir, "sample.rtf"), rtf);

    const soffice = path.join(appPath, "Contents/MacOS/soffice");
    const genProfile = path.join(tmp, "gen-profile");
    for (const [outFmt, srcName] of [
      ["doc:MS Word 97", "sample.rtf"],
      ["odt", "sample.rtf"],
      ["xls:MS Excel 97", "sample.xlsx"],
    ]) {
      await exec(
        soffice,
        [
          "-env:UserInstallation=" + pathToFileURL(genProfile).href,
          "--headless",
          "--nologo",
          "--nodefault",
          "--norestore",
          "--convert-to",
          outFmt,
          "--outdir",
          fixturesDir,
          path.join(fixturesDir, srcName),
        ],
        { timeout: 45_000 },
      );
    }

    const signal = new AbortController().signal;

    // 1. All Claudex office-conversion.ts preview + legacy import paths
    const docxPdf = await convertOfficeDocument({
      runtime: runtimeDir,
      data: docx,
      extension: "docx",
      output: "pdf",
      signal,
    });
    assert.equal(docxPdf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.match(
      await extractKnowledgeDocument({
        data: docxPdf,
        name: "preview.pdf",
        mediaType: "application/pdf",
        signal,
      }),
      /Pruned LibreOffice Report 报告/,
    );

    const pptxPdf = await convertOfficeDocument({
      runtime: runtimeDir,
      data: pptx,
      extension: "pptx",
      output: "pdf",
      signal,
    });
    assert.equal(pptxPdf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.match(
      await extractKnowledgeDocument({
        data: pptxPdf,
        name: "slides.pdf",
        mediaType: "application/pdf",
        signal,
      }),
      /Pruned Slide Preview 幻灯片/,
    );

    for (const ext of ["doc", "rtf", "odt"] as const) {
      const text = await extractKnowledgeDocument({
        data: await fs.readFile(path.join(fixturesDir, `sample.${ext}`)),
        name: `sample.${ext}`,
        mediaType: "application/octet-stream",
        runtime: runtimeDir,
        signal,
      });
      assert.equal(text, "RTF introduction\n\nLast 段", `failed legacy ${ext} -> docx`);
    }

    const xlsText = await extractKnowledgeDocument({
      data: await fs.readFile(path.join(fixturesDir, "sample.xls")),
      name: "sample.xls",
      mediaType: "application/octet-stream",
      runtime: runtimeDir,
      signal,
    });
    assert.equal(xlsText, "## Sheet: First\n华东\n\n## Sheet: Second\n华南");

    // 2. Additional headless conversions (xlsx -> pdf, docx -> html, docx -> png)
    const extraOut = path.join(tmp, "extra-out");
    await fs.mkdir(extraOut, { recursive: true });
    for (const [srcName, outFmt, expectedMagic] of [
      ["sample.xlsx", "pdf", Buffer.from("%PDF-")],
      ["sample.docx", "png", Buffer.from([0x89, 0x50, 0x4e, 0x47])],
      ["sample.docx", "html", Buffer.from("<")],
    ] as const) {
      await exec(
        soffice,
        [
          "-env:UserInstallation=" + pathToFileURL(path.join(tmp, `p-${outFmt}`)).href,
          "--headless",
          "--nologo",
          "--nodefault",
          "--norestore",
          "--convert-to",
          outFmt,
          "--outdir",
          extraOut,
          path.join(fixturesDir, srcName),
        ],
        { timeout: 45_000 },
      );
      const outBytes = await fs.readFile(path.join(extraOut, `sample.${outFmt}`));
      assert.ok(outBytes.length > 0, `expected non-empty sample.${outFmt}`);
      if (outFmt === "html") {
        assert.match(outBytes.toString("utf8").toLowerCase(), /<html/);
      } else {
        assert.deepEqual(outBytes.subarray(0, expectedMagic.length), expectedMagic);
      }
    }

    // 3. Verify ZERO __pycache__/.pyc created and bundle signature stays valid after runtime execution
    const walkPycache = async (dir: string): Promise<string[]> => {
      const found: string[] = [];
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "__pycache__") found.push(full);
          else found.push(...(await walkPycache(full)));
        } else if (entry.name.endsWith(".pyc") || entry.name.endsWith(".pyo")) {
          found.push(full);
        }
      }
      return found;
    };
    assert.deepEqual(await walkPycache(appPath), []);

    await exec("/usr/bin/codesign", ["--verify", "--deep", "--strict", appPath], {
      timeout: 30_000,
    });
  },
);

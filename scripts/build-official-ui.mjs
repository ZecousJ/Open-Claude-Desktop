/**
 * Assembles build/official-ui/ (and build/official-usercontent/) directly from
 * unpacked Official Claude Desktop 18.35363.2 (ion-dist/ + app/.vite/).
 *
 * Usage:
 *   node scripts/build-official-ui.mjs [--pack-asar]
 *
 * Environment:
 *   CLAUDEX_OFFICIAL_18_ROOT: unpacked 18.35363.2 root containing ion-dist/ and app/
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createPackage } from "@electron/asar";
import { installOfficialUi } from "./official-ui-install.mjs";
import { installOfficialQuickAccessAddon } from "./official-quick-access-resource.mjs";
import { verifiedBootstrapDefaults } from "./official-ui-bootstrap-defaults.mjs";
import {
  assertCoreExportsBarrelZeroExtraChunks,
  generateOfficialExportsBarrel,
} from "./official-ui-resolve.mjs";
import {
  brandedDesktopShell,
  brandedFrameShellDocument,
  brandedOfficialDocument,
  brandedOfficialLogos,
  brandedQuickWindow,
  officialBrandImages,
  sanitizeBrandText,
} from "./official-ui-branding.mjs";
import { assembleOfficialLocales } from "./official-ui-locales.mjs";
import { officialUiHostChinese } from "./official-ui-zh-overrides.mjs";
import {
  applyOfficialHostWindowManager,
  verifyPackagedHostWindowManager,
} from "./official-ui-host-window-manager.mjs";
import { applyOfficialUiHostAuth } from "./official-ui-host-auth.mjs";
import { applyOfficialUiHostUsage, hostUsageAssets } from "./official-ui-host-usage.mjs";
import { buildOfficialUsageActivity } from "./official-ui-usage-activity-bundle.mjs";
import { applyOfficialUiHostSubscription } from "./official-ui-host-subscription.mjs";
import { applyOfficialUiHostApi, hostApiAssets } from "./official-ui-host-api.mjs";
import { applyHostMembership } from "./official-ui-host-membership.mjs";
import { deriveOfficialUiSessionTransferPreload } from "./official-ui-host-session-export.mjs";
import {
  applyOfficialUiHostCompletion,
  applyOfficialUiParityPostBrand,
  createAssetsChunkIndex,
  parityOwnedAssets,
} from "./official-ui-parity-pipeline.mjs";
import {
  brandedModule,
  brandedPostParityModule,
  verifyOfficialWebAssets,
} from "./official-web-assets.mjs";
import {
  buildOfficial18BuildMetadata,
  deriveDesktopBootDocument,
  extractConversationProtocol,
  extractNativeIpcContract,
  injectI18nCatalogsMeta,
  nativeHostSources18,
  resolveOfficial18Root,
  resolveSharedCachePath,
  retainedDataFiles18,
  retainedHostFiles18,
  stageOfficialUserContent,
  verifyOfficial18SourcePin,
} from "./official-ui-packaged-resources.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Bind all cwd-relative inputs and outputs to this script's own project.
const buildProjectRoot = fs.realpathSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
);
const buildWorkingRoot = fs.realpathSync(process.cwd());
if (buildWorkingRoot !== buildProjectRoot) {
  throw new Error(
    "Official UI assembly refused: run from the project root containing this build script.",
  );
}

const packAsar = process.argv.includes("--pack-asar");
const hostCapabilitiesEnabled = process.env.CLAUDEX_OFFICIAL_HOST_CAPABILITIES !== "0";

const official18Root = resolveOfficial18Root(buildProjectRoot);
const pin = verifyOfficial18SourcePin(official18Root);
const ionDist = path.join(official18Root, "ion-dist");
const bootstrapDefaults = verifiedBootstrapDefaults(official18Root);

const usercontentSource = resolveSharedCachePath(buildProjectRoot, "build/official-usercontent");
if (!usercontentSource || !fs.existsSync(path.join(usercontentSource, "manifest.json"))) {
  throw new Error(
    "Retained official-usercontent renderer is missing (checked build/official-usercontent and primary repo cache).",
  );
}

const buildRoot = path.resolve(buildProjectRoot, "build");
fs.mkdirSync(buildRoot, { recursive: true });
const stage = fs.mkdtempSync(path.join(buildRoot, ".official-ui-assembly-"));
const out = path.join(stage, "official-ui");
const userContent = path.join(stage, "official-usercontent");

function copyTree(from, to, skip = () => false) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const rel = path.relative(from, src).split(path.sep).join("/");
    if (skip(rel, entry)) continue;
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyTree(src, dest, skip);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dest);
    } else {
      throw new Error(`Unsupported source entry: ${src}`);
    }
  }
}

try {
  // 1. Stage official-usercontent + MCP Apps sandbox.
  stageOfficialUserContent(usercontentSource, userContent);
  fs.copyFileSync(
    path.join(buildProjectRoot, "electron/official-ui/assets/mcp_apps.html"),
    path.join(userContent, "mcp_apps.html"),
  );

  // 2. Stage ion-dist directly into ui/ (skipping .map files and i18n, which assembleOfficialLocales owns).
  const uiOut = path.join(out, "ui");
  copyTree(
    ionDist,
    uiOut,
    (rel, entry) => (entry.isFile() && rel.endsWith(".map")) || rel === "i18n",
  );

  // Layer cached static images beneath ion-dist/images, then apply Claudex brand icons.
  const imageCache = resolveSharedCachePath(buildProjectRoot, "build/official-static-assets/images");
  if (imageCache) {
    const uiImages = path.join(uiOut, "images");
    fs.mkdirSync(uiImages, { recursive: true });
    const fillMissing = (from, to) => {
      for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const src = path.join(from, entry.name);
        const dest = path.join(to, entry.name);
        if (entry.isDirectory()) {
          fs.mkdirSync(dest, { recursive: true });
          fillMissing(src, dest);
        } else if (entry.isFile() && !fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
        }
      }
    };
    fillMissing(imageCache, uiImages);
  }
  for (const [file, brandSrc] of Object.entries(officialBrandImages)) {
    const dest = path.join(uiOut, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(buildProjectRoot, brandSrc), dest);
  }

  const modulesDir = path.join(uiOut, "assets", "v1");
  const barrel = generateOfficialExportsBarrel(modulesDir);
  assertCoreExportsBarrelZeroExtraChunks(modulesDir, barrel);
  for (const [barrelFile, barrelCode] of Object.entries(barrel.barrels)) {
    fs.writeFileSync(path.join(modulesDir, barrelFile), barrelCode);
  }

  // 4. Stage host preloads, window-manager, retained helpers, and desktop window renderers.
  const hostOut = path.join(out, "host");
  fs.mkdirSync(hostOut, { recursive: true });
  for (const [destName, srcRel] of Object.entries(nativeHostSources18)) {
    const srcPath = path.join(official18Root, srcRel);
    const destPath = path.join(hostOut, destName);
    if (destName === "official-preload.cjs" && hostCapabilitiesEnabled) {
      fs.writeFileSync(
        destPath,
        deriveOfficialUiSessionTransferPreload(fs.readFileSync(srcPath, "utf8")),
      );
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
  fs.copyFileSync(
    path.join(official18Root, "app/.vite/build/index.chunk-CXLdTMNZ.js"),
    path.join(hostOut, "window-manager.cjs"),
  );
  for (const name of retainedHostFiles18) {
    const src = resolveSharedCachePath(buildProjectRoot, `build/official-ui/host/${name}`);
    if (!src) throw new Error(`Retained host helper missing: ${name}`);
    fs.copyFileSync(src, path.join(hostOut, name));
  }
  fs.writeFileSync(path.join(hostOut, "package.json"), '{"type":"commonjs"}\n');
  fs.copyFileSync(
    path.join(buildProjectRoot, "electron/official-ui/page-shim.cjs"),
    path.join(hostOut, "claudex-shim.cjs"),
  );
  const hostWindowManager = hostCapabilitiesEnabled
    ? applyOfficialHostWindowManager(hostOut)
    : null;

  // Main window renderer.
  const mainWindowOut = path.join(out, "main-window");
  copyTree(path.join(official18Root, "app/.vite/renderer/main_window"), mainWindowOut);
  const mainAssetsDir = path.join(mainWindowOut, "assets");
  const mainShellName = fs
    .readdirSync(mainAssetsDir)
    .find((name) => /^MainWindowPage-[^/]+\.js$/.test(name));
  if (!mainShellName) throw new Error("MainWindowPage chunk not found in app/.vite/renderer/main_window/assets.");
  const mainShellPath = path.join(mainAssetsDir, mainShellName);
  fs.writeFileSync(mainShellPath, brandedDesktopShell(fs.readFileSync(mainShellPath, "utf8")));

  // Quick window renderer.
  const quickWindowOut = path.join(out, "quick-window");
  copyTree(path.join(official18Root, "app/.vite/renderer/quick_window"), quickWindowOut);
  const quickWindowHtml = path.join(quickWindowOut, "quick-window.html");
  fs.writeFileSync(quickWindowHtml, brandedQuickWindow(fs.readFileSync(quickWindowHtml, "utf8")));
  installOfficialQuickAccessAddon(out, process.env.CLAUDEX_OFFICIAL_QUICK_ACCESS_ADDON);

  // 5. Generate data/*.json contracts & metadata.
  const dataOut = path.join(out, "data");
  fs.mkdirSync(dataOut, { recursive: true });
  const buildMeta = buildOfficial18BuildMetadata(official18Root, pin);
  fs.writeFileSync(path.join(dataOut, "build.json"), JSON.stringify(buildMeta, null, 2) + "\n");

  const ipcContract = extractNativeIpcContract(official18Root);
  fs.writeFileSync(
    path.join(dataOut, "native-ipc-contract.json"),
    JSON.stringify(ipcContract, null, 2) + "\n",
  );

  const retainedProto = resolveSharedCachePath(
    buildProjectRoot,
    "build/official-ui/data/conversation-protocol.json",
  );
  const convProtocol = extractConversationProtocol(official18Root, retainedProto);
  fs.writeFileSync(
    path.join(dataOut, "conversation-protocol.json"),
    JSON.stringify(convProtocol) + "\n",
  );

  for (const name of retainedDataFiles18) {
    const src = resolveSharedCachePath(buildProjectRoot, `build/official-ui/data/${name}`);
    if (!src) throw new Error(`Retained data file missing: ${name}`);
    fs.copyFileSync(src, path.join(dataOut, name));
  }
  fs.writeFileSync(path.join(dataOut, "bootstrap-defaults.json"), bootstrapDefaults);
  for (const overlayName of [
    "gated-messages-zh-Hans.json",
    "gated-messages-en-US.json",
    "server-localizations-zh-Hans.json",
    "server-localizations-en-US.json",
  ]) {
    const src = path.join(buildProjectRoot, "vendor/official-locales/18.35363.2", overlayName);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing gated locale overlay: ${src}`);
    }
    fs.copyFileSync(src, path.join(dataOut, overlayName));
  }

  // 6. Assemble locales (11 official + synthesized zh-Hans; ZERO ui/i18n/s/!).
  assembleOfficialLocales(official18Root, out);
  const i18nDir = path.join(uiOut, "i18n");
  const walkJson = (dir) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((entry) =>
        entry.isDirectory()
          ? walkJson(path.join(dir, entry.name))
          : entry.name.endsWith(".json")
            ? [path.join(dir, entry.name)]
            : [],
      );

  let renamedCatalogStrings = 0;
  for (const file of walkJson(i18nDir)) {
    const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
    if (file === path.join(i18nDir, "zh-Hans.json")) {
      Object.assign(catalog, officialUiHostChinese);
    }
    const visit = (value) => {
      if (typeof value === "string") {
        const next = sanitizeBrandText(value);
        if (next !== value) renamedCatalogStrings += 1;
        return next;
      }
      if (Array.isArray(value)) return value.map(visit);
      if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)]));
      }
      return value;
    };
    fs.writeFileSync(file, JSON.stringify(visit(catalog)) + "\n");
  }

  // 7. Apply Foundation + Slice D/E Host Transforms in deterministic single-pass order:
  //    hostAuth -> hostCompletion (pre-brand) -> branding (logos + literals) ->
  //    hostUsage (+ minimal activity bundle) -> hostSubscription -> hostApi ->
  //    hostMembership -> 56 Slice D+E parity transforms -> owned helper assets.
  const hostAuth = hostCapabilitiesEnabled ? applyOfficialUiHostAuth(modulesDir) : null;

  const assetsIndex = createAssetsChunkIndex(modulesDir, {
    exclude: new Set(Object.keys(barrel.barrels)),
  });

  const hostCompletion = hostCapabilitiesEnabled
    ? applyOfficialUiHostCompletion(assetsIndex)
    : null;

  let renamedFiles = 0;
  for (const [name, originalText] of assetsIndex.entries()) {
    const nextText = brandedModule(brandedOfficialLogos(name, originalText));
    if (nextText !== originalText) {
      assetsIndex.set(name, nextText);
      renamedFiles += 1;
    }
  }
  assetsIndex.flushToDir(modulesDir);
  console.log(
    `product name: ${renamedCatalogStrings} catalog strings renamed, ${renamedFiles} modules branded`,
  );

  const hostUsage = hostCapabilitiesEnabled ? applyOfficialUiHostUsage(modulesDir) : null;
  if (hostUsage) {
    hostUsage.activityBundle = await buildOfficialUsageActivity(modulesDir, buildProjectRoot);
    hostUsage.ownedFiles = hostUsageAssets.map(([file, source]) => {
      const bytes = fs.readFileSync(path.resolve(buildProjectRoot, source));
      fs.writeFileSync(path.join(uiOut, file), bytes);
      return { file, source, sha256: sha(bytes) };
    });
  }

  const hostSubscription = hostCapabilitiesEnabled
    ? applyOfficialUiHostSubscription(modulesDir)
    : null;

  const hostApi = hostCapabilitiesEnabled ? applyOfficialUiHostApi(modulesDir) : null;
  if (hostApi) {
    hostApi.ownedFiles = hostApiAssets.map(([file, source]) => {
      const bytes = fs.readFileSync(path.resolve(buildProjectRoot, source));
      fs.writeFileSync(path.join(uiOut, file), bytes);
      return { file, source, sha256: sha(bytes) };
    });
  }

  const hostMembership = hostSubscription ? applyHostMembership(modulesDir) : null;

  // Sync foundation-modified modules back into the in-memory ChunkIndex before Slice D+E.
  if (hostCapabilitiesEnabled) {
    const foundationModified = new Set([
      ...(hostUsage?.modules ?? []).map((m) => m.file),
      ...(hostSubscription?.modules ?? []).map((m) => m.file),
      ...(hostApi?.modules ?? []).map((m) => m.file),
    ]);
    for (const name of fs.readdirSync(modulesDir)) {
      if (!name.endsWith(".js") || !assetsIndex.has(name)) continue;
      if (foundationModified.has(name) || hostMembership) {
        const disk = fs.readFileSync(path.join(modulesDir, name), "utf8");
        if (disk !== assetsIndex.get(name)) assetsIndex.map.set(name, disk);
      }
    }
  }

  const hostParity = hostCapabilitiesEnabled
    ? applyOfficialUiParityPostBrand(assetsIndex)
    : null;
  const retiredSet = new Set(hostParity?.retiredFiles ?? []);
  let postParityBrandedFiles = 0;
  for (const [name, currentText] of assetsIndex.entries()) {
    if (retiredSet.has(name)) continue;
    const nextText = brandedPostParityModule(currentText);
    if (nextText !== currentText) {
      assetsIndex.set(name, nextText);
      postParityBrandedFiles += 1;
    }
  }
  if (hostParity) {
    assetsIndex.flushToDir(modulesDir, hostParity.retiredFiles);
    hostParity.completion = hostCompletion;
    hostParity.ownedFiles = parityOwnedAssets.map(([file, source]) => {
      const bytes = fs.readFileSync(path.resolve(buildProjectRoot, source));
      fs.writeFileSync(path.join(uiOut, file), bytes);
      return { file, source, sha256: sha(bytes) };
    });
  } else if (postParityBrandedFiles > 0) {
    assetsIndex.flushToDir(modulesDir);
  }
  if (postParityBrandedFiles > 0) {
    console.log(`post-parity branding: ${postParityBrandedFiles} modules sanitized`);
  }

  // 8. Brand ui/index.html, inject <meta name="i18n-catalogs" ... data-i18n-cut="">, brand ui/frame-shell.html, and derive main-window/view.html.
  const indexFile = path.join(uiOut, "index.html");
  const brandedIndexHtml = injectI18nCatalogsMeta(
    brandedOfficialDocument(fs.readFileSync(indexFile, "utf8")),
    i18nDir,
  );
  fs.writeFileSync(indexFile, brandedIndexHtml);
  const frameShellFile = path.join(uiOut, "frame-shell.html");
  const frameShellZhFile = path.join(i18nDir, "frame-shell", "zh-Hans.json");
  const frameShellZhVersion = fs.existsSync(frameShellZhFile)
    ? sha(fs.readFileSync(frameShellZhFile)).slice(0, 8)
    : "";
  fs.writeFileSync(
    frameShellFile,
    brandedFrameShellDocument(fs.readFileSync(frameShellFile, "utf8"), frameShellZhVersion),
  );
  fs.writeFileSync(
    path.join(mainWindowOut, "view.html"),
    deriveDesktopBootDocument(brandedIndexHtml),
  );

  // 9. Write manifest.json & run full verification gate before atomic swap.
  fs.writeFileSync(
    path.join(out, "manifest.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: official18Root,
        version: pin.version,
        buildId: buildMeta.buildId,
        entry: buildMeta.entry,
        bootstrapDefaults: true,
        hostAuth,
        hostUsage,
        hostSubscription,
        hostMembership,
        hostApi,
        hostParity,
        hostSessionTransfer: hostCapabilitiesEnabled,
        hostWindowManager,
      },
      null,
      2,
    ) + "\n",
  );

  verifyPackagedHostWindowManager(out);
  verifyOfficialWebAssets(buildProjectRoot, {
    officialUi: out,
    userContent,
    official18Root,
  });

  const publishedFiles = fs.readdirSync(modulesDir).length;
  installOfficialUi(stage, buildRoot);
  for (const name of ["official-ui", "official-usercontent"]) {
    fs.rmSync(path.join(stage, "previous-" + name), { recursive: true, force: true });
    fs.rmSync(path.join(buildRoot, `${name}.asar`), { force: true });
  }
  console.log(
    `official-ui assembled: version ${pin.version} (${buildMeta.buildId}), ${publishedFiles} assets/v1 files, ${ipcContract.invokes.length} IPC invokes, ${convProtocol.length} protos`,
  );

  if (packAsar) {
    for (const name of ["official-ui", "official-usercontent"]) {
      const srcDir = path.join(buildRoot, name);
      const tmpAsar = path.join(buildRoot, `.${name}.asar.tmp`);
      const finalAsar = path.join(buildRoot, `${name}.asar`);
      await createPackage(srcDir, tmpAsar);
      fs.renameSync(tmpAsar, finalAsar);
      const sizeMiB = (fs.statSync(finalAsar).size / (1024 * 1024)).toFixed(2);
      console.log(`packed ${path.relative(buildProjectRoot, finalAsar)}: ${sizeMiB} MiB`);
    }
  }
} finally {
  if (
    fs.existsSync(stage) &&
    !fs.readdirSync(stage).some((name) => name.startsWith("previous-"))
  ) {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

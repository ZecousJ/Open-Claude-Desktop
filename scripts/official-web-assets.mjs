/** Offline integrity gate for Official UI 18.35363.2 (Desktop & Web). No capture/download path exists here. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import {
  brandedFrameShellDocument,
  brandedOfficialDocument,
  brandedOfficialLogos,
  officialBrandImages,
  sanitizeBrandText,
} from "./official-ui-branding.mjs";
import {
  assertCoreExportsBarrelZeroExtraChunks,
  generateOfficialExportsBarrel,
} from "./official-ui-resolve.mjs";
import {
  deriveOfficialHostWindowManager,
  hostWindowManagerOriginalHash,
  hostWindowManagerRevision,
  hostWindowManagerRules,
  hostWindowManagerSource,
} from "./official-ui-host-window-manager.mjs";
import {
  deriveOfficialUiHostAuthModule,
  hostAuthRevision,
} from "./official-ui-host-auth.mjs";
import {
  deriveOfficialUiHostUsageModule,
  hostUsageAssets,
  hostUsageRevision,
} from "./official-ui-host-usage.mjs";
import {
  deriveOfficialUiHostSubscriptionModule,
  hostSubscriptionRevision,
} from "./official-ui-host-subscription.mjs";
import {
  deriveOfficialUiHostApiModule,
  hostApiAssets,
  hostApiRevision,
} from "./official-ui-host-api.mjs";
import {
  deriveHostMembership,
  membershipRevision,
} from "./official-ui-host-membership.mjs";
import { assertReviewedMembershipSurface } from "./official-ui-membership-audit.mjs";
import {
  applyOfficialUiHostCompletion,
  applyOfficialUiParityPostBrand,
  createAssetsChunkIndex,
  parityOwnedAssets,
  parityPipelineRevision,
  verifyStaticNamedImports,
} from "./official-ui-parity-pipeline.mjs";
import {
  injectI18nCatalogsMeta,
  loadOfficial18SourcePin,
  resolveOfficial18Root,
  verifyOfficial18SourcePin,
  verifyPackagedOfficialResources,
} from "./official-ui-packaged-resources.mjs";

const pin = loadOfficial18SourcePin();
export const pinnedOfficial18BuildId = pin.buildId;
export const pinnedOfficialArchive = pin.assetsV1.catalogSha256;

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

const renames = [
  [/\bclaude\.ai\b/g, "Claudex"],
  [/\bAnthropic\b/g, "Claudex"],
  [/\bClaude\b/g, "Claudex"],
];

export function brandedModule(text) {
  if (!text.includes("defaultMessage:") && !/"Claude(?: Code| Nest)?"/.test(text)) {
    return text;
  }
  return text
    .replace(
      /(defaultMessage:\s*)("(?:[^"\\\n]|\\.)*")/g,
      (_, prefix, quoted) => {
        let value = JSON.parse(quoted);
        for (const [pattern, replacement] of renames)
          value = value.replace(pattern, replacement);
        return prefix + JSON.stringify(value);
      },
    )
    .replace(
      /(?<!id:\s*)"Claude( Code| Nest)?"/g,
      (_, suffix) => `"Claudex${suffix ?? ""}"`,
    );
}

const extraUiLiteralPattern =
  /(?<![\w$"])((?:defaultMessage|title|label|description|summary|text|alt|placeholder|children):\s*)("(?:[^"\\\n]|\\.)*")/g;

const vendorHrefPattern =
  /(?<![\w$"])((?:[A-Za-z0-9_$]*[Hh]ref|docsUrl):\s*")((?:https?:\/\/)?(?:[\w-]+\.)*(?:claude\.com|claude\.ai|anthropic\.com)(?:\/[^"\\\n]*)?)(")/gi;

function rewriteVendorHref(rawUrl) {
  let target;
  try {
    target = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  } catch {
    return "https://claudex.zecous.cn/help/support";
  }
  const host = target.hostname.toLowerCase();
  const pathname = target.pathname.replace(/\/+$/, "") || "/";
  if ((host === "code.claude.com" || host === "platform.claude.com") && (pathname === "/docs" || pathname.startsWith("/docs/"))) {
    return host === "code.claude.com" && /\/security(?:\/|$)/i.test(pathname)
      ? "https://claudex.zecous.cn/help/code-security"
      : "https://claudex.zecous.cn/help/developer-docs";
  }
  if (/^privacy\.(?:anthropic|claude)\.com$/.test(host)) return "https://claudex.zecous.cn/help/usage-policy";
  if (pathname === "/legal" || pathname.startsWith("/legal/")) {
    if (/^\/legal\/(?:aup|privacy)(?:\/|$)/i.test(pathname)) return "https://claudex.zecous.cn/help/usage-policy";
    if (/terms/i.test(pathname)) return "https://claudex.zecous.cn/legal/terms";
    return "https://claudex.zecous.cn/help/usage-policy";
  }
  if ((host === "claude.ai" || host === "claude.com" || host === "www.claude.com") && pathname === "/download") {
    return "https://claudex.zecous.cn/downloads";
  }
  if (/cowork-safely/i.test(pathname)) return "https://claudex.zecous.cn/help/cowork-safety";
  if (/using-claude-in-chrome-safely/i.test(pathname)) return "https://claudex.zecous.cn/help/browser-safety";
  if (/personalization/i.test(pathname)) return "https://claudex.zecous.cn/help/personalization";
  if (/directory-terms/i.test(pathname)) return "https://claudex.zecous.cn/help/directory-terms";
  if (/directory-policy/i.test(pathname)) return "https://claudex.zecous.cn/help/connector-review";
  if (/usage-and-length-limits|usage-limit-best-practices/i.test(pathname)) return "https://claudex.zecous.cn/help/usage-policy";
  if (/^(?:support|status|docs)\./.test(host) || pathname === "/help" || pathname.startsWith("/help/") || pathname === "/support") {
    return "https://claudex.zecous.cn/help/support";
  }
  return "https://claudex.zecous.cn";
}

export function brandedPostParityModule(text) {
  if (!/claude(?![xX])|anthropic/i.test(text)) return text;
  return text
    .replace(extraUiLiteralPattern, (full, prefix, quoted) => {
      if (!/claude(?![xX])|anthropic/i.test(quoted)) return full;
      try {
        const value = JSON.parse(quoted);
        const next = sanitizeBrandText(value);
        return next === value ? full : prefix + JSON.stringify(next);
      } catch {
        const inner = quoted.slice(1, -1);
        const next = sanitizeBrandText(inner);
        return next === inner ? full : `${prefix}"${next}"`;
      }
    })
    .replace(vendorHrefPattern, (_full, prefix, url, suffix) => `${prefix}${rewriteVendorHref(url)}${suffix}`)
    .replaceAll("https://claude.ai/download?open_in_browser=1", "https://claudex.zecous.cn/downloads")
    .replaceAll("https://claude.ai/download", "https://claudex.zecous.cn/downloads")
    .replace(
      /(?<!id:\s*)"Claude( Code| Nest| Doc| Tag| Light| Dark| Duet| Desktop| Security| Design| Cowork| Projects)?"/g,
      (_, suffix) => `"Claudex${suffix ?? ""}"`,
    )
    .replace(
      '(ge&&Eo(ge)===null?ge:void 0)??"claude"',
      '(ge&&Eo(ge)===null?ge:void 0)??"claudex"',
    )
    .replace('let t=e===""?"claude":e;', 'let t=e===""?"claudex":e;')
    // Sanitize user-visible template-literal & prose brand strings.
    .replaceAll("Claude can help with many things, but finding this page isn", "Claudex can help with many things, but finding this page isn")
    .replaceAll("Org members can let Claude approve its own actions. Claude pauses for anything that looks unsafe, but can make mistakes.", "Org members can let Claudex approve its own actions. Claudex pauses for anything that looks unsafe, but can make mistakes.")
    .replaceAll("blocking part of Claude.", "blocking part of Claudex.")
    .replaceAll("Claude artifact", "Claudex artifact")
    .replaceAll("Written by Claude,", "Written by Claudex,")
    .replaceAll('"@Claude "', '"@Claudex "')
    .replaceAll("Claude in Chrome", "Claudex in Chrome")
    .replaceAll("unassign them from Claude in your", "unassign them from Claudex in your")
    .replaceAll("Claude Desktop release", "Claudex Desktop release")
    .replaceAll("Claude Code settings", "Claudex Code settings")
    .replaceAll("Claude Code managed settings", "Claudex Code managed settings")
    .replaceAll("Claude Code's ", "Claudex Code's ")
    .replaceAll("Claude.ai sign-in", "Claudex sign-in")
    .replaceAll("Claude API account", "Claudex API account")
    .replaceAll("Anthropic-held", "Claudex-held")
    .replaceAll("managed by Anthropic", "managed by Claudex")
    .replaceAll("until Anthropic holds", "until Claudex holds")
    .replaceAll("needs Anthropic\\u2019s approval", "needs Claudex\\u2019s approval")
    .replaceAll("an Anthropic model", "a Claudex model")
    .replaceAll("contact with Anthropic,", "contact with Claudex,")
    .replaceAll("My preferences for how Claude responds:", "My preferences for how Claudex responds:")
    .replaceAll("for Claude Code on claude.ai", "for Claudex Code")
    .replaceAll("so Claude can't use widgets' tools", "so Claudex can't use widgets' tools")
    .replaceAll("one of Anthropic's ", "one of Claudex's ")
    .replaceAll("Fixed Claude Setup", "Fixed Claudex Setup")
    .replaceAll("Changed Claude on Windows", "Changed Claudex on Windows")
    .replaceAll("Claude could not start", "Claudex could not start")
    .replaceAll("in Claude Code'", "in Claudex Code'")
    .replaceAll("with Claude Code'", "with Claudex Code'")
    .replaceAll("'Fixed Claude Code ", "'Fixed Claudex Code ")
    .replaceAll("'Claude Code ", "'Claudex Code ")
    .replaceAll('e==="code"?`Claude ${YN}`:"Claudex"', 'e==="code"?`Claudex ${YN}`:"Claudex"')
    .replaceAll("We\\u2019re hiring! https://anthropic.com/careers", "Claudex by ZecousAI https://claudex.zecous.cn");
}

export function verifyOfficialWebAssets(root = process.cwd(), options = {}) {
  const assembled = options.officialUi ?? path.join(root, "build/official-ui");
  const official18Root = options.official18Root ?? resolveOfficial18Root(root);
  const currentPin = verifyOfficial18SourcePin(official18Root);

  verifyPackagedOfficialResources(root, official18Root, { ...options, pin: currentPin });

  const meta = JSON.parse(fs.readFileSync(path.join(assembled, "manifest.json"), "utf8"));
  if (meta.buildId !== currentPin.buildId || meta.entry !== currentPin.entry) {
    throw new Error(
      `Unexpected official frontend build: got ${meta.buildId} (${meta.entry}), expected ${currentPin.buildId} (${currentPin.entry}).`,
    );
  }

  // Verify window-manager.cjs derivation against 18.35363.2 source.
  const wmSourcePath = path.join(official18Root, hostWindowManagerSource);
  const wmSource = fs.readFileSync(wmSourcePath);
  if (sha(wmSource) !== hostWindowManagerOriginalHash) {
    throw new Error("Pinned native window-manager source mismatch.");
  }
  const wmFile = path.join(assembled, "host/window-manager.cjs");
  if (fs.lstatSync(wmFile).isSymbolicLink()) {
    throw new Error("Native window-manager cannot be a symlink.");
  }
  const wmExpected = meta.hostWindowManager
    ? Buffer.from(deriveOfficialHostWindowManager(wmSource.toString("utf8")))
    : wmSource;
  if (!fs.readFileSync(wmFile).equals(wmExpected)) {
    throw new Error("Native window-manager differs from exact approved derivation.");
  }
  if (
    meta.hostWindowManager &&
    JSON.stringify(meta.hostWindowManager) !==
      JSON.stringify({
        revision: hostWindowManagerRevision,
        source: hostWindowManagerSource,
        originalSha256: hostWindowManagerOriginalHash,
        outputSha256: sha(wmExpected),
        rules: hostWindowManagerRules.map((row) => row[0]),
      })
  ) {
    throw new Error("Native window-manager manifest mismatch.");
  }

  // Validate transform revisions.
  if (meta.hostAuth != null && meta.hostAuth.revision !== hostAuthRevision) {
    throw new Error("Unknown host auth transform revision.");
  }
  if (meta.hostUsage != null && meta.hostUsage.revision !== hostUsageRevision) {
    throw new Error("Unknown host usage transform revision.");
  }
  if (meta.hostSubscription != null && meta.hostSubscription.revision !== hostSubscriptionRevision) {
    throw new Error("Unknown subscription presentation derivation.");
  }
  if (meta.hostApi != null && meta.hostApi.revision !== hostApiRevision) {
    throw new Error("Unknown API management derivation.");
  }
  if ((meta.hostMembership ?? null) !== (meta.hostSubscription ? membershipRevision : null)) {
    throw new Error("Unexpected host membership presentation revision.");
  }
  if (meta.hostParity != null && meta.hostParity.revision !== parityPipelineRevision) {
    throw new Error("Unknown host parity pipeline revision.");
  }

  // Verify owned host assets.
  const serviceAssets = meta.hostApi
    ? hostApiAssets.map(([file, source]) => ({
        file,
        source,
        sha256: sha(fs.readFileSync(path.join(root, source))),
      }))
    : [];
  if (meta.hostApi && JSON.stringify(meta.hostApi.ownedFiles) !== JSON.stringify(serviceAssets)) {
    throw new Error("Owned service assets manifest mismatch.");
  }
  const usageAssets = meta.hostUsage
    ? hostUsageAssets.map(([file, source]) => ({
        file,
        source,
        sha256: sha(fs.readFileSync(path.join(root, source))),
      }))
    : [];
  if (meta.hostUsage && JSON.stringify(meta.hostUsage.ownedFiles) !== JSON.stringify(usageAssets)) {
    throw new Error("Owned usage assets manifest mismatch.");
  }
  const parityAssets = meta.hostParity
    ? parityOwnedAssets.map(([file, source]) => ({
        file,
        source,
        sha256: sha(fs.readFileSync(path.join(root, source))),
      }))
    : [];
  if (meta.hostParity && JSON.stringify(meta.hostParity.ownedFiles) !== JSON.stringify(parityAssets)) {
    throw new Error("Owned parity helper assets manifest mismatch.");
  }

  // Rebuild the owned Usage Activity bundle in isolation to verify zero drift.
  const expectedUsageActivity = new Map();
  if (meta.hostUsage) {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-usage-verify-"));
    try {
      const rebuilt = JSON.parse(
        execFileSync(
          process.execPath,
          [path.join(root, "scripts/official-ui-usage-activity-bundle.mjs"), temporary],
          { cwd: root, maxBuffer: 2 * 1024 * 1024, timeout: 60000 },
        ).toString(),
      );
      if (JSON.stringify(meta.hostUsage.activityBundle) !== JSON.stringify(rebuilt)) {
        throw new Error("Owned Usage Activity bundle manifest mismatch.");
      }
      for (const row of rebuilt.files) {
        expectedUsageActivity.set("assets/v1/" + row.file, row.sha256);
      }
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  }

  const ionDist = path.join(official18Root, "ion-dist");
  const ionAssetsDir = path.join(ionDist, "assets/v1");
  const barrelInfo = generateOfficialExportsBarrel(ionAssetsDir);
  assertCoreExportsBarrelZeroExtraChunks(ionAssetsDir, barrelInfo);
  const expectedBarrels = new Map(
    Object.entries(barrelInfo.barrels).map(([name, code]) => [
      "assets/v1/" + name,
      Buffer.from(code, "utf8"),
    ]),
  );

  // Single-pass in-memory replay of Foundation + Branding + Slice D/E parity transforms.
  const expectedIndex = createAssetsChunkIndex(ionAssetsDir);
  const rawSources = new Map(expectedIndex.entries());
  if (meta.hostAuth) {
    for (const [name, expectedText] of expectedIndex.entries()) {
      const next = deriveOfficialUiHostAuthModule(name, expectedText);
      if (next !== expectedText) expectedIndex.set(name, next);
    }
  }
  if (meta.hostParity) {
    applyOfficialUiHostCompletion(expectedIndex);
  }
  for (const [name, expectedText] of expectedIndex.entries()) {
    const next = brandedModule(brandedOfficialLogos(name, expectedText));
    if (next !== expectedText) expectedIndex.set(name, next);
  }
  if (meta.hostUsage) {
    for (const [name, expectedText] of expectedIndex.entries()) {
      const next = deriveOfficialUiHostUsageModule(name, expectedText);
      if (next !== expectedText) expectedIndex.set(name, next);
    }
  }
  if (meta.hostSubscription) {
    for (const [name, expectedText] of expectedIndex.entries()) {
      const next = deriveOfficialUiHostSubscriptionModule(name, expectedText);
      if (next !== expectedText) expectedIndex.set(name, next);
    }
  }
  if (meta.hostApi) {
    for (const [name, expectedText] of expectedIndex.entries()) {
      const next = deriveOfficialUiHostApiModule(name, expectedText);
      if (next !== expectedText) expectedIndex.set(name, next);
    }
  }
  if (meta.hostMembership) {
    for (const [name, expectedText] of expectedIndex.entries()) {
      const next = deriveHostMembership(name, expectedText);
      if (next !== expectedText) expectedIndex.set(name, next);
    }
  }
  const retiredFiles = new Set();
  if (meta.hostParity) {
    const replayedParity = applyOfficialUiParityPostBrand(expectedIndex);
    for (const retired of replayedParity.retiredFiles) retiredFiles.add(retired);
    if (
      JSON.stringify(meta.hostParity.retiredFiles ?? []) !==
      JSON.stringify(replayedParity.retiredFiles)
    ) {
      throw new Error("Retired parity files manifest mismatch.");
    }
  }
  for (const [name, expectedText] of expectedIndex.entries()) {
    if (retiredFiles.has(name)) continue;
    const next = brandedPostParityModule(expectedText);
    if (next !== expectedText) expectedIndex.set(name, next);
  }

  const fullAssetsMap = new Map(expectedIndex.entries());
  for (const [barrelName, barrelCode] of Object.entries(barrelInfo.barrels)) {
    fullAssetsMap.set(barrelName, barrelCode);
  }
  for (const entry of [...serviceAssets, ...usageAssets, ...parityAssets]) {
    if (entry.file.startsWith("assets/v1/") && entry.file.endsWith(".js")) {
      fullAssetsMap.set(
        path.basename(entry.file),
        fs.readFileSync(path.join(root, entry.source), "utf8"),
      );
    }
  }
  for (const rel of expectedUsageActivity.keys()) {
    if (rel.startsWith("assets/v1/") && rel.endsWith(".js")) {
      const diskPath = path.join(assembled, "ui", rel);
      if (fs.existsSync(diskPath)) {
        fullAssetsMap.set(path.basename(rel), fs.readFileSync(diskPath, "utf8"));
      }
    }
  }
  const filesToCheckImports = [
    ...Object.keys(barrelInfo.barrels),
    ...[...expectedUsageActivity.keys()]
      .filter((rel) => rel.startsWith("assets/v1/") && rel.endsWith(".js"))
      .map((rel) => path.basename(rel)),
    ...[...serviceAssets, ...usageAssets, ...parityAssets]
      .filter((entry) => entry.file.startsWith("assets/v1/") && entry.file.endsWith(".js"))
      .map((entry) => path.basename(entry.file)),
    ...[...expectedIndex.dirty].filter((name) => expectedIndex.map.has(name)),
  ];
  verifyStaticNamedImports(fullAssetsMap, filesToCheckImports);

  const staticImageManifest = JSON.parse(
    fs.readFileSync(path.join(root, "docs/official-ui-static-assets.json"), "utf8"),
  );
  const pinnedImagesByPath = new Map(
    staticImageManifest.assets.map((entry) => [entry.path.replace(/^\//, ""), entry.sha256]),
  );

  const ui = path.join(assembled, "ui");
  const files = [];

  function walk(directory) {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      if (item.isSymbolicLink()) {
        throw new Error("Symlinks are not accepted in official Web assets.");
      }
      const full = path.join(directory, item.name);
      if (item.isDirectory()) {
        walk(full);
        continue;
      }
      if (!item.isFile()) throw new Error("Unexpected asset type.");
      const relative = path.relative(ui, full).split(path.sep).join("/");
      const bytes = fs.readFileSync(full);

      if (relative === "index.html") {
        // Verified explicitly below.
        continue;
      } else if (expectedBarrels.has(relative)) {
        if (!bytes.equals(expectedBarrels.get(relative))) {
          throw new Error("Generated semantic exports barrel mismatch: " + relative);
        }
      } else if (expectedUsageActivity.has(relative)) {
        if (sha(bytes) !== expectedUsageActivity.get(relative)) {
          throw new Error("Owned Usage Activity asset mismatch: " + relative);
        }
      } else if (serviceAssets.some(({ file }) => file === relative)) {
        const entry = serviceAssets.find(({ file }) => file === relative);
        if (!bytes.equals(fs.readFileSync(path.join(root, entry.source)))) {
          throw new Error("Owned service panel source mismatch: " + relative);
        }
      } else if (usageAssets.some(({ file }) => file === relative)) {
        const entry = usageAssets.find(({ file }) => file === relative);
        if (!bytes.equals(fs.readFileSync(path.join(root, entry.source)))) {
          throw new Error("Owned usage asset source mismatch: " + relative);
        }
      } else if (parityAssets.some(({ file }) => file === relative)) {
        const entry = parityAssets.find(({ file }) => file === relative);
        if (!bytes.equals(fs.readFileSync(path.join(root, entry.source)))) {
          throw new Error("Owned parity asset source mismatch: " + relative);
        }
      } else if (relative.startsWith("assets/v1/") && relative.endsWith(".js")) {
        const name = path.basename(relative);
        if (retiredFiles.has(name)) {
          throw new Error("Retired official JS module must not be packaged: " + relative);
        }
        const rawText = rawSources.get(name);
        const expectedText = expectedIndex.get(name);
        if (rawText === undefined || expectedText === undefined) {
          throw new Error("Unpinned published JS module: " + relative);
        }
        assertReviewedMembershipSurface(meta.buildId, name, rawText, expectedText);
        if (!bytes.equals(Buffer.from(expectedText, "utf8"))) {
          throw new Error("Assembled JS module differs from exact verified derivation: " + relative);
        }
        if (expectedText !== rawText) {
          const parsed = ts.createSourceFile(
            relative,
            expectedText,
            ts.ScriptTarget.Latest,
            false,
            ts.ScriptKind.JS,
          );
          if (parsed.parseDiagnostics?.length) {
            const first = parsed.parseDiagnostics[0];
            throw new Error(
              `Transformed JS module failed syntax check: ${relative}: ${ts.flattenDiagnosticMessageText(first.messageText, " ")}`,
            );
          }
        }
      } else if (relative === "frame-shell.html") {
        const upstreamPath = path.join(ionDist, relative);
        if (!fs.existsSync(upstreamPath)) {
          throw new Error("Unpinned static asset: " + relative);
        }
        const zhCatalogPath = path.join(ui, "i18n", "frame-shell", "zh-Hans.json");
        const zhCatalogVersion = fs.existsSync(zhCatalogPath)
          ? sha(fs.readFileSync(zhCatalogPath)).slice(0, 8)
          : "";
        const expectedFrameShell = Buffer.from(
          brandedFrameShellDocument(fs.readFileSync(upstreamPath, "utf8"), zhCatalogVersion),
          "utf8",
        );
        if (!bytes.equals(expectedFrameShell)) {
          throw new Error("Official frame-shell.html differs from its source derivation.");
        }
      } else if (
        relative.startsWith("assets/") ||
        relative.startsWith("audio/") ||
        relative.startsWith("monaco-workers/") ||
        [
          "frame-connect.html",
          "frame-manage.html",
          "client-shell-v1.html",
          "custom-3p-gated-imports.json",
          "scc.json",
          "favicon.ico",
          "favicon-internal.ico",
          "favicon-staging.ico",
          "robots.txt",
          "third-party-notices.txt",
        ].includes(relative)
      ) {
        const upstreamPath = path.join(ionDist, relative);
        if (!fs.existsSync(upstreamPath)) {
          throw new Error("Unpinned static asset: " + relative);
        }
        if (!bytes.equals(fs.readFileSync(upstreamPath))) {
          throw new Error("Static asset differs from pinned 18.35363.2 source: " + relative);
        }
      } else if (relative.startsWith("images/")) {
        const brandSource = officialBrandImages[relative];
        if (brandSource) {
          if (!bytes.equals(fs.readFileSync(path.join(root, brandSource)))) {
            throw new Error("Branded image mismatch: " + relative);
          }
        } else {
          const upstreamPath = path.join(ionDist, relative);
          if (fs.existsSync(upstreamPath)) {
            if (!bytes.equals(fs.readFileSync(upstreamPath))) {
              throw new Error("Official image differs from 18.35363.2 source: " + relative);
            }
          } else {
            const pinnedHash = pinnedImagesByPath.get(relative);
            if (!pinnedHash || sha(bytes) !== pinnedHash) {
              throw new Error("Unpinned or modified cached image: " + relative);
            }
          }
        }
      } else if (relative.startsWith("i18n/")) {
        if (relative.startsWith("i18n/s/")) {
          throw new Error("Redundant i18n/s/ short-ID catalog is forbidden in 18.35363.2: " + relative);
        }
        // Valid JSON check on assembled locales.
        JSON.parse(bytes.toString("utf8"));
      } else {
        throw new Error("Unexpected asset in ui/: " + relative);
      }

      files.push({
        path: relative,
        file: full,
        bytes: bytes.length,
        sha256: sha(bytes),
      });
    }
  }

  walk(ui);
  files.sort((a, b) => a.path.localeCompare(b.path));
  for (const rel of expectedBarrels.keys()) {
    if (!files.some((f) => f.path === rel)) {
      throw new Error("Missing generated semantic exports barrel: " + rel);
    }
  }

  // Verify all required static-assets images are present with pinned hashes.
  for (const image of staticImageManifest.assets) {
    const rel = image.path.slice(1);
    const row = files.find((f) => f.path === rel);
    const brandSource = officialBrandImages[rel];
    if (
      !row ||
      (brandSource
        ? !fs.readFileSync(row.file).equals(fs.readFileSync(path.join(root, brandSource)))
        : row.sha256 !== image.sha256)
    ) {
      throw new Error("Pinned image checksum mismatch: " + image.path);
    }
  }

  // Verify ui/index.html exact derivation with data-i18n-cut="".
  const rawDocument = fs.readFileSync(path.join(ionDist, "index.html"), "utf8");
  const expectedDocument = injectI18nCatalogsMeta(
    brandedOfficialDocument(rawDocument),
    path.join(ui, "i18n"),
  );
  const assembledDocument = fs.readFileSync(path.join(ui, "index.html"), "utf8");
  if (assembledDocument !== expectedDocument) {
    throw new Error("Official host document differs from its source derivation.");
  }
  const document = assembledDocument.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  if (
    !document.includes(`data-build-id="${currentPin.buildId}"`) ||
    !document.includes('data-i18n-cut=""') ||
    /<script\b/i.test(document)
  ) {
    throw new Error("Invalid official frame document.");
  }

  return {
    entry: "/" + meta.entry,
    localeLoader: barrelInfo.chunks.localeLoader,
    document,
    files,
    manifest: {
      buildId: meta.buildId,
      version: currentPin.version,
      archiveSha256: currentPin.assetsV1.catalogSha256,
      localeLoader: barrelInfo.chunks.localeLoader,
      source: "verified 18.35363.2 ion-dist + app/.vite; exact authorized branding and host derivation",
      hostAuth: meta.hostAuth ?? null,
      hostUsage: meta.hostUsage ?? null,
      hostSubscription: meta.hostSubscription ?? null,
      hostMembership: meta.hostMembership ?? null,
      hostApi: meta.hostApi ?? null,
      hostParity: meta.hostParity ?? null,
      hostSessionTransfer: meta.hostSessionTransfer ?? false,
      hostWindowManager: meta.hostWindowManager ?? null,
      verificationScope: {
        publishedAssets:
          "18.35363.2 source pin catalog SHA + every JS/CSS/binary source hash + exact host derivations + membership audit",
        ownedHostGlue:
          "isolated reproducible minimal-i18n Usage Activity bundle + exact self-authored host panel sources + generated semantic exports barrel",
        images: "ion-dist images + pinned static image manifest SHA + brand icons",
        document: "18.35363.2 index.html hash + data-i18n-cut='' locale meta substitution",
        locales: "all 11 official locales + synthesized zh-Hans with zero i18n/s/ duplication",
      },
      files: files.map(({ file, ...row }) => row),
      unavailableImages: staticImageManifest.unavailable ?? staticImageManifest.failures ?? [],
    },
  };
}

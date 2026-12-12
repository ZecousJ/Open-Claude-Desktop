import fs, { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createPackage } from "@electron/asar";
import { build } from "esbuild";
const edition = process.env.CLAUDEX_EDITION ?? "full";
if (edition !== "local" && edition !== "full") throw Error("CLAUDEX_EDITION must be local or full.");
import ts from "typescript";
import {
  readAsarManifest,
  verifyOfficialUiPackage,
} from "./verify-official-ui-package.mjs";

const catalogFileRe = /[\\/]shared[\\/]i18n[\\/]catalogs[\\/][^\\/]+\.ts$/;

function walkSourceFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full.includes(`${path.sep}shared${path.sep}i18n${path.sep}catalogs`)) continue;
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx|mjs|cjs|js)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function scanNativeI18nUsage(projectRoot) {
  const strings = new Set();
  const templateSkeletons = new Set();
  const dirs = ["electron", "shared", "server", path.join("runner", "src")];
  for (const rel of dirs) {
    for (const file of walkSourceFiles(path.join(projectRoot, rel))) {
      const src = fs.readFileSync(file, "utf8");
      const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
      const evalStr = (node) => {
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
          return node.text;
        }
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
          const left = evalStr(node.left);
          const right = evalStr(node.right);
          if (left !== null && right !== null) return left + right;
        }
        return null;
      };
      const visit = (node) => {
        const text = evalStr(node);
        if (text !== null && text.length > 0 && text.length <= 512) strings.add(text);
        if (ts.isTemplateExpression(node)) {
          let skeleton = node.head.text;
          for (const span of node.templateSpans) skeleton += "{_}" + span.literal.text;
          templateSkeletons.add(skeleton);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
  }
  return { strings, templateSkeletons };
}

function parseCatalogObject(filePath, src) {
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.Latest, true);
  const catalog = {};
  const readLiteral = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      return node.text;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = readLiteral(node.left);
      const right = readLiteral(node.right);
      if (left !== null && right !== null) return left + right;
    }
    return null;
  };
  const visit = (node) => {
    if (ts.isPropertyAssignment(node)) {
      const key =
        ts.isStringLiteral(node.name) || ts.isIdentifier(node.name)
          ? node.name.text
          : null;
      const val = readLiteral(node.initializer);
      if (key !== null && val !== null) catalog[key] = val;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return catalog;
}

function trimNativeI18nCatalogsPlugin(projectRoot) {
  let usage;
  return {
    name: "trim-native-i18n-catalogs",
    setup(pluginBuild) {
      pluginBuild.onLoad({ filter: catalogFileRe }, (args) => {
        usage ??= scanNativeI18nUsage(projectRoot);
        const src = fs.readFileSync(args.path, "utf8");
        const full = parseCatalogObject(args.path, src);
        const trimmed = {};
        for (const [key, value] of Object.entries(full)) {
          let keep = usage.strings.has(key);
          if (!keep && /\{\w+\}/.test(key)) {
            const skeleton = key.replace(/\{\w+\}/g, "{_}");
            if (usage.templateSkeletons.has(skeleton)) {
              keep = true;
            } else {
              const parts = key.split(/\{\w+\}/).filter((part) => part.length >= 8);
              if (
                parts.length > 0 &&
                parts.every((part) => {
                  for (const s of usage.strings) {
                    if (s.includes(part)) return true;
                  }
                  return false;
                })
              ) {
                keep = true;
              }
            }
          }
          if (keep) trimmed[key] = value;
        }
        return {
          contents: `export default ${JSON.stringify(trimmed)};\n`,
          loader: "js",
        };
      });
    },
  };
}

function linkOrCopyFile(source, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  try {
    fs.linkSync(source, destination);
  } catch {
    fs.copyFileSync(source, destination);
  }
}

function linkOrCopyTree(sourceDir, destinationDir) {
  fs.mkdirSync(destinationDir, { recursive: true });
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const src = path.join(sourceDir, entry.name);
    const dst = path.join(destinationDir, entry.name);
    if (entry.isDirectory()) {
      linkOrCopyTree(src, dst);
    } else if (entry.isSymbolicLink()) {
      fs.symlinkSync(fs.readlinkSync(src), dst);
    } else if (entry.isFile()) {
      linkOrCopyFile(src, dst);
    }
  }
}

async function ensureFreshOfficialAsars(projectRoot) {
  for (const name of ["official-ui", "official-usercontent"]) {
    const dirPath = path.join(projectRoot, "build", name);
    const dirManifestPath = path.join(dirPath, "manifest.json");
    const asarPath = path.join(projectRoot, "build", `${name}.asar`);
    if (!existsSync(dirManifestPath)) continue;
    const expected = fs.readFileSync(dirManifestPath, "utf8");
    if (!existsSync(asarPath) || readAsarManifest(asarPath) !== expected) {
      const tmpAsar = path.join(projectRoot, "build", `.${name}.asar.tmp-${process.pid}`);
      fs.rmSync(tmpAsar, { force: true });
      await createPackage(dirPath, tmpAsar);
      fs.renameSync(tmpAsar, asarPath);
    }
  }
}

async function stagePackagedOfficialResources(projectRoot) {
  await ensureFreshOfficialAsars(projectRoot);
  const stageDir = path.join(projectRoot, "build", "packaged-official");
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });
  for (const name of ["official-ui", "official-usercontent"]) {
    const asarPath = path.join(projectRoot, "build", `${name}.asar`);
    const dirPath = path.join(projectRoot, "build", name);
    if (existsSync(asarPath)) {
      linkOrCopyFile(asarPath, path.join(stageDir, `${name}.asar`));
    } else if (existsSync(dirPath)) {
      linkOrCopyTree(dirPath, path.join(stageDir, name));
    }
  }
}
await ensureFreshOfficialAsars(process.cwd());
if (!verifyOfficialUiPackage()) throw Error("Run node scripts/prepare-workspace-ui.mjs before building.");
await import("./build-quick-access.mjs");
await import("./build-notification-authorization.mjs");
const { buildClaudexNative } = await import("./build-claudex-native.mjs");
buildClaudexNative({ optional: true });
const commitProperty = (format, fallback) => {
  try {
    return (
      execFileSync("git", ["log", "-1", `--format=${format}`], {
        encoding: "utf8",
      }).trim() || fallback
    );
  } catch {
    return fallback;
  }
};
await build({
  entryPoints: ["server/mcp-stdio-wrapper.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/mcp-stdio-wrapper.cjs",
});
await build({
  entryPoints: ["server/connector-sse-mcp.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: "dist-server/connector-sse-mcp.mjs",
});
const distElectronDir = path.join(process.cwd(), "dist-electron");
fs.rmSync(path.join(distElectronDir, "chunks"), { recursive: true, force: true });
if (fs.existsSync(distElectronDir)) {
  for (const name of fs.readdirSync(distElectronDir)) {
    if (/^chunk-.*\.(?:js|js\.map)$/.test(name)) {
      fs.rmSync(path.join(distElectronDir, name), { force: true });
    }
  }
}
await build({
  entryPoints: ["electron/main.ts"],
  bundle: true,
  minify: true,
  splitting: true,
  platform: "node",
  target: "node22",
  format: "esm",
  banner: {
    js: "import { createRequire as __bundleCreateRequire } from 'node:module'; const require = __bundleCreateRequire(import.meta.url);",
  },
  outdir: "dist-electron",
  entryNames: "[name]",
  chunkNames: "chunk-[name]-[hash]",
  external: ["electron"],
  sourcemap: true,
  plugins: [trimNativeI18nCatalogsPlugin(process.cwd())],
  define: {
    __CLAUDEX_EDITION__: JSON.stringify(edition),
    __CLAUDEX_SELF_HOSTED_SERVICE_URL__: JSON.stringify(process.env.CLAUDEX_SUB2API_URL || "http://127.0.0.1:18080"),
    __CLAUDEX_BUILD_TIMESTAMP__: JSON.stringify(
      commitProperty("%cI", new Date().toISOString()),
    ),
    __CLAUDEX_COMMIT_HASH__: JSON.stringify(commitProperty("%H", "unknown")),
  },
});
await build({
  entryPoints: ["electron/preload.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-electron/preload.cjs",
  external: ["electron"],
});
// Static artifact previews use only their own narrow preload, never the official page shim.
await build({
  entryPoints: ["electron/official-ui/preview/static-preload.cjs"],
  bundle: true, platform: "node", target: "node22", format: "cjs",
  outfile: "dist-electron/static-artifact-preview-preload.cjs", external: ["electron"],
});
// The extra pages' own preloads (electron/extra-pages.ts): each exposes
// only its page's calls.
for (const name of [
  "find-preload",
  "quick-preload",
  "checkout-preload",
  "design-window-preload",
  "design-pdf-preload",
  "computer-use/teach-preload",
  "official-ui/legacy-draft-preload",
  "artifact-app-preload",
  "side-window-preload",
  "mcp-app-view-preload",
])
  await build({
    entryPoints: [`electron/${name}.ts`],
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    outfile: `dist-electron/${path.basename(name)}.cjs`,
    external: ["electron"],
  });
await build({
  entryPoints: ["server/provider-service.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/provider-service.cjs",
});
await build({
  entryPoints: ["server/operator-report.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/operator-report.cjs",
});
await build({
  entryPoints: ["server/operator-limits-cli.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/operator-limits.cjs",
});
await build({
  entryPoints: ["server/operator-sub2api-cli.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/operator-sub2api.cjs",
});
// Round two. dist-server/ ships as resources/provider-service/, so these
// helpers sit beside the provider service in a packaged app.
// Computer use (R10): the stdio MCP server Codex starts.
await build({
  entryPoints: ["server/computer-use-mcp.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/computer-use-mcp.cjs",
});
// SSH environments (R9): the SSH_ASKPASS program ssh runs for prompts.
await build({
  entryPoints: ["electron/ssh/askpass-helper.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: "dist-server/ssh-askpass.cjs",
});
// SSH environments (R9-S2): the pinned Codex runtimes a remote host may
// download, checked against package.json's @openai/codex version. The
// script arrives with R9-S2; until then there is nothing to check.
if (existsSync("scripts/codex-runtime-manifest.mjs"))
  await import(
    pathToFileURL(path.resolve("scripts/codex-runtime-manifest.mjs")).href
  );
await stagePackagedOfficialResources(process.cwd());

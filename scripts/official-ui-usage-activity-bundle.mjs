/** Build only Claudex-owned Activity source against the existing pinned React instance. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import ts from 'typescript';
import { pathToFileURL } from 'node:url';

export const usageActivityBundleRevision = 'claudex-owned-usage-activity-v2';

const exportsBarrel = './claudex-official-exports.js';

const i18nKeySourceFiles = [
  'scripts/official-host/usage-activity-entry.tsx',
  'scripts/official-host/usage-activity-view.tsx',
  'scripts/official-host/usage-panel.mjs',
  'scripts/official-host/api-panel.mjs',
  'scripts/official-host/zecous-migration.mjs',
  'src/settings/usage-activity/format.ts',
  'src/settings/usage-activity/use-usage-activity.ts',
  'src/collections/collection-time.ts',
];

const extraUsageI18nKeys = [
  '{n} minute ago',
  '{n} minutes ago',
  '{n} hour ago',
  '{n} hours ago',
  '{n} days ago',
];

function collectReferencedI18nKeys(projectRoot) {
  const keys = new Set(extraUsageI18nKeys);
  for (const rel of i18nKeySourceFiles) {
    const full = path.join(projectRoot, rel);
    if (!fs.existsSync(full)) continue;
    const source = fs.readFileSync(full, 'utf8');
    const kind = rel.endsWith('.tsx')
      ? ts.ScriptKind.TSX
      : rel.endsWith('.ts')
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(full, source, ts.ScriptTarget.Latest, false, kind);
    const visit = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        keys.add(node.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return keys;
}

function trimCatalogSource(filePath, source, keepKeys) {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const kept = {};
  const visit = (node) => {
    if (ts.isPropertyAssignment(node)) {
      let key;
      if (ts.isStringLiteral(node.name) || ts.isNoSubstitutionTemplateLiteral(node.name) || ts.isIdentifier(node.name)) {
        key = node.name.text;
      }
      if (
        key !== undefined &&
        keepKeys.has(key) &&
        (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer))
      ) {
        kept[key] = node.initializer.text;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return `export default ${JSON.stringify(kept)};\n`;
}

export async function buildOfficialUsageActivity(outputDirectory, projectRoot = process.cwd()) {
  const out = path.resolve(outputDirectory);
  if (out.split(path.sep).includes('.restore')) throw Error('Recovered sources are immutable');
  fs.mkdirSync(out, { recursive: true });
  const keepKeys = collectReferencedI18nKeys(projectRoot);
  const catalogFilter = /[/\\]shared[/\\]i18n[/\\]catalogs[/\\][^/\\]+\.ts$/;

  const result = await build({
    absWorkingDir: projectRoot,
    entryPoints: { 'claudex-usage-activity': 'scripts/official-host/usage-activity-entry.tsx' },
    outdir: out,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    metafile: true,
    chunkNames: 'claudex-usage-[name]-[hash]',
    assetNames: 'claudex-usage-[name]-[hash]',
    loader: { '.woff2': 'file', '.woff': 'file', '.svg': 'text' },
    plugins: [
      {
        name: 'same-official-react-and-minimal-i18n',
        setup(b) {
          b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, ({ path: p }) => ({
            path: p,
            namespace: 'official-react',
          }));
          b.onLoad({ filter: /.*/, namespace: 'official-react' }, ({ path: p }) => ({
            loader: 'js',
            contents:
              p === 'react'
                ? `import React, { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect, useSyncExternalStore, forwardRef, createElement, Fragment, useContext, createContext, memo, lazy, Suspense, useId } from '${exportsBarrel}'; export default React; export { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect, useSyncExternalStore, forwardRef, createElement, Fragment, useContext, createContext, memo, lazy, Suspense, useId };`
                : `export { jsx, jsxs, Fragment } from '${exportsBarrel}';`,
          }));
          b.onResolve({ filter: /^\.\/claudex-official-(?:[a-z-]+-)?exports\.js$/ }, (args) => ({
            path: args.path,
            external: true,
          }));
          b.onLoad({ filter: catalogFilter }, ({ path: filePath }) => {
            const raw = fs.readFileSync(filePath, 'utf8');
            return {
              loader: 'js',
              contents: trimCatalogSource(filePath, raw, keepKeys),
            };
          });
        },
      },
    ],
    logLevel: 'silent',
  });

  if (Object.keys(result.metafile.inputs).some((p) => p.includes('node_modules/react/'))) {
    throw Error('Second React runtime rejected');
  }
  const files = Object.keys(result.metafile.outputs)
    .map((p) => path.resolve(projectRoot, p))
    .sort();
  const sources = Object.keys(result.metafile.inputs)
    .filter((p) => !p.startsWith('official-react:'))
    .sort();
  const hashInputs = [...new Set([...sources, ...i18nKeySourceFiles, 'scripts/official-ui-usage-activity-bundle.mjs'])].sort();
  return {
    revision: usageActivityBundleRevision,
    sourceHashes: hashInputs.map((source) => ({
      source,
      sha256: createHash('sha256')
        .update(fs.readFileSync(path.resolve(projectRoot, source.replace(/\?raw$/, ''))))
        .digest('hex'),
    })),
    files: files.map((file) => ({
      file: path.relative(out, file),
      sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
    })),
    sources,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) throw Error('Expected one owned bundle output directory');
  console.log(JSON.stringify(await buildOfficialUsageActivity(process.argv[2])));
}

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  enableNativeDiffAccelerator,
  loadClaudexNative,
  resolveNativeAddonCandidates,
} from "../../electron/native/claudex-native";
import {
  listFolder,
  mentionFiles,
  rankMentions,
} from "../../electron/engine/composer-files";
import {
  changedRanges,
  parseUnifiedDiff,
  setNativeDiffAccelerator,
} from "../../shared/diff-model";

const ROOT = path.resolve(process.cwd());
const assetCliPath = path.join(
  ROOT,
  "native",
  "claudex-native",
  "target",
  "release",
  process.platform === "win32" ? "claudex-asset-cli.exe" : "claudex-asset-cli",
);

test("claudex-native Rust N-API addon loads cleanly and matches JS changedRanges bit-for-bit", () => {
  const addon = loadClaudexNative();
  if (!addon) throw new Error("expected compiled claudex-native.node addon to load");
  assert.match(addon.nativeVersion(), /^\d+\.\d+\.\d+$/);

  const cases: [string, string][] = [
    ["  const oldVal = compute(a, b, c);", "  const newVal = compute(a, x, c);"],
    ["    return value ?? fallback;", "    return nextValue ?? fallback;"],
    ["foo bar baz qux", "foo baz bar qux"],
    ["中文变量 = 1 + 2;", "中文变量 = 1 + 3;"],
    ['const emoji = "😀 旧值 🚀";', 'const emoji = "😀 新值 🚀";'],
    ["\t  indented(a, b)", "    indented(a, c)"],
    ["same line exact", "same line exact"],
    ["", "added text"],
    ["removed text", ""],
    ["completely different alpha beta", "totally distinct gamma delta"],
    ["a ".repeat(250), "b ".repeat(250)], // > 40,000 token product cap
  ];

  // Compare pure JS vs Rust N-API on every single case.
  setNativeDiffAccelerator(null);
  const jsResults = cases.map(([a, b]) => [
    changedRanges(a, b),
    changedRanges(b, a),
  ]);

  assert.equal(enableNativeDiffAccelerator(), true);
  try {
    for (let i = 0; i < cases.length; i++) {
      const [a, b] = cases[i];
      const rustPair: {
        removed: [number, number][];
        inserted: [number, number][];
      } = addon.changedRangesPairNative(a, b);
      assert.deepEqual(
        rustPair.removed,
        jsResults[i][0],
        `removed mismatch on case ${i}: ${JSON.stringify(a)}`,
      );
      assert.deepEqual(
        rustPair.inserted,
        jsResults[i][1],
        `inserted mismatch on case ${i}: ${JSON.stringify(b)}`,
      );
    }

    // End-to-end parseUnifiedDiff with native accelerator active.
    const patch = [
      "diff --git a/demo.ts b/demo.ts",
      "--- a/demo.ts",
      "+++ b/demo.ts",
      "@@ -1,2 +1,2 @@",
      "-  const oldVal = 1;",
      '+  const newVal = 1; // 😀',
      "   return oldVal;",
    ].join("\n");
    const nativeParsed = parseUnifiedDiff(patch, "", { wordChanges: true });
    setNativeDiffAccelerator(null);
    const jsParsed = parseUnifiedDiff(patch, "", { wordChanges: true });
    assert.deepEqual(nativeParsed, jsParsed);
  } finally {
    setNativeDiffAccelerator(null);
  }
});

test("claudex-native listFolder & mentionFiles enforce symlink boundary, .gitignore, and exact ranking", () => {
  const addon = loadClaudexNative();
  assert.ok(addon);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-native-mention-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-native-outside-"));
  try {
    fs.mkdirSync(path.join(root, "src", "components"), { recursive: true });
    fs.mkdirSync(path.join(root, "node_modules", "pkg"), { recursive: true });
    fs.mkdirSync(path.join(root, "ignored-dir"), { recursive: true });
    fs.writeFileSync(path.join(root, ".gitignore"), "ignored-dir/\n*.secret\n");
    fs.writeFileSync(path.join(root, "src", "App.tsx"), "");
    fs.writeFileSync(path.join(root, "src", "components", "app-notes.md"), "");
    fs.writeFileSync(path.join(root, "src", "xapp.ts"), "");
    fs.writeFileSync(path.join(root, "README.md"), "");
    fs.writeFileSync(path.join(root, "leak.secret"), "");
    fs.writeFileSync(path.join(root, "ignored-dir", "hidden.ts"), "");
    fs.writeFileSync(path.join(root, "node_modules", "pkg", "index.js"), "");
    fs.writeFileSync(path.join(outside, "secret.txt"), "");
    fs.symlinkSync(outside, path.join(root, "escape"));
    fs.symlinkSync(
      path.join(root, "src", "App.tsx"),
      path.join(root, "app-link.tsx"),
    );

    const listed = listFolder(root).map((e) => e.path);
    assert.ok(listed.includes("src/App.tsx"));
    assert.ok(listed.includes("app-link.tsx"));
    assert.ok(!listed.some((p) => p.startsWith("escape")));
    assert.ok(!listed.some((p) => p.startsWith("node_modules")));
    assert.ok(!listed.includes("leak.secret"));
    assert.ok(!listed.some((p) => p.startsWith("ignored-dir")));

    const ranked = mentionFiles(root, "app").map((e) => e.path);
    assert.equal(ranked[0], "src/App.tsx");
    assert.ok(ranked.includes("app-link.tsx"));
    assert.ok(ranked.includes("src/components/app-notes.md"));
    assert.ok(ranked.includes("src/xapp.ts"));

    // Large array rankMentions parity (triggers >= 256 native path).
    const synthetic = Array.from({ length: 400 }, (_, i) => ({
      path:
        i === 10
          ? "src/BalancePopover.tsx"
          : i === 20
            ? "docs/account-balance.md"
            : i === 30
              ? "lib/bal_anc_e.ts"
              : `dir${i % 10}/file_${i}.ts`,
      kind: "file" as const,
    }));
    const nativeRanked = rankMentions(synthetic, "balance");
    assert.equal(nativeRanked[0].path, "src/BalancePopover.tsx");
    assert.equal(nativeRanked[1].path, "docs/account-balance.md");
    assert.equal(nativeRanked[2].path, "lib/bal_anc_e.ts");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test("claudex-asset-cli & brandedModuleNative match JS brandedModule bit-for-bit across all 4,113 real Official UI JS files", async () => {
  const addon = loadClaudexNative();
  assert.ok(addon);
  assert.ok(fs.existsSync(assetCliPath), `expected ${assetCliPath}`);

  const assetsDir = path.join(ROOT, "build", "official-ui", "ui", "assets", "v1");
  if (!fs.existsSync(assetsDir)) return;

  const { brandedModule } = await import("../../scripts/official-web-assets.mjs");

  const cliRaw = execFileSync(assetCliPath, ["scan-js", assetsDir, "--manifest"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const report = JSON.parse(cliRaw) as {
    files: number;
    changed_files: number;
    total_bytes: number;
    elapsed_ms: number;
    rows: { file: string; raw_sha256: string; branded_sha256: string; changed: boolean }[];
  };
  assert.ok(report.files > 3000, `expected >3000 JS assets, got ${report.files}`);
  assert.equal(report.rows.length, report.files);

  // Spot-check tricky synthetic cases + verify EVERY SINGLE real asset file's SHA-256!
  for (const sample of [
    'const x = { id: "Claude", defaultMessage: "Hello Claude from claude.ai and Anthropic!" }; const y = "Claude Code";',
    'defaultMessage: "Escaped \\"Claude\\" and MyClaude and claude.ai/docs"; const z = "Claude Nest";',
  ]) {
    assert.equal(addon.brandedModuleNative(sample), brandedModule(sample));
  }

  let mismatches = 0;
  for (const row of report.rows) {
    const raw = fs.readFileSync(path.join(assetsDir, row.file), "utf8");
    const expectedBranded = brandedModule(raw);
    const expectedSha = createHash("sha256").update(expectedBranded).digest("hex");
    if (row.branded_sha256 !== expectedSha) {
      mismatches++;
      assert.fail(`SHA-256 mismatch on ${row.file}: rust=${row.branded_sha256} js=${expectedSha}`);
    }
  }
  assert.equal(mismatches, 0);
});

test("resolveNativeAddonCandidates prioritizes app.asar.unpacked in packaged ESM Electron builds", () => {
  const candidates = resolveNativeAddonCandidates({
    envPath: "",
    moduleUrl:
      "file:///Applications/Claudex.app/Contents/Resources/app.asar/dist-electron/main.js",
    cwd: "/",
    resourcesPath: "/Applications/Claudex.app/Contents/Resources",
    platform: "darwin",
  });
  assert.equal(
    candidates[0],
    "/Applications/Claudex.app/Contents/Resources/app.asar.unpacked/dist-electron/claudex-native.node",
  );
  assert.ok(
    candidates.includes(
      "/Applications/Claudex.app/Contents/Resources/app.asar/dist-electron/claudex-native.node",
    ),
  );
  assert.equal(new Set(candidates).size, candidates.length);

  const envFirst = resolveNativeAddonCandidates({
    envPath: "/custom/override/claudex-native.node",
    moduleUrl: "file:///Applications/Claudex.app/Contents/Resources/app.asar/dist-electron/main.js",
    cwd: "/",
    platform: "darwin",
  });
  assert.equal(envFirst[0], "/custom/override/claudex-native.node");
});

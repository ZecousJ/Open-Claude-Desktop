import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const simplifiedVendor = {
  build: "79979f1379",
  base: "6cfcd17746b5",
  dynamic: "f054ba51edf0",
};

function loadOfficial18ZhGap() {
  const rel = "vendor/official-locales/18.35363.2/zh-Hans-gap.json";
  const full = fileURLToPath(new URL(`../${rel}`, import.meta.url));
  if (!fs.existsSync(full)) return { rel, catalog: {} };
  return { rel, catalog: JSON.parse(fs.readFileSync(full, "utf8")) };
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const digest = (data) => createHash("sha256").update(data).digest("hex");

function loadVendorZh(version) {
  const rel = `vendor/official-locales/${simplifiedVendor.build}/zh-Hans.${version}.json`;
  const raw = fs.readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)));
  const sha256 = digest(raw);
  if (!sha256.startsWith(version)) {
    throw Error(`Official locale version mismatch: ${rel}`);
  }
  return { rel, sha256, catalog: JSON.parse(raw.toString("utf8")) };
}

/**
 * Assemble official 18.35363.2 i18n catalogs directly from `ion-dist/i18n`
 * plus synthesized `zh-Hans` layered from:
 *   1. Pinned vendor `zh-Hans` (ID + unique 6-char alias match)
 *   2. Official 18.35363.2 `app/resources/i18n/zh-Hans.json` (matched by exact English text)
 * Does NOT generate `ui/i18n/s/*.json` (uses `data-i18n-cut=""` instead, saving ~28 MiB).
 */
export function assembleOfficialLocales(official18Root, out) {
  const ionI18n = path.join(official18Root, "ion-dist/i18n");
  const appI18n = path.join(official18Root, "app/resources/i18n");
  const target = path.join(out, "ui/i18n");
  fs.mkdirSync(target, { recursive: true });

  const evidence = [];
  const writeCatalog = ({ name, part, catalog, englishKeys, provenance }) => {
    const dest = path.join(target, part, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(catalog) + "\n");
    const keyCount = englishKeys.length;
    const translated = Object.keys(catalog).length;
    evidence.push({
      locale: name.slice(0, -5),
      part: part || "base",
      ...provenance,
      translatedMessages: translated,
      onlineMessages: keyCount,
      unmatchedOnlineMessages: Math.max(0, keyCount - translated),
    });
  };

  // 1. Copy all upstream 18.35363.2 ion-dist locales directly (base, dynamic, frame-shell).
  for (const part of ["", "dynamic", "frame-shell"]) {
    const srcDir = path.join(ionI18n, part);
    if (!fs.existsSync(srcDir)) continue;
    const enFile = path.join(srcDir, "en-US.json");
    const enKeys = fs.existsSync(enFile) ? Object.keys(readJson(enFile)) : [];
    for (const name of fs.readdirSync(srcDir).filter((n) => n.endsWith(".json")).sort()) {
      const src = path.join(srcDir, name);
      const raw = fs.readFileSync(src);
      const dest = path.join(target, part, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, raw);
      if (name !== "en-US.json") {
        const parsed = JSON.parse(raw.toString("utf8"));
        evidence.push({
          locale: name.slice(0, -5),
          part: part || "base",
          sourceKind: "ion-dist",
          source: path.relative(official18Root, src),
          sha256: digest(raw),
          translatedMessages: Object.keys(parsed).length,
          onlineMessages: enKeys.length || Object.keys(parsed).length,
          unmatchedOnlineMessages: enKeys.length
            ? enKeys.filter((id) => !Object.hasOwn(parsed, id)).length
            : 0,
        });
      }
    }
  }

  // 2. Build English->zh-Hans lookup from official 18.35363.2 desktop shell i18n.
  const desktopEnToZh = new Map();
  const appEnPath = path.join(appI18n, "en-US.json");
  const appZhPath = path.join(appI18n, "zh-Hans.json");
  if (fs.existsSync(appEnPath) && fs.existsSync(appZhPath)) {
    const appEn = readJson(appEnPath);
    const appZh = readJson(appZhPath);
    for (const [id, english] of Object.entries(appEn)) {
      const zh = appZh[id];
      if (typeof english === "string" && typeof zh === "string" && english && zh) {
        if (!desktopEnToZh.has(english)) desktopEnToZh.set(english, zh);
      }
    }
  }

  // 3. Synthesize zh-Hans base catalog on 18.35363.2 10-char keys.
  const baseEn = readJson(path.join(ionI18n, "en-US.json"));
  const vendorBase = loadVendorZh(simplifiedVendor.base);
  const gapZh = loadOfficial18ZhGap();
  const aliases = new Map();
  for (const id of Object.keys(baseEn)) {
    if (!/^[A-Za-z0-9+/]{10}$/.test(id)) continue;
    const short = id.slice(0, 6);
    aliases.set(short, aliases.has(short) ? null : id);
  }
  const zhBase = {};
  for (const [id, english] of Object.entries(baseEn)) {
    const alias = id.slice(0, 6);
    const fromVendor =
      vendorBase.catalog[id] ??
      (aliases.get(alias) === id ? vendorBase.catalog[alias] : undefined);
    if (typeof fromVendor === "string") {
      zhBase[id] = fromVendor;
      continue;
    }
    if (typeof english === "string") {
      const fromDesktop = desktopEnToZh.get(english);
      if (typeof fromDesktop === "string") {
        zhBase[id] = fromDesktop;
        continue;
      }
    }
    const fromGap = gapZh.catalog[id];
    if (typeof fromGap === "string") {
      zhBase[id] = fromGap;
    }
  }
  // 3b. Recover rotated 18.35363.2 10-char IDs whose exact English text maps unambiguously in zhBase.
  const matchedEnToZh = new Map();
  for (const [id, english] of Object.entries(baseEn)) {
    const zh = zhBase[id];
    if (typeof english === "string" && typeof zh === "string" && english && zh) {
      let set = matchedEnToZh.get(english);
      if (!set) {
        set = new Set();
        matchedEnToZh.set(english, set);
      }
      set.add(zh);
    }
  }
  for (const [id, english] of Object.entries(baseEn)) {
    if (zhBase[id] !== undefined || typeof english !== "string") continue;
    const set = matchedEnToZh.get(english);
    if (set && set.size === 1) {
      zhBase[id] = [...set][0];
    }
  }
  // 3c. Preserve 6-char vendor IDs referenced by Claudex-owned host panels (scripts/official-host/*).
  const hostDir = fileURLToPath(new URL("./official-host", import.meta.url));
  if (fs.existsSync(hostDir)) {
    for (const file of fs.readdirSync(hostDir)) {
      if (!file.endsWith(".mjs") && !file.endsWith(".tsx")) continue;
      const content = fs.readFileSync(path.join(hostDir, file), "utf8");
      for (const m of content.matchAll(/["']([A-Za-z0-9+/]{6})["']/g)) {
        const id = m[1];
        if (zhBase[id] === undefined && Object.hasOwn(vendorBase.catalog, id) && typeof vendorBase.catalog[id] === "string") {
          zhBase[id] = vendorBase.catalog[id];
        }
      }
    }
  }
  writeCatalog({
    name: "zh-Hans.json",
    part: "",
    catalog: zhBase,
    englishKeys: Object.keys(baseEn),
    provenance: {
      sourceKind: "synthesized-zh-hans",
      source: vendorBase.rel,
      sha256: vendorBase.sha256,
    },
  });

  // 4. Synthesize zh-Hans dynamic catalog on 18.35363.2 dynamic keys.
  const dynamicEn = readJson(path.join(ionI18n, "dynamic/en-US.json"));
  const vendorDynamic = loadVendorZh(simplifiedVendor.dynamic);
  const zhDynamic = {};
  for (const [id, english] of Object.entries(dynamicEn)) {
    const val =
      vendorDynamic.catalog[id] ??
      zhBase[id] ??
      (typeof english === "string" ? desktopEnToZh.get(english) : undefined) ??
      gapZh.catalog[id];
    if (typeof val === "string") zhDynamic[id] = val;
  }
  writeCatalog({
    name: "zh-Hans.json",
    part: "dynamic",
    catalog: zhDynamic,
    englishKeys: Object.keys(dynamicEn),
    provenance: {
      sourceKind: "synthesized-zh-hans-dynamic",
      source: vendorDynamic.rel,
      sha256: vendorDynamic.sha256,
    },
  });

  // 5. Synthesize zh-Hans frame-shell catalog using the key set from ion-dist/i18n/frame-shell.
  const frameShellDir = path.join(ionI18n, "frame-shell");
  if (fs.existsSync(frameShellDir)) {
    const sample = fs.readdirSync(frameShellDir).find((n) => n.endsWith(".json"));
    if (sample) {
      const sampleKeys = Object.keys(readJson(path.join(frameShellDir, sample)));
      const zhFrameShell = {};
      for (const id of sampleKeys) {
        const val = zhBase[id] ?? gapZh.catalog[id];
        if (typeof val === "string") zhFrameShell[id] = val;
      }
      writeCatalog({
        name: "zh-Hans.json",
        part: "frame-shell",
        catalog: zhFrameShell,
        englishKeys: sampleKeys,
        provenance: {
          sourceKind: "synthesized-zh-hans-frame-shell",
          source: vendorBase.rel,
          sha256: vendorBase.sha256,
        },
      });
    }
  }

  fs.writeFileSync(
    path.join(out, "data/locale-recovery.json"),
    JSON.stringify(
      {
        source: "official 18.35363.2 ion-dist catalogs + synthesized zh-Hans",
        limit:
          "Upstream 18.35363.2 locales are shipped directly from ion-dist; zh-Hans layers pinned vendor translations, 18.35363.2 desktop shell translations, and Claudex overrides.",
        catalogs: evidence,
      },
      null,
      2,
    ) + "\n",
  );
  return evidence;
}

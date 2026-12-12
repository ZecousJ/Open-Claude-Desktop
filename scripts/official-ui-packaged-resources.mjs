/** Source pin, data extractors, and packaged resource verifier for Official UI 18.35363.2. */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import ts from "typescript";
import { create, fromBinary, fromJson, toJson } from "@bufbuild/protobuf";
import {
  FileDescriptorProtoSchema,
  DescriptorProtoSchema,
  EnumDescriptorProtoSchema,
  EnumValueDescriptorProtoSchema,
  FieldDescriptorProtoSchema,
  OneofDescriptorProtoSchema,
  MessageOptionsSchema,
  FieldOptionsSchema,
  EnumValueOptionsSchema,
} from "@bufbuild/protobuf/wkt";
import { verifyPackagedBootstrap } from "./official-ui-bootstrap-defaults.mjs";
import { verifyOfficialQuickAccessAddon } from "./official-quick-access-resource.mjs";
import { brandedDesktopShell, brandedQuickWindow } from "./official-ui-branding.mjs";
import { deriveOfficialUiSessionTransferPreload } from "./official-ui-host-session-export.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const scriptDir = path.dirname(fileURLToPath(import.meta.url));

export const official18PinPath = path.join(scriptDir, "official-ui-source-pin.json");

export function loadOfficial18SourcePin() {
  return JSON.parse(fs.readFileSync(official18PinPath, "utf8"));
}

/** Locate the read-only primary repo root when running inside a git worktree. */
export function resolvePrimaryRepoRoot(projectRoot = process.cwd()) {
  try {
    const common = execFileSync("git", ["rev-parse", "--git-common-dir"], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (common) {
      const absCommon = path.resolve(projectRoot, common);
      if (path.basename(absCommon) === ".git") {
        return path.dirname(absCommon);
      }
    }
  } catch {
    /* not a git repo */
  }
  return projectRoot;
}

/** Resolve the unpacked official 18.35363.2 directory (read-only). */
export function resolveOfficial18Root(projectRoot = process.cwd()) {
  const candidates = [
    process.env.CLAUDEX_OFFICIAL_18_ROOT,
    path.join(projectRoot, "work/official-18.35363.2"),
    path.join(resolvePrimaryRepoRoot(projectRoot), "work/official-18.35363.2"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const full = path.resolve(candidate);
    if (
      fs.existsSync(path.join(full, "ion-dist/index.html")) &&
      fs.existsSync(path.join(full, "app/.vite/build/mainView.js"))
    ) {
      return full;
    }
  }
  throw new Error(
    "Official 18.35363.2 unpacked root not found; set CLAUDEX_OFFICIAL_18_ROOT to a directory containing ion-dist/ and app/.",
  );
}

/** Resolve a read-only shared cache file/dir across projectRoot and primary repo root. */
export function resolveSharedCachePath(projectRoot, relativePath) {
  const roots = [projectRoot, resolvePrimaryRepoRoot(projectRoot)];
  for (const root of new Set(roots)) {
    const candidate = path.join(root, relativePath);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** Compute deterministic SHA-256 catalog digest across ion-dist/assets/v1. */
export function computeAssetsV1CatalogDigest(assetsV1Dir) {
  const files = fs.readdirSync(assetsV1Dir).sort();
  const hasher = createHash("sha256");
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(assetsV1Dir, file));
    hasher.update(`${file}:${bytes.length}:${sha(bytes)}\n`);
  }
  return { count: files.length, catalogSha256: hasher.digest("hex") };
}

/** Cryptographically verify the unpacked 18.35363.2 reference source against scripts/official-ui-source-pin.json. */
export function verifyOfficial18SourcePin(official18Root, pin = loadOfficial18SourcePin()) {
  for (const [rel, expected] of Object.entries(pin.files)) {
    const full = path.join(official18Root, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Pinned 18.35363.2 source file missing: ${rel}`);
    }
    const bytes = fs.readFileSync(full);
    if (bytes.length !== expected.bytes || sha(bytes) !== expected.sha256) {
      throw new Error(`Pinned 18.35363.2 source file checksum mismatch: ${rel}`);
    }
  }
  const actualV1 = computeAssetsV1CatalogDigest(path.join(official18Root, "ion-dist/assets/v1"));
  if (
    actualV1.count !== pin.assetsV1.count ||
    actualV1.catalogSha256 !== pin.assetsV1.catalogSha256
  ) {
    throw new Error(
      `Pinned 18.35363.2 assets/v1 catalog mismatch (count=${actualV1.count}, sha256=${actualV1.catalogSha256})`,
    );
  }
  return pin;
}

/** Extract static $eipc_message$ invoke/sendSync contract from 18.35363.2 preloads via TypeScript AST. */
export function extractNativeIpcContract(official18Root) {
  const preloadFiles = [
    path.join(official18Root, "app/.vite/build/mainView.js"),
    path.join(official18Root, "app/.vite/build/artifactAppWindow.js"),
  ];
  const invokes = [];
  const sync = [];
  const unresolved = [];
  const seenInvoke = new Set();
  const seenSync = new Set();

  for (const filePath of preloadFiles) {
    if (!fs.existsSync(filePath)) continue;
    const source = fs.readFileSync(filePath, "utf8");
    const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const strings = new Map();
    const collectStrings = (node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer))
      ) {
        strings.set(node.name.text, node.initializer.text);
      } else if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(node.left) &&
        (ts.isStringLiteral(node.right) || ts.isNoSubstitutionTemplateLiteral(node.right))
      ) {
        strings.set(node.left.text, node.right.text);
      }
      ts.forEachChild(node, collectStrings);
    };
    collectStrings(sf);

    const evalStr = (expr) => {
      if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
      if (ts.isIdentifier(expr)) return strings.get(expr.text) ?? null;
      if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const left = evalStr(expr.left);
        const right = evalStr(expr.right);
        return left !== null && right !== null ? left + right : null;
      }
      if (ts.isTemplateExpression(expr)) {
        let out = expr.head.text;
        for (const span of expr.templateSpans) {
          const val = evalStr(span.expression);
          if (val === null) return null;
          out += val + span.literal.text;
        }
        return out;
      }
      return null;
    };

    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        if ((method === "invoke" || method === "sendSync") && node.arguments.length >= 1) {
          const objText = node.expression.expression.getText(sf);
          if (objText.includes("ipcRenderer")) {
            const channel = evalStr(node.arguments[0]);
            const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
            if (channel && channel.startsWith("$eipc_message$_")) {
              if (method === "invoke") {
                if (!seenInvoke.has(channel)) {
                  seenInvoke.add(channel);
                  invokes.push({ channel, arguments: node.arguments.length - 1, line });
                }
              } else if (!seenSync.has(channel)) {
                seenSync.add(channel);
                sync.push({ channel, arguments: node.arguments.length - 1, line });
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  return {
    source: "electron/official-preload.cjs",
    authority:
      "Static invocation strings in official 18.35363.2 mainView.js + artifactAppWindow.js preloads; return schemas are not inferred from method names.",
    invokes,
    sync,
    unresolved,
  };
}

const toCamel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const compactHeaderRe = /^(\.*)([=%]?)(\w+)$/;
const compactFieldRe = /^(?:(\d+)=)?(\w+)([*?]|\^\d+)?(?:([:=#])([\w.]+))?([{@].*)?$/;
const compactEnumValRe = /^(?:(-?\d+)=)?(\w+)([{@].*)?$/;

function parseCompactProtoOptions(raw, schema) {
  if (!raw) return undefined;
  if (raw[0] === "{") return fromJson(schema, JSON.parse(raw), { ignoreUnknownFields: true });
  const [noStr, val = ""] = raw.slice(1).split("=");
  const data = Uint8Array.from(" " + val, (c) => c.charCodeAt(0));
  data[0] = val.length;
  const msg = create(schema);
  msg.$unknown = [{ no: Number(noStr), wireType: 2, data }];
  return msg;
}

function compileCompactProto(headerJson, dsl) {
  const fileProto = fromJson(FileDescriptorProtoSchema, JSON.parse(headerJson), {
    ignoreUnknownFields: true,
  });
  const fixJsonNames = (desc) => {
    for (const f of desc.field) if (!f.jsonName) f.jsonName = toCamel(f.name);
    for (const n of desc.nestedType) fixJsonNames(n);
  };
  for (const m of fileProto.messageType) fixJsonNames(m);
  if (dsl) {
    const stack = [fileProto];
    for (const seg of dsl.split(";")) {
      if (!seg) continue;
      const pipe = seg.indexOf("|");
      const head = pipe < 0 ? seg : seg.slice(0, pipe);
      const hm = compactHeaderRe.exec(head);
      if (!hm) throw new Error("Invalid compact protobuf header: " + head);
      const [, dots, kind, name] = hm;
      const parent = stack[dots.length];
      if (kind === "=") {
        const en = create(EnumDescriptorProtoSchema, { name });
        let num = -1;
        for (const entry of seg.split("|").slice(1)) {
          const em = compactEnumValRe.exec(entry);
          if (!em) throw new Error("Invalid compact protobuf enum entry: " + entry);
          num = em[1] ? Number(em[1]) : num + 1;
          const ev = create(EnumValueDescriptorProtoSchema, { name: em[2], number: num });
          if (em[3]) ev.options = parseCompactProtoOptions(em[3], EnumValueOptionsSchema);
          en.value.push(ev);
        }
        parent.enumType.push(en);
      } else {
        const msg = create(DescriptorProtoSchema, { name });
        if (kind === "%") msg.options = create(MessageOptionsSchema, { mapEntry: true });
        let num = 0;
        for (const entry of seg.split("|").slice(1)) {
          if (entry[0] === "^") {
            msg.oneofDecl.push(create(OneofDescriptorProtoSchema, { name: entry.slice(1) }));
            continue;
          }
          const fm = compactFieldRe.exec(entry);
          if (!fm) throw new Error("Invalid compact protobuf field entry: " + entry);
          const [, nStr, fname, card, sep, ftype = "", opts] = fm;
          num = nStr ? Number(nStr) : num + 1;
          const f = create(FieldDescriptorProtoSchema, {
            name: fname,
            number: num,
            label: card === "*" ? 3 : 1,
            jsonName: toCamel(fname),
          });
          if (sep === undefined) f.type = 9;
          else if (sep === "#") f.type = "-dfIUiXxb---yu-sSzZ".indexOf(ftype);
          else {
            f.type = sep === ":" ? 11 : 14;
            f.typeName = ftype;
          }
          if (card === "?") {
            f.oneofIndex = msg.oneofDecl.length;
            f.proto3Optional = true;
            msg.oneofDecl.push(create(OneofDescriptorProtoSchema, { name: `_${fname}` }));
          } else if (card?.[0] === "^") {
            f.oneofIndex = Number(card.slice(1));
          }
          if (opts) f.options = parseCompactProtoOptions(opts, FieldOptionsSchema);
          msg.field.push(f);
        }
        (parent === fileProto ? parent.messageType : parent.nestedType).push(msg);
        stack[dots.length + 1] = msg;
      }
    }
  }
  return toJson(FileDescriptorProtoSchema, fileProto);
}

/**
 * Extract all base64 & compact-DSL protobuf FileDescriptorProtos from 18.35363.2 ion-dist/assets/v1,
 * preserving any retained RPC envelope descriptors (e.g. bard_api.proto moved to WASM) not emitted in JS.
 */
export function extractConversationProtocol(official18Root, retainedProtocolPath = null) {
  const v1Dir = path.join(official18Root, "ion-dist/assets/v1");
  const base64HelperFile = "ceff75ef7-DJo73Rq3.js";
  const compactHelperFile = "c295ba3c5-DC44GLy3.js";
  const byName = new Map();

  const baselineByName = new Map();
  if (retainedProtocolPath && fs.existsSync(retainedProtocolPath)) {
    const baseline = JSON.parse(fs.readFileSync(retainedProtocolPath, "utf8"));
    for (const row of baseline) {
      if (row?.descriptor?.name) {
        byName.set(row.descriptor.name, row);
        baselineByName.set(row.descriptor.name, row.descriptor);
      }
    }
  }

  const mergeWithRetainedTypes = (fileName, nextDescriptor) => {
    const prev = baselineByName.get(fileName);
    if (!prev) return nextDescriptor;
    const nextMsgs = new Set((nextDescriptor.messageType ?? []).map((m) => m.name));
    const nextEnums = new Set((nextDescriptor.enumType ?? []).map((e) => e.name));
    const missingMsgs = (prev.messageType ?? []).filter((m) => !nextMsgs.has(m.name));
    const missingEnums = (prev.enumType ?? []).filter((e) => !nextEnums.has(e.name));
    if (!missingMsgs.length && !missingEnums.length) return nextDescriptor;
    return {
      ...nextDescriptor,
      messageType: [...(nextDescriptor.messageType ?? []), ...missingMsgs],
      enumType: [...(nextDescriptor.enumType ?? []), ...missingEnums],
    };
  };

  for (const file of fs.readdirSync(v1Dir).filter((f) => f.endsWith(".js")).sort()) {
    const src = fs.readFileSync(path.join(v1Dir, file), "utf8");
    const hasBase64 = file === base64HelperFile || src.includes(base64HelperFile);
    const hasCompact = src.includes(compactHelperFile);
    if (!hasBase64 && !hasCompact) continue;

    let b64Fn = file === base64HelperFile ? "G" : null;
    let compactFn = null;
    if (file !== base64HelperFile && hasBase64) {
      const m = src.match(/import\{([^}]+)\}from"\.\/ceff75ef7-DJo73Rq3\.js"/);
      if (m) {
        for (const spec of m[1].split(",")) {
          const [imp, loc] = spec.trim().split(/\s+as\s+/);
          if (imp === "S") b64Fn = loc || imp;
        }
      }
    }
    if (hasCompact) {
      const m = src.match(/import\{([^}]+)\}from"\.\/c295ba3c5-DC44GLy3\.js"/);
      if (m) {
        for (const spec of m[1].split(",")) {
          const [imp, loc] = spec.trim().split(/\s+as\s+/);
          if (imp === "t") compactFn = loc || imp;
        }
      }
    }
    if (!b64Fn && !compactFn) continue;

    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const fn = node.expression.text;
        if (fn === b64Fn && node.arguments.length >= 1 && ts.isStringLiteral(node.arguments[0])) {
          try {
            const msg = fromBinary(
              FileDescriptorProtoSchema,
              Buffer.from(node.arguments[0].text, "base64"),
            );
            if (msg.name && msg.name.endsWith(".proto")) {
              byName.set(msg.name, {
                source: "assets/v1/" + file,
                descriptor: mergeWithRetainedTypes(msg.name, toJson(FileDescriptorProtoSchema, msg)),
              });
            }
          } catch {
            /* skip non-descriptor calls */
          }
        } else if (
          fn === compactFn &&
          node.arguments.length >= 2 &&
          ts.isStringLiteral(node.arguments[0]) &&
          ts.isStringLiteral(node.arguments[1])
        ) {
          const desc = compileCompactProto(node.arguments[0].text, node.arguments[1].text);
          if (desc.name && desc.name.endsWith(".proto")) {
            byName.set(desc.name, {
              source: "assets/v1/" + file,
              descriptor: mergeWithRetainedTypes(desc.name, desc),
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  return [...byName.values()].sort((a, b) => a.descriptor.name.localeCompare(b.descriptor.name));
}

/** Build data/build.json for 18.35363.2 from ion-dist/index.html & source pin. */
export function buildOfficial18BuildMetadata(official18Root, pin = loadOfficial18SourcePin()) {
  const indexHtml = fs.readFileSync(path.join(official18Root, "ion-dist/index.html"), "utf8");
  const tsMatch = indexHtml.match(/data-build-timestamp="([^"]+)"/);
  return {
    observedAt: "2026-12-06T00:00:00.000Z",
    method: "Assembled directly from official Claude Desktop 18.35363.2 ion-dist + app/.vite",
    installedDesktopVersion: pin.version,
    buildId: pin.buildId,
    gitHash: pin.commit,
    buildTimestamp: tsMatch ? tsMatch[1] : "1796348399",
    entry: pin.entry,
    entryStylesheets: pin.entryStylesheets,
    frameShellEntry: pin.frameShellEntry,
  };
}

/** Inject <meta name="i18n-catalogs" data-i18n-catalogs="..." data-i18n-cut=""> into branded ui/index.html. */
export function injectI18nCatalogsMeta(brandedHtml, i18nDir) {
  const locales = fs
    .readdirSync(i18nDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const entries = [];
  for (const name of locales) {
    const locale = name.slice(0, -5);
    const baseHash = sha(fs.readFileSync(path.join(i18nDir, name))).slice(0, 12);
    const dynFile = path.join(i18nDir, "dynamic", name);
    const dynHash = fs.existsSync(dynFile)
      ? sha(fs.readFileSync(dynFile)).slice(0, 12)
      : baseHash;
    entries.push(`${locale}:${baseHash}.${dynHash}`);
  }
  const metaTag = `<meta name="i18n-catalogs" data-i18n-catalogs="${entries.join(",")}" data-i18n-cut="">`;
  if (/<meta\s+name="i18n-catalogs"[^>]*>/.test(brandedHtml)) {
    return brandedHtml.replace(/<meta\s+name="i18n-catalogs"[^>]*>/, metaTag);
  }
  const headIdx = brandedHtml.indexOf("<head>");
  if (headIdx < 0) throw new Error("Missing <head> in official index.html");
  return brandedHtml.slice(0, headIdx + 6) + metaTag + brandedHtml.slice(headIdx + 6);
}

/** Derive main-window/view.html from the branded 18.35363.2 ui/index.html (already has desktopBootPlaceholder). */
export function deriveDesktopBootDocument(brandedIndexHtml) {
  const placeholderExpr =
    "globalThis.desktopBootFeatures&&globalThis.desktopBootFeatures.bootPlaceholder";
  if (
    !brandedIndexHtml.includes(placeholderExpr) ||
    !brandedIndexHtml.includes('id="desktop-boot-drag-strip"')
  ) {
    throw new Error("The pinned 18.35363.2 desktop startup document could not be derived.");
  }
  return brandedIndexHtml
    .replace('data-mode="system"', 'data-mode="system" data-desktop-boot-placeholder')
    .replace(placeholderExpr, '{status:"supported"}');
}

export const nativeHostSources18 = {
  "official-preload.cjs": "app/.vite/build/mainView.js",
  "main-window-preload.cjs": "app/.vite/build/mainWindow.js",
  "quick-window-preload.cjs": "app/.vite/build/quickWindow.js",
  "index.chunk-DwvPO9uL.js": "app/.vite/build/index.chunk-DwvPO9uL.js",
};

export const retainedHostFiles18 = ["code-transcript.cjs", "transcript.cjs"];
export const retainedDataFiles18 = ["capabilities.json", "display-settings.json"];

function checkedDirectory(directory) {
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error("Packaged resource directory must not be a symlink: " + directory);
  }
}

function checkedFile(directory, relative) {
  if (!relative || relative.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Invalid packaged resource path.");
  }
  let current = directory;
  checkedDirectory(current);
  const parts = relative.split("/");
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
      throw new Error("Packaged resource must be an ordinary file: " + relative);
    }
  }
  return fs.readFileSync(current);
}

function requireNames(directory, expected) {
  checkedDirectory(directory);
  const actual = fs.readdirSync(directory).sort();
  if (JSON.stringify(actual) !== JSON.stringify([...expected].sort())) {
    throw new Error(
      `Unexpected packaged resource entries in ${directory}: got [${actual.join(", ")}] expected [${[...expected].sort().join(", ")}]`,
    );
  }
}

function listFiles(directory, prefixPath = "") {
  checkedDirectory(directory);
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefixPath ? prefixPath + "/" + entry.name : entry.name;
    if (entry.isSymbolicLink()) throw new Error("Packaged resource cannot be a symlink: " + relative);
    if (entry.isDirectory()) return listFiles(path.join(directory, entry.name), relative);
    if (!entry.isFile()) throw new Error("Unsupported packaged resource: " + relative);
    return [relative];
  });
}

// A new capture can leave obsolete Next.js chunks in the local source cache.
export function stageOfficialUserContent(source, destination) {
  const manifest = checkedFile(source, "manifest.json");
  fs.mkdirSync(destination, { recursive: true });
  fs.writeFileSync(path.join(destination, "manifest.json"), manifest);
  for (const { file } of JSON.parse(manifest).assets) {
    const bytes = checkedFile(source, file);
    const target = path.join(destination, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
}

/** Verify all shipped native shell, data, window renderers, and isolated preview resources for 18.35363.2. */
export function verifyPackagedOfficialResources(projectRoot, official18Root, options = {}) {
  const pin = options.pin ?? loadOfficial18SourcePin();
  const build = path.join(projectRoot, "build");
  const assembled = options.officialUi ?? path.join(build, "official-ui");
  checkedDirectory(assembled);

  const host = path.join(assembled, "host");
  const data = path.join(assembled, "data");
  const ui = path.join(assembled, "ui");

  requireNames(host, [
    ...Object.keys(nativeHostSources18),
    ...retainedHostFiles18,
    "package.json",
    "window-manager.cjs",
    "claudex-shim.cjs",
  ]);
  requireNames(data, [
    "build.json",
    "native-ipc-contract.json",
    "conversation-protocol.json",
    "capabilities.json",
    "display-settings.json",
    "bootstrap-defaults.json",
    "locale-recovery.json",
    "gated-messages-zh-Hans.json",
    "gated-messages-en-US.json",
    "server-localizations-zh-Hans.json",
    "server-localizations-en-US.json",
  ]);

  // Verify zero ui/i18n/s/ duplication (18.35363.2 uses data-i18n-cut="" directly).
  if (fs.existsSync(path.join(ui, "i18n", "s"))) {
    throw new Error("Redundant ui/i18n/s directory must not be packaged in 18.35363.2.");
  }

  let hostSessionTransfer = false;
  const manifestFile = path.join(assembled, "manifest.json");
  if (fs.existsSync(manifestFile)) {
    try {
      hostSessionTransfer =
        JSON.parse(fs.readFileSync(manifestFile, "utf8")).hostSessionTransfer === true;
    } catch {
      /* manifest verified by caller */
    }
  }
  // Verify host files against 18.35363.2 source pin and retained pin.
  for (const [destName, srcRel] of Object.entries(nativeHostSources18)) {
    const actual = checkedFile(host, destName);
    const raw = fs.readFileSync(path.join(official18Root, srcRel));
    const expected =
      destName === "official-preload.cjs" && hostSessionTransfer
        ? Buffer.from(deriveOfficialUiSessionTransferPreload(raw.toString("utf8")), "utf8")
        : raw;
    if (!actual.equals(expected)) {
      throw new Error("Packaged host file differs from pinned 18.35363.2 source: " + destName);
    }
  }
  for (const name of retainedHostFiles18) {
    const actual = checkedFile(host, name);
    const expected = pin.retained[name];
    if (!expected || actual.length !== expected.bytes || sha(actual) !== expected.sha256) {
      throw new Error("Retained host file checksum mismatch: " + name);
    }
  }
  const hostPkg = JSON.parse(checkedFile(host, "package.json").toString("utf8"));
  if (hostPkg.type !== "commonjs") {
    throw new Error("host/package.json must declare commonjs type.");
  }
  const shim = checkedFile(host, "claudex-shim.cjs");
  const ownedShim = checkedFile(projectRoot, "electron/official-ui/page-shim.cjs");
  if (!shim.equals(ownedShim)) {
    throw new Error("Packaged native shim differs from its source.");
  }
  checkedFile(host, "window-manager.cjs");

  // Verify data files.
  const buildMeta = JSON.parse(checkedFile(data, "build.json").toString("utf8"));
  if (
    buildMeta.installedDesktopVersion !== pin.version ||
    buildMeta.buildId !== pin.buildId ||
    buildMeta.entry !== pin.entry
  ) {
    throw new Error("data/build.json does not match 18.35363.2 source pin.");
  }
  for (const name of retainedDataFiles18) {
    const actual = checkedFile(data, name);
    const expected = pin.retained[name];
    if (!expected || actual.length !== expected.bytes || sha(actual) !== expected.sha256) {
      throw new Error("Retained data file checksum mismatch: " + name);
    }
  }
  const ipcContract = JSON.parse(checkedFile(data, "native-ipc-contract.json").toString("utf8"));
  if (!isDeepStrictEqual(ipcContract, extractNativeIpcContract(official18Root))) {
    throw new Error("data/native-ipc-contract.json differs from the official preload channels.");
  }
  const convProtocol = JSON.parse(checkedFile(data, "conversation-protocol.json").toString("utf8"));
  if (!Array.isArray(convProtocol) || convProtocol.length < 100) {
    throw new Error("data/conversation-protocol.json is incomplete.");
  }
  const protoDefs = new Set();
  const collectProtoDefs = (pkg, list, prefix = "") => {
    for (const item of list ?? []) {
      const full = prefix ? `${prefix}.${item.name}` : pkg ? `${pkg}.${item.name}` : item.name;
      protoDefs.add(full);
      collectProtoDefs(pkg, item.nestedType, full);
      collectProtoDefs(pkg, item.enumType, full);
    }
  };
  for (const row of convProtocol) {
    collectProtoDefs(row.descriptor?.package ?? "", row.descriptor?.messageType);
    collectProtoDefs(row.descriptor?.package ?? "", row.descriptor?.enumType);
  }
  const checkProtoRefs = (fileName, list) => {
    for (const msg of list ?? []) {
      for (const f of msg.field ?? []) {
        if (f.typeName) {
          const tn = f.typeName.replace(/^\./, "");
          if (!tn.startsWith("google.protobuf.") && !protoDefs.has(tn)) {
            throw new Error(`data/conversation-protocol.json dangling type reference ${tn} in ${fileName}`);
          }
        }
      }
      checkProtoRefs(fileName, msg.nestedType);
    }
  };
  for (const row of convProtocol) checkProtoRefs(row.descriptor?.name, row.descriptor?.messageType);
  checkedFile(data, "locale-recovery.json");
  for (const overlayName of [
    "gated-messages-zh-Hans.json",
    "gated-messages-en-US.json",
    "server-localizations-zh-Hans.json",
    "server-localizations-en-US.json",
  ]) {
    const actual = checkedFile(data, overlayName);
    const expected = checkedFile(
      projectRoot,
      path.join("vendor/official-locales/18.35363.2", overlayName),
    );
    if (!actual.equals(expected)) {
      throw new Error(`Packaged data/${overlayName} differs from vendor source.`);
    }
  }
  verifyPackagedBootstrap(assembled);

  // Verify quick-window renderer.
  const quickEntry = path.join(assembled, "quick-window");
  const quickSrcDir = path.join(official18Root, "app/.vite/renderer/quick_window");
  const quickFiles = listFiles(quickSrcDir).sort();
  if (!quickFiles.length || JSON.stringify(listFiles(quickEntry).sort()) !== JSON.stringify(quickFiles)) {
    throw new Error("Packaged Quick Entry resource set mismatch.");
  }
  for (const name of quickFiles) {
    const upstream = fs.readFileSync(path.join(quickSrcDir, name));
    const expected =
      name === "quick-window.html"
        ? Buffer.from(brandedQuickWindow(upstream.toString("utf8")))
        : upstream;
    if (!checkedFile(quickEntry, name).equals(expected)) {
      throw new Error("Packaged Quick Entry resource differs from source: " + name);
    }
  }

  // Verify main-window renderer + view.html.
  const mainWindow = path.join(assembled, "main-window");
  const mainSrcDir = path.join(official18Root, "app/.vite/renderer/main_window");
  const mainFiles = listFiles(mainSrcDir).sort();
  if (
    !mainFiles.length ||
    JSON.stringify(listFiles(mainWindow).sort()) !== JSON.stringify([...mainFiles, "view.html"].sort())
  ) {
    throw new Error("Packaged main window resource set mismatch.");
  }
  for (const name of mainFiles) {
    const upstream = fs.readFileSync(path.join(mainSrcDir, name));
    const expected =
      /^assets\/MainWindowPage-[^/]+\.js$/.test(name)
        ? Buffer.from(brandedDesktopShell(upstream.toString("utf8")))
        : upstream;
    if (!checkedFile(mainWindow, name).equals(expected)) {
      throw new Error("Packaged main window resource differs from source: " + name);
    }
  }
  const expectedView = deriveDesktopBootDocument(checkedFile(ui, "index.html").toString("utf8"));
  if (!checkedFile(mainWindow, "view.html").equals(Buffer.from(expectedView))) {
    throw new Error("Packaged desktop startup document (main-window/view.html) differs from derivation.");
  }

  const addon = path.join(assembled, "quick-access.node");
  if (fs.existsSync(addon)) verifyOfficialQuickAccessAddon(addon);

  // Verify isolated usercontent preview resources.
  const preview = options.userContent ?? path.join(build, "official-usercontent");
  const { assets } = JSON.parse(checkedFile(preview, "manifest.json"));
  const expected = ["manifest.json", "mcp_apps.html", ...assets.map((entry) => entry.file)];
  if (!assets.some((row) => row.path === "/" && row.file === "index.html") ||
      !isDeepStrictEqual(listFiles(preview).sort(), expected.sort())) {
    throw new Error("Packaged user-content resource set mismatch.");
  }
  for (const row of assets) {
    const bytes = checkedFile(preview, row.file);
    if (bytes.length !== row.bytes || sha(bytes) !== row.sha256)
      throw new Error("Packaged preview differs from its capture manifest: " + row.file);
  }
  const mcpApps = checkedFile(preview, "mcp_apps.html");
  const ownedMcpApps = checkedFile(projectRoot, "electron/official-ui/assets/mcp_apps.html");
  if (!mcpApps.equals(ownedMcpApps)) {
    throw new Error("Packaged MCP App sandbox differs from its source.");
  }
}

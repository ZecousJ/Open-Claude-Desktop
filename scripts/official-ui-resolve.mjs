/**
 * Semantic chunk & export resolver for Official Claude Desktop (`18.35363.2+` `ion-dist`).
 *
 * Resolves minified Rolldown ESM chunks and exports by unique semantic fingerprints
 * (fail-closed when cardinality !== 1) instead of scattering fragile chunk hashes
 * across transform scripts and host panels.
 */
import fs from "node:fs";
import path from "node:path";

export function defaultOfficial18Root(projectRoot = process.cwd()) {
  if (process.env.CLAUDEX_OFFICIAL_18_ROOT?.trim()) {
    return path.resolve(process.env.CLAUDEX_OFFICIAL_18_ROOT.trim());
  }
  return path.join(projectRoot, "work/official-18.35363.2");
}

/** Load every `.js` module in `assets/v1` once into an in-memory searchable index. */
export function indexChunkDirectory(assetsV1Dir) {
  const dir = fs.realpathSync(assetsV1Dir);
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".js"))
    .sort();
  const map = new Map();
  for (const file of files) {
    map.set(file, fs.readFileSync(path.join(dir, file), "utf8"));
  }
  return {
    dir,
    files,
    map,
    get: (file) => map.get(file),
    has: (file) => map.has(file),
    set: (file, source) => {
      if (!map.has(file)) files.push(file);
      map.set(file, source);
    },
    entries: () => map.entries(),
  };
}

export function toChunkIndex(indexOrDir) {
  if (typeof indexOrDir === "string") return indexChunkDirectory(indexOrDir);
  if (indexOrDir instanceof Map) {
    const files = [...indexOrDir.keys()].filter((name) => name.endsWith(".js")).sort();
    return {
      dir: null,
      files,
      map: indexOrDir,
      get: (file) => indexOrDir.get(file),
      has: (file) => indexOrDir.has(file),
      set: (file, source) => {
        if (!indexOrDir.has(file)) files.push(file);
        indexOrDir.set(file, source);
      },
      entries: () => indexOrDir.entries(),
    };
  }
  if (indexOrDir && indexOrDir.map instanceof Map) return indexOrDir;
  throw new Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

function matchesSpec(file, source, spec) {
  if (spec.prefix && !file.startsWith(spec.prefix)) return false;
  if (spec.filePattern && !spec.filePattern.test(file)) return false;
  if (spec.includes) {
    for (const needle of spec.includes) {
      if (!source.includes(needle)) return false;
    }
  }
  if (spec.excludes) {
    for (const needle of spec.excludes) {
      if (source.includes(needle)) return false;
    }
  }
  if (spec.matches) {
    for (const pattern of spec.matches) {
      if (!pattern.test(source)) return false;
    }
  }
  if (spec.test && !spec.test(source, file)) return false;
  return true;
}

export function findMatchingChunks(indexOrDir, spec) {
  const index = toChunkIndex(indexOrDir);
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(file, source, spec)) hits.push({ file, source });
  }
  return hits;
}

/** Fail-closed semantic lookup: requires exactly 1 matching chunk. */
export function findUniqueChunk(indexOrDir, spec) {
  const hits = findMatchingChunks(indexOrDir, spec);
  if (hits.length !== 1) {
    const sample = hits
      .slice(0, 6)
      .map((h) => h.file)
      .join(", ");
    throw new Error(
      `Semantic chunk resolution failed for "${spec.label ?? "unnamed"}": expected 1 match, got ${hits.length}${sample ? ` (${sample})` : ""}`,
    );
  }
  return hits[0];
}

/** Fail-closed unique replacement (string or RegExp without global side effects). */
export function replaceUnique(source, before, after, label = "anchor") {
  if (typeof before === "string") {
    const first = source.indexOf(before);
    if (first < 0) throw new Error(`Anchor not found (${label})`);
    if (source.indexOf(before, first + 1) >= 0) {
      throw new Error(`Anchor matched more than once (${label})`);
    }
    const replacement = typeof after === "function" ? after(before) : after;
    return source.slice(0, first) + replacement + source.slice(first + before.length);
  }
  if (before instanceof RegExp) {
    const flags = before.flags.includes("g") ? before.flags : before.flags + "g";
    const regex = new RegExp(before.source, flags);
    const matches = [...source.matchAll(regex)];
    if (matches.length !== 1) {
      throw new Error(
        `Regex anchor expected 1 match, got ${matches.length} (${label})`,
      );
    }
    const match = matches[0];
    const replacement =
      typeof after === "function"
        ? after(...match, match.index, source)
        : match[0].replace(new RegExp(before.source, before.flags.replace("g", "")), after);
    return (
      source.slice(0, match.index) +
      replacement +
      source.slice(match.index + match[0].length)
    );
  }
  throw new Error(`Unsupported anchor type (${label})`);
}

/** Apply an ordered list of `{ name, before, after }` rules fail-closed. */
export function applyRules(source, rules, labelPrefix = "") {
  let output = source;
  for (const rule of rules) {
    const label = labelPrefix ? `${labelPrefix}/${rule.name}` : rule.name;
    output = replaceUnique(output, rule.before, rule.after, label);
  }
  return output;
}

/**
 * Parse every `export{...}` statement (without `from`) in a Rolldown ESM chunk.
 * Returns bidirectional `localToExport` and `exportToLocal` Maps.
 */
export function parseNamedExports(source) {
  const localToExport = new Map();
  const exportToLocal = new Map();
  for (const match of source.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from\b)/g)) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const asMatch = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(trimmed);
      if (asMatch) {
        localToExport.set(asMatch[1], asMatch[2]);
        exportToLocal.set(asMatch[2], asMatch[1]);
      } else if (/^[A-Za-z0-9_$]+$/.test(trimmed)) {
        localToExport.set(trimmed, trimmed);
        exportToLocal.set(trimmed, trimmed);
      }
    }
  }
  return { localToExport, exportToLocal };
}

export function findExportedName(source, localIdentifier, label = localIdentifier) {
  const { localToExport } = parseNamedExports(source);
  const exported = localToExport.get(localIdentifier);
  if (!exported) {
    throw new Error(`Could not find exported alias for local symbol "${localIdentifier}" (${label})`);
  }
  return exported;
}

/**
 * Locate a local identifier via `declarationRegex` (capture group 1 = local name)
 * and return both `{ local, exported }` from the chunk's `export{...}` clause.
 */
export function findExportByPattern(source, declarationRegex, label = "export") {
  const flags = declarationRegex.flags.includes("g")
    ? declarationRegex.flags
    : declarationRegex.flags + "g";
  const matches = [...source.matchAll(new RegExp(declarationRegex.source, flags))];
  if (matches.length !== 1 || !matches[0][1]) {
    throw new Error(
      `Export pattern expected 1 match with group 1, got ${matches.length} (${label})`,
    );
  }
  const local = matches[0][1];
  const exported = findExportedName(source, local, label);
  return { local, exported };
}

/** Canonical semantic fingerprints for core `18.35363.2` `ion-dist/assets/v1` chunks. */
export const officialChunkSpecs = {
  entry: {
    label: "entry",
    prefix: "index-",
    includes: ["UpgradeLayoutRoute", "y1XRP1BJQF", "withSidebar:"],
  },
  vendorFrame: {
    label: "vendorFrame",
    prefix: "vendor-frame-",
    includes: ["createContext", "useSyncExternalStore"],
  },
  vendorAll: {
    label: "vendorAll",
    prefix: "vendor-all-",
    includes: ['displayName="FormattedMessage"'],
  },
  vendorQuery: {
    label: "vendorQuery",
    prefix: "vendor-query-",
    includes: ["QueryClient"],
  },
  vendorZod: {
    label: "vendorZod",
    prefix: "vendor-zod-",
    includes: ["invalid_type"],
  },
  sharedFrame: {
    label: "sharedFrame",
    prefix: "shared-frame-",
    includes: ['"data-cds":"Spark"', '"data-cds":"Skeleton"', '"data-cds":"Button"'],
  },
  localeLoader: {
    label: "localeLoader",
    prefix: "shared-",
    includes: ['meta[name="i18n-catalogs"]', "/i18n/dynamic/", "__DESKTOP_3P_PUBLIC_CONFIG__"],
  },
  authRouting: {
    label: "authRouting",
    prefix: "shared-",
    includes: [
      'identity_verification:"/onboarding"',
      'age_verification:"/age-verification"',
      'pending_invites:"/invites"',
    ],
  },
  brandLogos: {
    label: "brandLogos",
    prefix: "shared-",
    includes: ['"data-cds":"ClaudeLogo"', '"data-cds":"AnthropicLogo"'],
  },
  accountMenu: {
    label: "accountMenu",
    prefix: "shared-",
    includes: ['"data-testid":"user-menu-console"', '"data-testid":"user-menu-button"', 'placement:"above-composer"'],
  },
  sidebarNav: {
    label: "sidebarNav",
    prefix: "shared-",
    includes: ['id:"flask"', "hideFromSidebar", "code-upsell-chorus"],
  },
  modelSelector: {
    label: "modelSelector",
    prefix: "shared-",
    includes: ['"/upgrade?from=model_selector"', 'testId:"billing-settings"', 'testId:"usage-settings"'],
  },
  modelCatalog: {
    label: "modelCatalog",
    prefix: "shared-",
    includes: ['id:"PCrwsn5Duz"', 'type==="desktop_update_required"'],
  },
  contextPopover: {
    label: "contextPopover",
    includes: ['id:"x/GsNfUEi/"', "mx-pad-lg my-xs h-px bg-alpha-2 first:hidden"],
  },
  billingPane: {
    label: "billingPane",
    includes: ["BillingPaneClient:()=>"],
  },
  usagePane: {
    label: "usagePane",
    includes: ["Usage settings are only available on Pro and Max plans"],
  },
  settingsPanes: {
    label: "settingsPanes",
    includes: ["e.BillingPaneClient", "Pt.usage"],
  },
  activityHeatmap: {
    label: "activityHeatmap",
    includes: ["as ActivityHeatmap"],
  },
  headerUpgradePill: {
    label: "headerUpgradePill",
    includes: ["claudified_header_pill_limit_state"],
  },
  artifactMenu: {
    label: "artifactMenu",
    includes: ["artifact.studio.create_menu_opened", "design_artifacts_banner"],
  },
  artifactTemplatesHost: {
    label: "artifactTemplatesHost",
    prefix: "shared-",
    includes: ['("saffron_wren_gable")', ".__built("],
  },
  mcpBootstrap: {
    label: "mcpBootstrap",
    prefix: "shared-",
    includes: ["/mcp/v2/bootstrap"],
  },
  frameShellChrome: {
    label: "frameShellChrome",
    prefix: "frame-shell-chrome-",
    includes: ["chromeCtxBuilder"],
  },
  browserBackdrop: {
    label: "browserBackdrop",
    includes: ["e.isHtmlPreview||e.activeTabUsesBrowserDefaults"],
  },
  progressPrimitive: {
    label: "progressPrimitive",
    includes: ['style:"percent",maximumFractionDigits:0', "Root:", "Indicator:"],
  },
  protobufDescriptors: {
    label: "protobufDescriptors",
    includes: ["FileDescriptorProto"],
  },
  sessionExport: {
    label: "sessionExport",
    includes: ["runSessionExport", "import-zip-choose-file"],
  },
};

/** Additional semantic fingerprints for official UI component chunks re-exported in the barrel. */
export const officialBarrelChunkSpecs = {
  readQuery: {
    label: "readQuery",
    prefix: "shared-",
    includes: ['("Query error",', 'status:"fulfilled"', "refetchInterval"],
  },
  selectField: {
    label: "selectField",
    includes: ['u.mode!=="input"&&u.triggerMode!=="chips"', "reserveErrorLines:"],
  },
  dropdownPrimitive: {
    label: "dropdownPrimitive",
    includes: ["DropdownMenu", "Menu.Trigger"],
    test: (source, file) =>
      file.startsWith("c") &&
      source.includes("Menu") &&
      source.includes("chevron") === false,
  },
  dataTable: {
    label: "dataTable",
    includes: ["getCoreRowModel", "getSortedRowModel"],
    test: (source, file) => file.startsWith("c") && source.includes("tableClassName") === false && source.includes("getRowModel"),
  },
  scheduledPage: {
    label: "scheduledPage",
    includes: ["titleTakesNameStep"],
    test: (source, file) => file.startsWith("c") && source.includes("export{") && source.includes("_8S"),
  },
  pageHeader: {
    label: "pageHeader",
    includes: ['"data-page-header"'],
  },
  keysTable: {
    label: "keysTable",
    includes: ["tableClassName:", "getRowKey", "rowsPerPage"],
  },
  emptyRow: {
    label: "emptyRow",
    includes: ["whitespace-normal break-words text-body text-secondary", "whitespace-normal text-center"],
  },
  apiCard: {
    label: "apiCard",
    includes: ['closest("[data-grid-cell]")', 'closest(\'[data-cds="Card"]\')', "titleEnd:"],
  },
  composer: {
    label: "composer",
    includes: ["data-testid", "composer"],
  },
  qrCode: {
    label: "qrCode",
    includes: ["QRCode"],
  },
  panelSection: {
    label: "panelSection",
    includes: ["titleAccessory:", "isExpanded:", '"data-section-body":""'],
  },
  titleRow: {
    label: "titleRow",
    prefix: "shared-",
    includes: ["titleTakesNameStep", "contentScrollsBehind"],
  },
  markdown: {
    label: "markdown",
    includes: ["blockCitations:", "rubyAnnotations:", '"phone-number":'],
  },
  remoteImage: {
    label: "remoteImage",
    includes: ['id:"+0zv6gS/c6"', "allowDontAskAgain:"],
  },
  confirmExternalLink: {
    label: "confirmExternalLink",
    prefix: "shared-",
    includes: ["hasPunycode", "hasUserinfo", "trustScope:"],
  },
  statusPrimitive: {
    label: "statusPrimitive",
    includes: ["ctaBusy", "ctaLabel", "onCtaClick"],
  },
  usageMeter: {
    label: "usageMeter",
    includes: ["col-span-2 @xl:col-span-1", "minmax(0,28.25rem)"],
  },
  spendFormat: {
    label: "spendFormat",
    includes: ["preferWholeNumber", "minimumFractionDigits"],
  },
  spendAmount: {
    label: "spendAmount",
    includes: ["acceptDecimalComma", 'id:"ASNc/hnKox"'],
  },
  tablePrimitives: {
    label: "tablePrimitives",
    includes: ["stickyHeader:", "includeBorder:", "hoverable:", "isLinkCell:", "h-control truncate px-md"],
  },
  healthMetricHost: {
    label: "healthMetricHost",
    includes: ["ManagePortalPageBody", "tooltipLabel:", 'neutral:"text-secondary"'],
  },
  elicitationHost: {
    label: "elicitationHost",
    includes: ["requestedSchema", "serverName", "queueDepth"],
  },
};

/** Resolve all canonical chunks in one pass over the index. */
export function resolveOfficialChunks(indexOrDir, extraSpecs = {}) {
  const index = toChunkIndex(indexOrDir);
  const specs = { ...officialChunkSpecs, ...extraSpecs };
  const resolved = {};
  for (const [key, spec] of Object.entries(specs)) {
    resolved[key] = findUniqueChunk(index, spec).file;
  }
  return resolved;
}

/**
 * Generate the deterministic split ESM barrels (`claudex-official-exports.js` core
 * plus route-scoped barrels) by semantically resolving every official chunk & export alias.
 */
export function generateOfficialExportsBarrel(indexOrDir) {
  const index = toChunkIndex(indexOrDir);
  const core = resolveOfficialChunks(index);

  const read = (file) => index.get(file);
  const exp = (file, regex, label) => findExportByPattern(read(file), regex, label).exported;
  const pick = (spec) => findUniqueChunk(index, spec).file;

  const vendorFrame = core.vendorFrame;
  const vfSrc = read(vendorFrame);
  const reactBlockMatch = vfSrc.match(/([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\.Children,[^;]+useSyncExternalStore[^;]*;/);
  if (!reactBlockMatch) throw new Error("Could not locate React binding block in vendorFrame");
  const reactBlock = reactBlockMatch[0];
  const reactObj = reactBlockMatch[2];
  const reactExport = (prop) => {
    const m = reactBlock.match(new RegExp(`\\b([A-Za-z0-9_$]+)=${reactObj}\\.${prop}\\b`));
    if (!m) throw new Error(`Could not locate React.${prop} binding in vendorFrame`);
    return findExportedName(vfSrc, m[1], `vendorFrame.${prop}`);
  };
  const jsxBlockMatch = vfSrc.match(/([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\.Fragment,[A-Za-z0-9_$]+=\2\.jsx,[A-Za-z0-9_$]+=\2\.jsxs;/);
  if (!jsxBlockMatch) throw new Error("Could not locate jsx-runtime binding block in vendorFrame");
  const jsxBlock = jsxBlockMatch[0];
  const jsxObj = jsxBlockMatch[2];
  const jsxExport = (prop) => {
    const m = jsxBlock.match(new RegExp(`\\b([A-Za-z0-9_$]+)=${jsxObj}\\.${prop}\\b`));
    if (!m) throw new Error(`Could not locate jsx-runtime.${prop} binding in vendorFrame`);
    return findExportedName(vfSrc, m[1], `vendorFrame.${prop}`);
  };

  const vendorAll = core.vendorAll;
  const vendorQuery = core.vendorQuery;
  const sharedFrame = core.sharedFrame;
  const localeLoader = core.localeLoader;
  const authRouting = core.authRouting;
  const brandLogos = core.brandLogos;
  const modelCatalog = core.modelCatalog;
  const mcpBootstrap = core.mcpBootstrap;
  const activityHeatmap = core.activityHeatmap;
  const progressPrimitive = core.progressPrimitive;

  const readQuery = pick({
    label: "readQuery",
    prefix: "shared-",
    includes: ['("Query error",', 'status:"fulfilled"', "queryFn:"],
    excludes: ['id:"PCrwsn5Duz"'],
  });
  const selectField = pick({
    label: "selectField",
    includes: ['mode!=="input"', 'triggerMode!=="chips"', "reserveErrorLines:"],
  });
  const dropdownPrimitive = pick({
    label: "dropdownPrimitive",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ['trigger==="chevron"', 'icon:"CaretDown"'],
  });
  const dataTable = pick({
    label: "dataTable",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ['of {total}"', "getHeaderGroups", "getRowModel"],
  });
  const scheduledPage = pick({
    label: "scheduledPage",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ['"data-scrolls-under-page-header"', '"data-page-under-frame"'],
  });
  const pageHeader = pick({
    label: "pageHeader",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ['"data-cds":"PageHeader"', '"data-band"'],
  });
  const keysTable = pick(officialBarrelChunkSpecs.keysTable);
  const emptyRow = pick(officialBarrelChunkSpecs.emptyRow);
  const apiCard = pick(officialBarrelChunkSpecs.apiCard);
  const composer = pick({
    label: "composer",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ["focusAfterRemove:", "onPreview:"],
  });
  const qrCode = pick({
    label: "qrCode",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ['displayName="QRCodeSVG"'],
  });
  const panelSection = pick(officialBarrelChunkSpecs.panelSection);
  const titleRow = pick(officialBarrelChunkSpecs.titleRow);
  const markdown = pick(officialBarrelChunkSpecs.markdown);
  const remoteImage = pick(officialBarrelChunkSpecs.remoteImage);
  const confirmExternalLink = pick(officialBarrelChunkSpecs.confirmExternalLink);
  const statusPrimitive = pick({
    label: "statusPrimitive",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ['error:"ObjectAlert"', 'locked:"HandLock"'],
  });
  const usageMeter = pick(officialBarrelChunkSpecs.usageMeter);
  const spendFormat = pick({
    label: "spendFormat",
    filePattern: /^c[0-9a-f]{8}-/,
    includes: ["Intl.getCanonicalLocales", "showIncluded:", "taxLabel:"],
  });
  const spendAmount = pick(officialBarrelChunkSpecs.spendAmount);
  const tablePrimitives = pick(officialBarrelChunkSpecs.tablePrimitives);
  const healthMetricHost = pick(officialBarrelChunkSpecs.healthMetricHost);
  const elicitationHost = pick(officialBarrelChunkSpecs.elicitationHost);

  const reactBindings = [
    ["Component", reactExport("Component")],
    ["Fragment", jsxExport("Fragment")],
    ["Suspense", reactExport("Suspense")],
    ["createContext", reactExport("createContext")],
    ["createElement", reactExport("createElement")],
    ["forwardRef", reactExport("forwardRef")],
    ["lazy", reactExport("lazy")],
    ["memo", reactExport("memo")],
    ["useCallback", reactExport("useCallback")],
    ["useContext", reactExport("useContext")],
    ["useEffect", reactExport("useEffect")],
    ["useId", reactExport("useId")],
    ["useLayoutEffect", reactExport("useLayoutEffect")],
    ["useMemo", reactExport("useMemo")],
    ["useRef", reactExport("useRef")],
    ["useState", reactExport("useState")],
    ["useSyncExternalStore", reactExport("useSyncExternalStore")],
    ["jsx", jsxExport("jsx")],
    ["jsxs", jsxExport("jsxs")],
  ];

  const intlUseIntl = exp(
    vendorAll,
    /function\s+([A-Za-z0-9_$]+)\(\)\{let\s+[a-z]=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);return\s+[A-Za-z0-9_$]+\([a-z]\),[a-z]\}(?=var\s+[A-Za-z0-9_$]+=function\([a-z]\)\{return\s+[a-z]\.formatDate="FormattedDate")/,
    "vendorAll.useIntl",
  );
  const intlFormattedMessage = exp(
    vendorAll,
    /([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+,[A-Za-z0-9_$]+\);[A-Za-z0-9_$]+\.displayName="MemoizedFormattedMessage"/,
    "vendorAll.FormattedMessage",
  );
  const intlFormattedDate = exp(
    vendorAll,
    /([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\("formatDate"\)/,
    "vendorAll.FormattedDate",
  );

  const queryUseClient = exp(
    vendorQuery,
    /\b([A-Za-z0-9_$]+)=[a-z]=>\{let\s+[a-z]=[a-z]\([A-Za-z0-9_$]+\);if\([a-z]\)return\s+[a-z];if\(![a-z]\)throw Error\("No QueryClient set/,
    "vendorQuery.useQueryClient",
  );

  const sfBadge = exp(sharedFrame, /var\s+([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+;function\s+[A-Za-z0-9_$]+\(e\)\{let \$=J9\(3\),t=[A-Za-z0-9_$]+\(\)==="rtl"\?"left":"right"/, "sharedFrame.Badge");
  const sfBanner = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{variant:t,title:n,icon:i,action:a,actionAlign:/, "sharedFrame.Banner");
  const sfButton = exp(sharedFrame, /\b([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\(\(e,t\)=>\{let \$=J9\(\d+\),\{variant:n,size:r,icon:i,iconOnly:a,iconPosition:o,tooltip:s,tooltipSide:/, "sharedFrame.Button");
  const sfCard = exp(sharedFrame, /var\s+([A-Za-z0-9_$]+)=Object\.assign\([A-Za-z0-9_$]+,\{Link:[A-Za-z0-9_$]+,Media:[A-Za-z0-9_$]+\}\);function\s+[A-Za-z0-9_$]+\(\)\{return/, "sharedFrame.Card");
  const sfConfirmDialog = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{open:t,onOpenChange:n,title:[a-z],description:[a-z],confirmLabel:/, "sharedFrame.ConfirmDialog");
  const sfDensity = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{mode:t,platform:n,font:r,fontMono:i,pageBackground:/, "sharedFrame.Density");
  const sfDialog = exp(sharedFrame, /var\s+([A-Za-z0-9_$]+)=\{Root:[A-Za-z0-9_$]+,Trigger:[A-Za-z0-9_$]+,Popup:[A-Za-z0-9_$]+,Backdrop:[A-Za-z0-9_$]+,Header:[A-Za-z0-9_$]+,Title:[A-Za-z0-9_$]+,Description:[A-Za-z0-9_$]+,Footer:[A-Za-z0-9_$]+,Close:[A-Za-z0-9_$]+,CloseButton:[A-Za-z0-9_$]+,ConfirmDiscard:/, "sharedFrame.Dialog");
  const sfDisclosure = exp(sharedFrame, /var\s+([A-Za-z0-9_$]+)=\{Root:[A-Za-z0-9_$]+,Trigger:[A-Za-z0-9_$]+,Panel:[A-Za-z0-9_$]+\};function\s+[A-Za-z0-9_$]+\(e\)\{return![A-Za-z0-9_$]+\(e\)/, "sharedFrame.Disclosure");
  const sfIcon = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\);if\(e\.customIcon\)/, "sharedFrame.Icon");
  const sfLink = (() => {
    const m = read(sharedFrame).match(/\b([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\(\(e,t\)=>\{let \$=J9\(\d+\),\{className:n,children:r,icon:i,iconPosition:a,external:/);
    if (!m) throw new Error("Could not find Link definition in sharedFrame");
    const alias = read(sharedFrame).match(new RegExp(`\\b([A-Za-z0-9_$]+)=${m[1]}\\b`));
    const local = alias ? alias[1] : m[1];
    return findExportedName(read(sharedFrame), local, "sharedFrame.Link");
  })();
  const sfMenu = exp(sharedFrame, /\b([A-Za-z0-9_$]+)=Object\.assign\([A-Za-z0-9_$]+,\{Root:[A-Za-z0-9_$]+,Bar:[A-Za-z0-9_$]+,Trigger:[A-Za-z0-9_$]+,TriggerButton:[A-Za-z0-9_$]+,Popup:[A-Za-z0-9_$]+,Item:[A-Za-z0-9_$]+,Separator:/, "sharedFrame.Menu");
  const sfSegmentedControl = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{segments:t,value:n,onChange:[a-z],size:[a-z],fullWidth:/, "sharedFrame.SegmentedControl");
  const sfSkeleton = exp(sharedFrame, /var\s+([A-Za-z0-9_$]+)=Object\.assign\([A-Za-z0-9_$]+,\{Rows:[A-Za-z0-9_$]+,Chip:[A-Za-z0-9_$]+,Lines:[A-Za-z0-9_$]+,Block:/, "sharedFrame.Skeleton");
  const sfSwitch = (() => {
    const idx = read(sharedFrame).indexOf('"data-cds":"Switch"');
    if (idx < 0) throw new Error("Switch not found in sharedFrame");
    const matches = [...read(sharedFrame).slice(Math.max(0, idx - 4500), idx).matchAll(/\b([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\(\(\s*[a-z]\s*,\s*[a-z]\s*\)=>/g)];
    if (!matches.length) throw new Error("Switch declarator not found in sharedFrame");
    return findExportedName(read(sharedFrame), matches[matches.length - 1][1], "sharedFrame.Switch");
  })();
  const sfTextInputInfo = findExportByPattern(read(sharedFrame), /\b([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\(\(e,t\)=>\{let \$=J9\(\d+\),n,i,a,o,s,c,l,u,d,f,p,m;J1\(\$,0,e\)\?\(\{className:n,size:u,fullWidth:p,/, "sharedFrame.TextInput");
  const sfTextInput = sfTextInputInfo.exported;
  const sfTextField = exp(sharedFrame, new RegExp(`\\b([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\\(\\(e,t\\)=>\\{let \\$=J9\\(\\d+\\),n,r,i,a,o,s,c;J1\\(\\$,0,e\\)\\?\\(\\{label:a,hint:i,error:n,reserveErrorLines:[^;]+;let l=N3\\(\\$,8,t,o,c,0\\)\\|\\|\\(\\$\\[11\\]=[A-Za-z0-9_$]+\\(${sfTextInputInfo.local},\\{ref:t,required:o,\\.\\.\\.c\\}\\)\\)`), "sharedFrame.TextField");
  const sfTooltip = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{content:t,open:n,anchor:r,triggerRef:i,children:a\}=e[^}]{0,600}data-base-ui-tooltip-trigger/, "sharedFrame.Tooltip");
  const sfOpenWindow = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\([a-z],[a-z],[a-z]="_blank",[a-z]="noopener"\)/, "sharedFrame.openWindow");
  const sfUseWindow = exp(sharedFrame, /function\s+([A-Za-z0-9_$]+)\(\)\{return\s+[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\)\}function\s+[A-Za-z0-9_$]+\(\)\{let\s+[a-z]=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\),[a-z]=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\),[a-z]=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);return\s+[a-z]\?\?\([a-z]\?void 0:[a-z]\)\}/, "sharedFrame.useWindow");

  const useAccountExp = exp(authRouting, /\b([A-Za-z0-9_$]+)=\(\)=>\{let\s+e=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);if\(!e\)throw[^;]{0,140}Must call inside CurrentAccountProvider[^;]*;return e\}/, "authRouting.useAccount");
  const useReadQueryExp = exp(readQuery, /\b([A-Za-z0-9_$]+)=\(e,t,n\)=>[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\(e,t,n\)\);function\s+[A-Za-z0-9_$]+\(e,t\)\{return\s+[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\(e,t\)\)\}var\s+[A-Za-z0-9_$]+=\(e,t,n\)=>\{let \$=J9\(2\),r=[A-Za-z0-9_$]+\("Query error"/, "readQuery.useReadQuery");
  const useNoticesExp = exp(localeLoader, /function\s+([A-Za-z0-9_$]+)\(\)\{let\s+e=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);if\(!e\)throw[^;]{0,140}Must be called within ErrorsProvider[^;]*;return e\}/, "localeLoader.useNotices");
  const useDocsExp = exp(modelCatalog, /function\s+([A-Za-z0-9_$]+)\(e,t\)\{let \$=J9\(\d+\),n=t===void 0\|\|t,\{activeOrganization:r\}=[^;]{0,220}\/projects\/\$\{e\}\/docs`/, "modelCatalog.useDocs");
  const useFilesExp = exp(modelCatalog, /function\s+([A-Za-z0-9_$]+)\(e,t\)\{let \$=J9\(\d+\),n=t===void 0\|\|t,\{activeOrganization:r\}=[^;]{0,300};return\s+[A-Za-z0-9_$]+\(`\/api\/organizations\/\$\{[a-z]\}\/projects\/\$\{e\}\/files`/, "modelCatalog.useFiles");

  const settingsSectionExp = exp(brandLogos, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{title:t,description:n,action:r,titleAdornment:/, "brandLogos.SettingsSection");
  const settingsNestExp = exp(brandLogos, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{children:t,padding:n,className:r\}=e,i=n===void 0\?"md":n,a=`rounded-card ring-1 ring-inset ring-alpha-2/, "brandLogos.SettingsNest");
  const settingsRowExp = exp(brandLogos, /function\s+([A-Za-z0-9_$]+)\(e\)\{return\s+[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\)\?\.\(e\)\?\?[A-Za-z0-9_$]+\([A-Za-z0-9_$]+,\{\.\.\.e\}\)\}function\s+[A-Za-z0-9_$]+\(e\)\{let \$=J9\(\d+\),\{leading:t,label:n,labelAdornment:r,description:i,control:a,[^}]{0,120}controlWrapsBelow:/, "brandLogos.SettingsRow");

  const refreshConnectorExp = exp(mcpBootstrap, /function\s+([A-Za-z0-9_$]+)\([a-z],[a-z]=\{\}\)\{let\{serverUuid:[^;]{0,280}\/mcp\/v2\/bootstrap/, "mcpBootstrap.refreshConnectorTools");

  const selectExp = exp(selectField, /function\s+([A-Za-z0-9_$]+)\([^)]*\)\{let \$=J9\(\d+\),[^}]{0,260}reserveErrorLines:/, "selectField.Select");
  const progressExp = exp(progressPrimitive, /\b([A-Za-z0-9_$]+)=\{Root:[A-Za-z0-9_$]+,Label:[A-Za-z0-9_$]+,Value:[A-Za-z0-9_$]+,Track:[A-Za-z0-9_$]+,Indicator:/, "progressPrimitive.Progress");
  const dropdownExp = parseNamedExports(read(dropdownPrimitive)).exportToLocal.has("t") ? "t" : (() => { throw new Error("Dropdown export t not found"); })();
  const dataTableExp = parseNamedExports(read(dataTable)).exportToLocal.has("t") ? "t" : (() => { throw new Error("DataTable export t not found"); })();
  const scheduledPageExp = parseNamedExports(read(scheduledPage)).exportToLocal.has("t") ? "t" : (() => { throw new Error("ScheduledPage export t not found"); })();
  const pageHeaderExp = parseNamedExports(read(pageHeader)).exportToLocal.has("t") ? "t" : (() => { throw new Error("PageHeader export t not found"); })();
  const keysTableExp = exp(keysTable, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(2\);return\s+N1\(\$,0,e,0\)\|\|\(\$\[1\]=[a-z]\([A-Za-z0-9_$]+,\{\.\.\.e,tableClassName:/, "keysTable.KeysTable");
  const emptyRowExp = exp(emptyRow, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(1\),\{children:t\}=e;return\s+G1\(\$,0,[a-z]\("div","whitespace-normal break-words text-body text-secondary",t\)\)\}/, "emptyRow.EmptyRow");
  const apiCardExp = exp(apiCard, /function\s+([A-Za-z0-9_$]+)\([^)]*\)\{let \$=J9\(\d+\),\{href:[a-z],title:[a-z],titleEnd:[a-z],description:/, "apiCard.ApiCard");
  const composerExp = parseNamedExports(read(composer)).exportToLocal.has("t") ? "t" : (() => { throw new Error("Composer export t not found"); })();
  const qrCodeExp = parseNamedExports(read(qrCode)).exportToLocal.has("t") ? "t" : (() => { throw new Error("QrCode export t not found"); })();
  const panelSectionExp = exp(panelSection, /function\s+([A-Za-z0-9_$]+)\([a-z]\)\{let \$=J9\(\d+\),\{title:[a-z],titleAs:[a-z],titleId:[a-z],titleRef:[a-z],titleAccessory:/, "panelSection.PanelSection");
  const titleRowExp = exp(titleRow, /function\s+([A-Za-z0-9_$]+)\([a-z]\)\{let \$=J9\(\d+\),[^;]+;J1\(\$,0,[a-z]\)\?\(\{children:[a-z],overlay:[a-z],trailing:[a-z],hideGradient:[a-z],contentScrollsBehind:/, "titleRow.TitleRow");
  const markdownExp = exp(markdown, /\b([A-Za-z0-9_$]+)=[a-z]\([a-z]=>\{let \$=J9\(\d+\),\{text:[a-z],blockCitations:[a-z],normalizationMode:[a-z],dialect:[a-z],[^}]{0,80}rubyAnnotations:/, "markdown.Markdown");
  const remoteImageExp = exp(remoteImage, /var\s+([A-Za-z0-9_$]+)=e=>\{let \$=J9\(\d+\),[^}]{0,160}src:[a-z],allowDontAskAgain:/, "remoteImage.RemoteImage");
  const confirmExternalLinkExp = exp(confirmExternalLink, /var\s+([A-Za-z0-9_$]+)=e=>\{let \$=J9\(6\),t,n;J1\(\$,0,e\)\?\(\{isOpen:n,\.\.\.t\}=e/, "confirmExternalLink.ConfirmExternalLink");
  const statusExp = parseNamedExports(read(statusPrimitive)).exportToLocal.has("t") ? "t" : (() => { throw new Error("Status export t not found"); })();
  const usageMeterExp = exp(usageMeter, /function\s+([A-Za-z0-9_$]+)\(e\)\{let \$=J9\(\d+\),\{name:[a-z],caption:[a-z],meter:[a-z],value:[a-z]\}=e/, "usageMeter.UsageMeter");
  const spendFormatExp = exp(spendFormat, /function\s+([A-Za-z0-9_$]+)\(e,t,\{preferWholeNumber:/, "spendFormat.formatSpendAmount");
  const useSpendAmountExp = exp(spendAmount, /function\s+([A-Za-z0-9_$]+)\([^)]*\)\{let \$=J9\(\d+\),\{currency:[a-z],format:[a-z],onEdit:/, "spendAmount.useSpendAmount");
  const useSpendAmountErrorsExp = exp(spendAmount, /function\s+([A-Za-z0-9_$]+)\(\)\{let \$=J9\(7\),e=[a-z]\(\),t=J1\(\$,0,e\)\?K1\(\$,0,e,e\.formatMessage\(\{defaultMessage:"Enter an amount",id:"ASNc\/hnKox"\}\)\)/, "spendAmount.useSpendAmountErrors");

  const tableExp = exp(tablePrimitives, /\b([A-Za-z0-9_$]+)=[a-z]\(\(e,t\)=>\{let \$=J9\(\d+\),n,r,i,a,s;J1\(\$,0,e\)\?\(\{className:n,fixed:a,flush:s,dividers:r,\.\.\.i\}=e/, "table.Table");
  const tableHeaderExp = exp(tablePrimitives, /\b([A-Za-z0-9_$]+)=[a-z]\(\(e,t\)=>\{let \$=J9\(\d+\),n,r,i,c;J1\(\$,0,e\)\?\(\{className:r,stickyHeader:c,children:n,\.\.\.i\}=e/, "table.TableHeader");
  const tableRowExp = exp(tablePrimitives, /\b([A-Za-z0-9_$]+)=[a-z]\(\(e,t\)=>\{let \$=J9\(\d+\),n,r,i,a;J1\(\$,0,e\)\?\(\{className:n,hoverable:a,clickable:r,\.\.\.i\}=e/, "table.TableRow");
  const tableBodyExp = exp(tablePrimitives, /\b([A-Za-z0-9_$]+)=[a-z]\(\(e,t\)=>\{let \$=J9\(\d+\),n,r,i;J1\(\$,0,e\)\?\(\{className:n,includeBorder:i,\.\.\.r\}=e/, "table.TableBody");
  const tableHeadingExp = exp(tablePrimitives, /\b([A-Za-z0-9_$]+)=[a-z]\(\(e,t\)=>\{let \$=J9\(9\),n,r;J1\(\$,0,e\)\?\(\{className:n,\.\.\.r\}=e/, "table.TableHeading");
  const tableCellExp = exp(tablePrimitives, /\b([A-Za-z0-9_$]+)=[a-z]\(\(r,i\)=>\{let \$=J9\(\d+\),a,c,l,u,d,p,m,g;J1\(\$,0,r\)\?\(\{className:c,interactive:u,isLinkCell:d/, "table.TableCell");

  const header =
    "// Generated by Claudex official-ui-resolve.mjs — do not hand-edit chunk hashes.";
  const coreLines = [
    header,
    `import { ${reactBindings.map(([alias, expName]) => `${expName} as ${alias}`).join(", ")} } from "./${vendorFrame}";`,
    `import { ${sfBanner} as _ClaudexBanner } from "./${sharedFrame}";`,
    `import * as _ClaudexAuth from "./${authRouting}";`,
    "",
    `export { ${reactBindings.map(([alias]) => alias).join(", ")} };`,
    `export { ${intlUseIntl} as useIntl, ${intlFormattedMessage} as FormattedMessage, ${intlFormattedMessage} as Message, ${intlFormattedDate} as FormattedDate } from "./${vendorAll}";`,
    `export { ${queryUseClient} as useQueryClient } from "./${vendorQuery}";`,
    `export { ${sfBadge} as Badge, ${sfBanner} as Banner, ${sfBanner} as Notice, ${sfButton} as Button, ${sfCard} as Card, ${sfConfirmDialog} as ConfirmDialog, ${sfDensity} as Density, ${sfDialog} as Dialog, ${sfDisclosure} as Disclosure, ${sfIcon} as Icon, ${sfLink} as Link, ${sfMenu} as Menu, ${sfSegmentedControl} as SegmentedControl, ${sfSkeleton} as Skeleton, ${sfSwitch} as Switch, ${sfTextField} as TextField, ${sfTextInput} as TextInput, ${sfTooltip} as Tooltip, ${sfOpenWindow} as openWindow, ${sfUseWindow} as useWindow } from "./${sharedFrame}";`,
    `export { ${settingsSectionExp} as SettingsSection, ${settingsSectionExp} as Section, ${settingsNestExp} as SettingsNest, ${settingsRowExp} as SettingsRow } from "./${brandLogos}";`,
    `export { ${useAccountExp} as useAccount } from "./${authRouting}";`,
    `export { ${useReadQueryExp} as useReadQuery, ${useReadQueryExp} as useGet } from "./${readQuery}";`,
    `export { ${useNoticesExp} as useNotices, ${useNoticesExp} as useToasts } from "./${localeLoader}";`,
    `export { ${useDocsExp} as useDocs, ${useFilesExp} as useFiles } from "./${modelCatalog}";`,
    `export { ${refreshConnectorExp} as refreshConnectorTools, ${refreshConnectorExp} as Aw } from "./${mcpBootstrap}";`,
    `export { ${titleRowExp} as TitleRow } from "./${titleRow}";`,
    `export { ${confirmExternalLinkExp} as ConfirmExternalLink } from "./${confirmExternalLink}";`,
    'export const memorySettingsKey = "memory_settings";',
    'export const syncQueryName = "project_sync_list";',
    "export const ClaudexProjectAccount = _ClaudexAuth.ClaudexProjectAccount ?? (({ children }) => children);",
    "export function StatusBanner({ kind, action, onDismiss, dismissLabel, children }) {",
    '  return jsx(_ClaudexBanner, { variant: kind === "status" ? "neutral" : "danger", role: "alert", onDismiss, dismissLabel, action, children });',
    "}",
    "export default { Component, Fragment, Suspense, createContext, createElement, forwardRef, lazy, memo, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore };",
    "",
  ];

  const markdownLines = [
    header,
    `export { ${markdownExp} as Markdown } from "./${markdown}";`,
    `export { ${remoteImageExp} as RemoteImage } from "./${remoteImage}";`,
    "",
  ];

  const usageLines = [
    header,
    `export { ${selectExp} as Select } from "./${selectField}";`,
    `export { ${progressExp} as Progress } from "./${progressPrimitive}";`,
    `export { ${dropdownExp} as Dropdown } from "./${dropdownPrimitive}";`,
    `export { ${dataTableExp} as DataTable } from "./${dataTable}";`,
    `export { ${statusExp} as Status } from "./${statusPrimitive}";`,
    `export { ${usageMeterExp} as UsageMeter } from "./${usageMeter}";`,
    `export { ${spendFormatExp} as formatSpendAmount } from "./${spendFormat}";`,
    `export { ${useSpendAmountExp} as useSpendAmount, ${useSpendAmountErrorsExp} as useSpendAmountErrors } from "./${spendAmount}";`,
    "",
  ];

  const apiLines = [
    header,
    `export { ${scheduledPageExp} as ScheduledPage } from "./${scheduledPage}";`,
    `export { ${pageHeaderExp} as PageHeader } from "./${pageHeader}";`,
    `export { ${keysTableExp} as KeysTable } from "./${keysTable}";`,
    `export { ${emptyRowExp} as EmptyRow } from "./${emptyRow}";`,
    `export { ${apiCardExp} as ApiCard } from "./${apiCard}";`,
    "",
  ];

  const statusLines = [
    header,
    `import { ${jsxExport("jsx")} as jsx } from "./${vendorFrame}";`,
    `import * as _ClaudexHeatmap from "./${activityHeatmap}";`,
    `import * as _ClaudexHealth from "./${healthMetricHost}";`,
    `export { ${scheduledPageExp} as ScheduledPage } from "./${scheduledPage}";`,
    `export { ${pageHeaderExp} as PageHeader } from "./${pageHeader}";`,
    `export { ${tableExp} as Table, ${tableHeaderExp} as TableHeader, ${tableRowExp} as TableRow, ${tableBodyExp} as TableBody, ${tableHeadingExp} as TableHeading, ${tableCellExp} as TableCell } from "./${tablePrimitives}";`,
    "export const CellChartContainer = _ClaudexHeatmap.CellChartContainer ?? (({ children }) => children);",
    "export const Heatmap = _ClaudexHeatmap.Heatmap ?? _ClaudexHeatmap.ActivityHeatmap;",
    "export const HealthMetric = _ClaudexHealth.HealthMetric ?? (({ label, value }) => jsx('div', { children: `${label}: ${value}` }));",
    "",
  ];

  const dispatchLines = [
    header,
    `import * as _ClaudexElicitation from "./${elicitationHost}";`,
    `export { ${scheduledPageExp} as ListPage } from "./${scheduledPage}";`,
    `export { ${composerExp} as Composer } from "./${composer}";`,
    `export { ${qrCodeExp} as QrCode } from "./${qrCode}";`,
    `export { ${panelSectionExp} as PanelSection } from "./${panelSection}";`,
    `export { ${markdownExp} as Markdown } from "./${markdown}";`,
    "export const ElicitationForm = _ClaudexElicitation.claudexElicitationForm ?? (() => null);",
    "export const ElicitationLink = _ClaudexElicitation.claudexElicitationLink ?? (() => null);",
    "",
  ];

  const barrels = {
    "claudex-official-exports.js": coreLines.join("\n"),
    "claudex-official-markdown-exports.js": markdownLines.join("\n"),
    "claudex-official-usage-exports.js": usageLines.join("\n"),
    "claudex-official-api-exports.js": apiLines.join("\n"),
    "claudex-official-status-exports.js": statusLines.join("\n"),
    "claudex-official-dispatch-exports.js": dispatchLines.join("\n"),
  };

  return {
    code: barrels["claudex-official-exports.js"],
    barrels,
    chunks: {
      ...core,
      readQuery,
      selectField,
      dropdownPrimitive,
      dataTable,
      scheduledPage,
      pageHeader,
      keysTable,
      emptyRow,
      apiCard,
      composer,
      qrCode,
      panelSection,
      titleRow,
      markdown,
      remoteImage,
      confirmExternalLink,
      statusPrimitive,
      usageMeter,
      spendFormat,
      spendAmount,
      tablePrimitives,
      healthMetricHost,
      elicitationHost,
    },
  };
}

function collectStaticModuleImports(source) {
  const imports = [];
  const re =
    /(?:^|[;}\n])\s*(?:import|export)\s*(?:(?:\*\s*(?:as\s+[A-Za-z0-9_$]+\s*)?|\{[^}]*\}|[A-Za-z0-9_$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s*as\s+[A-Za-z0-9_$]+))?)\s*from\s*)?["']\.\/([^"']+\.js)["']/g;
  for (const match of source.matchAll(re)) imports.push(match[1]);
  return imports;
}

export function assertCoreExportsBarrelZeroExtraChunks(indexOrDir, barrel) {
  const index = toChunkIndex(indexOrDir);
  const entry = barrel.chunks.entry;
  const walk = (startFiles) => {
    const seen = new Set();
    const stack = [...startFiles];
    while (stack.length > 0) {
      const file = stack.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      const src =
        file === "claudex-official-exports.js"
          ? barrel.code
          : index.get(file);
      if (typeof src !== "string") continue;
      for (const target of collectStaticModuleImports(src)) {
        if (!seen.has(target)) stack.push(target);
      }
    }
    return seen;
  };
  const entryGraph = walk([entry]);
  const coreGraph = walk(["claudex-official-exports.js"]);
  const extra = [...coreGraph].filter(
    (file) => file !== "claudex-official-exports.js" && !entryGraph.has(file),
  );
  if (extra.length > 0) {
    throw new Error(
      `claudex-official-exports.js must not statically pull chunks outside ${entry} (found ${extra.length} extra: ${extra.slice(0, 8).join(", ")})`,
    );
  }
}

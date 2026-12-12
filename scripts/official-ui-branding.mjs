import fs from "node:fs";

const mark = fs.readFileSync(
  new URL("../public-web/favicon.svg", import.meta.url),
  "utf8",
);
const [, viewBox] = mark.match(/viewBox="([^"]+)"/);
const paths = [...mark.matchAll(/<path d="([^"]+)"\/>/g)].map(([, d]) => d);
const markGroup = mark.match(/<g[\s\S]*?<\/g>/)[0];

export const officialBrandImages = {
  "images/claude_spark_icon_clay_bg.svg": "build/icon.svg",
  "images/icon-512x512.png": "build/icon.iconset/icon_512x512.png",
};

const sourcePin = JSON.parse(
  fs.readFileSync(new URL("./official-ui-source-pin.json", import.meta.url), "utf8"),
);

export function brandedOfficialDocument(html) {
  let out = html
    .replace('data-build-id="spa-dev"', `data-build-id="${sourcePin.buildId}"`)
    .replace('data-git-hash="local"', `data-git-hash="${sourcePin.commit}"`)
    .replace("<title>Claude Frontend Development</title>", "<title>Claudex</title>")
    .replace("<title data-react-fallback>Claude</title>", "<title data-react-fallback>Claudex</title>")
    .replace(
      'content="Claude is Anthropic\'s AI, built for problem solvers. Tackle complex challenges, analyze data, write code, and think through your hardest work."',
      'content="Claudex is your AI workspace for problem solvers. Tackle complex challenges, analyze data, write code, and think through your hardest work."',
    )
    .replace('<meta property="og:site_name" content="Claude">', '<meta property="og:site_name" content="Claudex">')
    .replace(
      '<meta property="og:image" content="https://claude.ai/images/claude_ogimage.png">',
      '<meta property="og:image" content="/images/icon-512x512.png">',
    )
    .replace(/<meta name="apple-itunes-app" content="app-id=6473753684"\s*\/?>/g, "")
    .replace(/<link rel="manifest" href="\/manifest\.json"[^>]*>/g, "")
    .replace(/<link rel="search" type="application\/opensearchdescription\+xml"[^>]*>/g, "");
  // Add zh-Hans to the inline locale preload list so desktop/web preload picks up zh-Hans immediately.
  out = out
    .replace(
      '["en-US","de-DE","fr-FR","ko-KR","ja-JP","es-419","es-ES","it-IT","hi-IN","pt-BR","id-ID"]',
      '["en-US","de-DE","fr-FR","ko-KR","ja-JP","es-419","es-ES","it-IT","hi-IN","pt-BR","id-ID","zh-Hans"]',
    )
    .replaceAll("Can’t reach Claude. Check your connection.", "Can’t reach Claudex. Check your connection.")
    .replaceAll("Write your prompt to Claude", "Write your prompt to Claudex")
    .replaceAll("Prompt an Claude schreiben", "Prompt an Claudex schreiben")
    .replaceAll("https://www.anthropic.com/legal/consumer-terms/KR", "https://claudex.zecous.cn/legal/terms")
    .replaceAll("mailto:support@anthropic.com", "mailto:support@claudex.zecous.cn")
    .replaceAll("support@anthropic.com", "support@claudex.zecous.cn")
    .replaceAll("Anthropic PBC", "Claudex")
    .replace(
      /<span class="whitespace-nowrap">Anthropic<\/span>\s*<span class="whitespace-nowrap">PBC<\/span>/g,
      '<span class="whitespace-nowrap">Claudex</span>',
    )
    .replace(
      /(<script type="application\/json" id="static-composer-translations">)([\s\S]*?)(<\/script>)/,
      (_, open, body, close) => {
        const parsed = JSON.parse(body);
        for (const entry of Object.values(parsed)) {
          if (entry && typeof entry === "object") {
            for (const [key, val] of Object.entries(entry)) {
              if (typeof val === "string") entry[key] = sanitizeBrandText(val);
            }
          }
        }
        return open + JSON.stringify(parsed) + close;
      },
    )
    .replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Claudex","url":"https://claudex.zecous.cn"},{"@type":"Organization","name":"Claudex","url":"https://claudex.zecous.cn","logo":"https://claudex.zecous.cn/images/icon-512x512.png"}]}</script>',
    )
    .replace(
      /(<span\b(?:[^>"']|"[^"]*"|'[^']*')*\bid="static-composer-greeting-spark"(?:[^>"']|"[^"]*"|'[^']*')*><svg[^>]*viewBox=")0 0 100 100("[^>]*>)<path d="m19\.6 66\.5[^"]+"\/?>(<\/svg><\/span>)/,
      `$1${viewBox}$2<g fill="none" stroke="#d97757" stroke-width="56" stroke-linejoin="round">${paths.map((d) => `<path d="${d}"/>`).join("")}</g>$3`,
    )
    .replace(
      /<svg[^>]*id="static-sidebar-wordmark"[^>]*>[\s\S]*?<\/svg>/,
      '<svg id="static-sidebar-wordmark" viewBox="0 0 84 24" xmlns="http://www.w3.org/2000/svg" fill="currentColor" role="img" aria-label="Claudex"><text x="0" y="19" font-size="21" font-family="anthropic-serif, Georgia, serif">Claudex</text></svg>',
    )
    .replace(/<div[^>]*id="static-composer-korea-disclosure"[^>]*>[\s\S]*?<\/div>/g, "")
    .replace(
      "</head>",
      '<style id="claudex-collapsed-header-clearance">.dframe-root[data-collapsed]:not([data-collapsed="false"]) .dframe-pane-primary [data-route-outlet] [data-testid="page-header"]:not([data-drawer-pane] *)>div.flex{padding-inline-start:max(1rem,var(--cds-page-header-start-clearance,calc(var(--df-trigger-right-closed,40px) + 8px)))}</style></head>',
    );
  return out;
}

export function brandedFrameShellDocument(html, zhCatalogVersion = "") {
  let out = html.replace(
    /(<meta\s+name="frame-shell-i18n"[^>]*\bdata-shipped=")([^"]+)(")/,
    (full, open, shipped, close) =>
      shipped.split(",").includes("zh-Hans") ? full : `${open}${shipped},zh-Hans${close}`,
  );
  if (zhCatalogVersion) {
    out = out.replace(
      /(<meta\s+name="frame-shell-i18n"[^>]*\bdata-catalogs=")([^"]+)(")/,
      (full, open, catalogs, close) =>
        catalogs.split(",").some((entry) => entry.startsWith("zh-Hans:"))
          ? full
          : `${open}${catalogs},zh-Hans:${zhCatalogVersion}${close}`,
    );
  }
  return out;
}

const brandTextRules = [
  // Domains, emails, URLs, bundle IDs, and custom URI schemes first.
  [/\bhttps?:\/\/(?:www\.)?claude\.ai\b/gi, "https://claudex.zecous.cn"],
  [/\bhttps?:\/\/(?:code|platform|docs|support|releases)\.claude\.com\b/gi, "https://claudex.zecous.cn"],
  [/\bhttps?:\/\/(?:www\.)?claude\.com\b/gi, "https://claudex.zecous.cn"],
  [/\bhttps?:\/\/(?:api\.|www\.)?anthropic\.com\b/gi, "https://claudex.zecous.cn"],
  [/\bhttps:\/\/RESOURCE\.services\.ai\.azure\.com\/anthropic\b/gi, "https://RESOURCE.services.ai.azure.com/messages"],
  [/\bhttps:\/\/bedrock-mantle\.us-east-1\.api\.aws\/anthropic\b/gi, "https://bedrock-mantle.us-east-1.api.aws/messages"],
  [/\bhttps:\/\/config\.example\.com\/claude-desktop\b/gi, "https://config.example.com/claudex-desktop"],
  [/\bhttps:\/\/claude-sessions\.example\.com\b/gi, "https://claudex-sessions.example.com"],
  [/\b[a-z0-9._%+-]+@anthropic\.com\b/gi, "support@claudex.zecous.cn"],
  [/\bclaude@([a-z0-9.{}-]+)/gi, "claudex@$1"],
  [/\bclaude:\/\//gi, "claudex://"],
  [/\b(?:www\.)?claudeusercontent\.com\b/gi, "claudex.zecous.cn"],
  [/\b(?:\*\.)?claudemcpcontent\.com\b/gi, "claudex.zecous.cn"],
  [/\b(?:code|platform|docs|support|releases)\.claude\.com\b/gi, "claudex.zecous.cn"],
  [/\bapi\.anthropic\.com\b/gi, "claudex.zecous.cn"],
  [/\bclaude\.ai\b/gi, "Claudex"],
  [/\bclaude\.com\b/gi, "claudex.zecous.cn"],
  [/\banthropic\.com\b/gi, "claudex.zecous.cn"],
  [/\bcom\.anthropic\.claudefordesktop\b/gi, "com.zecous.claudex"],
  [/\banthropics?\/claude-([a-z0-9_-]+)\b/gi, "claudex/$1"],
  [/\banthropics\/([a-z0-9_-]+)\b/gi, "claudex/$1"],
  [/\bus\.anthropic\.claude-([a-z0-9_.-]+)\b/gi, "us.provider.model-$1"],
  [/\bclaude-sonnet-([0-9.]+)\b/gi, "model-$1"],
  [/\bCLAUDE_CODE_([A-Z0-9_]+)\b/g, "CLAUDEX_CODE_$1"],
  [/\bANTHROPIC_API_KEY\b/g, "CLAUDEX_API_KEY"],
  [/\banthropic-beta\b/g, "claudex-beta"],
  [/\banthropic-version\b/g, "claudex-version"],
  [/\/anthropic\b/g, "/messages"],
  [/\bClaudeTag\b/g, "ClaudexTag"],
  [/\bClaudeAi\b/g, "Claudex"],
  [/\bAnthropic([A-Z])/g, "Claudex$1"],
  [/\banthropic([A-Z])/g, "claudex$1"],
  // Files, paths, config names, CLI commands, and handles.
  [/\bCLAUDE\.md\b/g, "CLAUDEX.md"],
  [/\bclaude_desktop_config\.json\b/g, "claudex_desktop_config.json"],
  [/\.claude-plugin\b/g, ".claudex-plugin"],
  [/\.claude\.local\b/g, ".claudex.local"],
  [/~\/\.claude\.json\b/g, "~/.claudex.json"],
  [/~\/\.claude\b/g, "~/.claudex"],
  [/\.claude\//g, ".claudex/"],
  [/\/etc\/claude\//g, "/etc/claudex/"],
  [/\/usr\/libexec\/claude-desktop-ssh\b/g, "/usr/libexec/claudex-desktop-ssh"],
  [/\/claude\//g, "/claudex/"],
  [/\bclaude-([a-z0-9_-]+)\b/gi, "claudex-$1"],
  [/\bclaude\.exe\b/gi, "claudex.exe"],
  [/@claude\b/gi, "@claudex"],
  // Possessive / inflected forms (e.g. German "Claudes", "Anthropics").
  [/\bClaudes\b/g, "Claudex"],
  [/\bAnthropics\b/g, "Claudex"],
  // Standalone / brand names (preserving ICU select key `anthropic_api_key`).
  [/\bAnthropic\b/g, "Claudex"],
  [/\bANTHROPIC\b/g, "CLAUDEX"],
  [/\banthropic(?!_api_key\b)\b/g, "claudex"],
  [/\bClaude\b/g, "Claudex"],
  [/\bCLAUDE\b/g, "CLAUDEX"],
  [/\bclaude\b/g, "claudex"],
];

export function sanitizeBrandText(value) {
  if (typeof value !== "string") return value;
  if (!/claude(?![xX])|anthropic/i.test(value)) return value;
  // Protect ICU select case keys like `{kind, select, anthropic_api_key {`.
  // Surround with non-word delimiters so `\b` matches words immediately after `{`.
  const protectedTokens = [];
  let out = value.replace(
    /(\{[A-Za-z0-9_]+\s*,\s*select\s*,[^{}]*\banthropic_api_key\s*\{)/g,
    (match) => {
      const token = `\uE000ICU${protectedTokens.length}\uE001`;
      protectedTokens.push(match);
      return token;
    },
  );
  for (const [pattern, replacement] of brandTextRules) {
    out = out.replace(pattern, replacement);
  }
  for (let i = 0; i < protectedTokens.length; i += 1) {
    out = out.replace(`\uE000ICU${i}\uE001`, protectedTokens[i]);
  }
  return out;
}

export function brandedQuickWindow(html) {
  const replacement = `<div class="app-logo" aria-hidden="true"><svg width="18px" height="18px" viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg">${markGroup}</svg></div>`;
  if (/<div class="app-logo"[^>]*>\s*<svg[\s\S]*?<\/svg>\s*<\/div>/.test(html)) {
    return html.replace(/<div class="app-logo"[^>]*>\s*<svg[\s\S]*?<\/svg>\s*<\/div>/, replacement);
  }
  return html.replace(
    /      <!--\s+Inlined Claude starburst logo\.[\s\S]*?      <\/div>/,
    `      ${replacement}`,
  );
}

export function brandedDesktopShell(text) {
  return text
    .replaceAll("Couldn't connect to Claude", "Couldn't connect to Claudex")
    .replaceAll('"Restart Claude"', '"Restart Claudex"')
    .replaceAll("Or sign in with Claude API", "Or sign in with Claudex API")
    .replaceAll('(0, l.useState)("Claude")', '(0, l.useState)("Claudex")');
}

function markElement(jsx, _jsxs, stroke) {
  // Always use `jsx` (not `jsxs`): in 18.35363.2 `shared-frame`, Spark destructures
  // `{size:t,color:n,className:r}=e`, shadowing the module-level `jsxs` alias `r`.
  return `${jsx}("g",{fill:"none",stroke:"${stroke}",strokeWidth:56,strokeLinejoin:"round",children:[${paths.map((d, i) => `${jsx}("path",{d:${JSON.stringify(d)}},${i})`).join(",")}]})`;
}

export function brandedOfficialLogos(_name, text) {
  let out = text;
  if (out.includes('"data-cds":"Spark"') && out.includes('viewBox:"0 0 100 100"')) {
    const jsxsMatch = out.match(/\$o as ([A-Za-z0-9_$]+)\b/);
    const jsxMatch = out.match(/[,=]([A-Za-z0-9_$]+)\("svg",\{"data-cds":"Spark"/);
    if (!jsxsMatch || !jsxMatch) {
      throw new Error("Could not resolve jsx/jsxs helpers for Spark branding");
    }
    const jsxs = jsxsMatch[1];
    const jsx = jsxMatch[1];
    const pathPattern = new RegExp(
      `${jsx}\\("path",\\{d:"m19\\.6 66\\.5[^"]+"\\}\\)`,
    );
    if (!pathPattern.test(out)) {
      throw new Error("Could not locate Spark vector path in shared-frame");
    }
    out = out
      .replace(pathPattern, markElement(jsx, jsxs, "inherit"))
      .replace(
        '{"data-cds":"Spark",xmlns:"http://www.w3.org/2000/svg",viewBox:"0 0 100 100",width:i,height:i,className:s,style:c,fill:a,"aria-hidden":!0,children:l}',
        `{"data-cds":"Spark",xmlns:"http://www.w3.org/2000/svg",viewBox:"${viewBox}",width:i,height:i,className:s,style:c,stroke:a,"aria-hidden":!0,children:l}`,
      );
  }

  if (out.includes('"data-cds":"ClaudeLogo"') && out.includes('"data-cds":"AnthropicLogo"')) {
    const claudeMatch = out.match(
      /([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\(\(e,t\)=>\{let \$=J9\(\d+\),n,r,i,a;J1\(\$,0,e\)\?\(\{variant:i,height:a,className:n,\.\.\.r\}=e[\s\S]*?"data-cds":"ClaudeLogo"[\s\S]*?\)\)\}\),([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\(\1\)/,
    );
    if (!claudeMatch) {
      throw new Error("Could not locate ClaudeLogo definition for branding");
    }
    const [fullClaude, logoVar, forwardRefFn, memoVar, memoFn] = claudeMatch;
    const jsxsMatch = fullClaude.match(/[,=]([A-Za-z0-9_$]+)\("svg",\{ref:t,"data-cds":"ClaudeLogo"/);
    const jsxMatch = fullClaude.match(/[,=]([A-Za-z0-9_$]+)\("path",\{d:l\.wordmark\}\)/);
    const cnMatch = fullClaude.match(/([A-Za-z0-9_$]+)\("text-primary",n\)/);
    if (!jsxsMatch || !jsxMatch || !cnMatch) {
      throw new Error("Could not resolve ClaudeLogo internal helpers");
    }
    const jsxs = jsxsMatch[1];
    const jsx = jsxMatch[1];
    const cn = cnMatch[1];
    const claudeReplacement = `${logoVar}=${forwardRefFn}(({variant="lockup",height=24,className,...props},ref)=>{const lockup=variant==="lockup";return ${jsxs}("svg",{ref,"data-cds":"ClaudeLogo",xmlns:"http://www.w3.org/2000/svg",viewBox:lockup?"0 0 112 24":"0 0 84 24",height,fill:"currentColor",role:"img","aria-label":"Claudex",...props,className:${cn}("text-primary",className),children:[lockup&&${jsx}("svg",{width:24,height:24,viewBox:"${viewBox}",style:{color:"var(--cds-clay, #d97757)"},children:${markElement(jsx, jsxs, "currentColor")}}),${jsx}("text",{x:lockup?30:2,y:19,fontSize:21,fontFamily:"Georgia, serif",children:"Claudex"})]})}),${memoVar}=${memoFn}(${logoVar})`;
    out = out.replace(fullClaude, claudeReplacement);
    out = out.replace("`Claude ${r}`", "`Claudex ${r}`");

    const anthropicMatch = out.match(
      /var ([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\(\(e,t\)=>\{let \$=J9\(\d+\),n,r;J1\(\$,0,e\)\?\(\{height:r,\.\.\.n\}=e[\s\S]*?"data-cds":"AnthropicLogo"[\s\S]*?\)\)\}\),([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\(\1\);/,
    );
    if (!anthropicMatch) {
      throw new Error("Could not locate AnthropicLogo definition for branding");
    }
    const [fullAnthropic, anthVar, anthForwardRef, anthMemoVar, anthMemoFn] = anthropicMatch;
    const anthReplacement = `var ${anthVar}=${anthForwardRef}(({height=14,...props},ref)=>${jsx}("svg",{ref,"data-cds":"AnthropicLogo",xmlns:"http://www.w3.org/2000/svg",viewBox:"0 0 69 14",height,fill:"currentColor",role:"img","aria-label":"ZecousAI",...props,children:${jsx}("text",{x:0,y:11,fontSize:14,fontFamily:"system-ui, sans-serif",fontWeight:650,children:"ZecousAI"})})),${anthMemoVar}=${anthMemoFn}(${anthVar});`;
    out = out.replace(fullAnthropic, anthReplacement);
  }

  return out;
}

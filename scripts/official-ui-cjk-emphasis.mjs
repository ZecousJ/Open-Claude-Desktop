import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Recover emphasis when a CJK closing punctuation mark meets a word directly.
// Operate on parsed text nodes so code, escapes and links keep their meaning.
export function cjkEmphasis() {
  const pattern = /\*\*([^*\r\n]*[\u3001-\u303f\uff01-\uff65])([ \t]*)\*\*(?=[\p{L}\p{N}])/gu;
  function visit(node, file) {
    if (!Array.isArray(node.children) || ['code', 'inlineCode', 'html', 'math', 'inlineMath', 'strong'].includes(node.type)) return;
    const next = [];
    for (const child of node.children) {
      if (child.type !== 'text' || typeof child.value !== 'string') {
        visit(child, file); next.push(child); continue;
      }
      const start = child.position?.start;
      const end = child.position?.end;
      const source = String(file.value ?? '');
      if (!start || !end || source.slice(start.offset, end.offset) !== child.value) {
        next.push(child); continue;
      }
      const value = child.value;
      let cursor = 0, match;
      pattern.lastIndex = 0;
      let line = start.line, lineStart = 1 - start.column;
      const point = offset => ({ line, column: offset - lineStart + 1, offset: start.offset + offset });
      const position = (from, to) => {
        const first = point(from);
        if (start.line !== end.line) {
          for (const hit of value.slice(from, to).matchAll(/\r\n?|\n/g)) {
            line++;
            lineStart = from + hit.index + hit[0].length;
          }
        }
        return { start: first, end: point(to) };
      };
      const text = (from, to) => ({ type: 'text', value: value.slice(from, to), position: position(from, to) });
      while ((match = pattern.exec(value))) {
        const begin = match.index, close = begin + match[0].length;
        if (begin > cursor) next.push(text(cursor, begin));
        const bodyEnd = begin + 2 + match[1].length;
        next.push({ type: 'strong', position: position(begin, close), children: [text(begin + 2, bodyEnd)] });
        if (match[2]) next.push({ type: 'text', value: match[2], position: position(bodyEnd, bodyEnd + match[2].length) });
        cursor = close;
      }
      if (cursor === 0) next.push(child);
      else if (cursor < value.length) next.push(text(cursor, value.length));
    }
    node.children = next;
  }
  return (tree, file) => visit(tree, file);
}

export const cjkEmphasisRevision = "cjk-emphasis-v2-official-18";
export const cjkEmphasisTarget = "c531d5233-_lLdwe2z.js";

const targetSpec = {
  label: "cjk-emphasis",
  includes: [
    'allowDangerousHtml:!0',
    'streamingTextRootChildren',
    'data-no-contain-paint',
  ],
};

const anchorRegex =
  /(function\s+[A-Za-z0-9_$]+\(e,t,n\)\{return\s+[A-Za-z0-9_$]+\(\)\.use\([A-Za-z0-9_$]+\)\.use\(e\?\?[A-Za-z0-9_$]+\))(\.use\([A-Za-z0-9_$]+,n\?\{\.\.\.n,\.\.\.[A-Za-z0-9_$]+\}:[A-Za-z0-9_$]+\))/;

function getImplementationSource() {
  const ownFile = fileURLToPath(import.meta.url);
  const ownSource = fs.readFileSync(ownFile, "utf8");
  const begin = ownSource.indexOf("export function cjkEmphasis() {");
  const end = ownSource.indexOf("\nexport const cjkEmphasisRevision", begin);
  if (begin < 0 || end < 0) throw Error("CJK emphasis source missing");
  return ownSource.slice(begin, end).replace("export function", "function");
}

function matchesSpec(source) {
  return targetSpec.includes.every((needle) => source.includes(needle));
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Recovered official sources are immutable.");
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const map = new Map();
    for (const file of files) {
      const full = path.join(dir, file);
      if (fs.lstatSync(full).isSymbolicLink()) continue;
      map.set(file, fs.readFileSync(full, "utf8"));
    }
    return {
      dir,
      fromDisk: true,
      files,
      map,
      get: (f) => map.get(f),
      has: (f) => map.has(f),
      set: (f, src) => {
        if (!map.has(f)) files.push(f);
        map.set(f, src);
      },
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    const files = [...dirOrIndex.keys()].filter((f) => f.endsWith(".js")).sort();
    return {
      dir: null,
      fromDisk: false,
      files,
      map: dirOrIndex,
      get: (f) => dirOrIndex.get(f),
      has: (f) => dirOrIndex.has(f),
      set: (f, src) => {
        if (!dirOrIndex.has(f)) files.push(f);
        dirOrIndex.set(f, src);
      },
      entries: () => dirOrIndex.entries(),
    };
  }
  if (
    dirOrIndex &&
    typeof dirOrIndex.entries === "function" &&
    typeof dirOrIndex.set === "function"
  ) {
    return { ...dirOrIndex, fromDisk: false };
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

export function deriveCjkEmphasisModule(name, source) {
  if (typeof source !== "string") return source;
  const base = path.basename(name);
  if (!matchesSpec(source) && base !== cjkEmphasisTarget) return source;
  const matches = [...source.matchAll(new RegExp(anchorRegex.source, "g"))];
  if (matches.length !== 1) throw Error("CJK emphasis anchor mismatch");
  const match = matches[0];
  const implementation = getImplementationSource();
  const replacement = `${implementation}\n${match[1]}.use(cjkEmphasis)${match[2]}`;
  return (
    source.slice(0, match.index) +
    replacement +
    source.slice(match.index + match[0].length)
  );
}

export function applyCjkEmphasis(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(source)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "${targetSpec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  const { file, source } = hits[0];
  const output = deriveCjkEmphasisModule(file, source);
  index.set(file, output);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), output);
  }
  return { revision: cjkEmphasisRevision, file };
}

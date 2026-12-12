import { parser as commonmarkParser } from "@lezer/markdown";

const markerStart = "\uE200";
const markerHeader = "\uE200cite";
const completeMarker = /\uE200cite(?:\uE202turn\d+[a-z]+\d+)+\uE201/g;
const partialReferences = /^(?:\uE202turn\d+[a-z]+\d+)*(?:\uE202[a-z0-9]*)?$/;
const codeNodes = new Set(["CodeBlock", "FencedCode", "InlineCode"]);
const blockNodes = new Set([
  "Paragraph",
  "ATXHeading1",
  "ATXHeading2",
  "ATXHeading3",
  "ATXHeading4",
  "ATXHeading5",
  "ATXHeading6",
  "SetextHeading1",
  "SetextHeading2",
  "TableCell",
  "Document",
]);

function hasUnclosedBacktickBefore(
  markdown: ReturnType<typeof commonmarkParser.parse>,
  text: string,
  start: number,
): boolean {
  let block = markdown.resolveInner(start, 1);
  while (block.parent && !blockNodes.has(block.name)) block = block.parent;
  let pos = text.indexOf("`", block.from);
  while (pos !== -1 && pos < start) {
    let inner = markdown.resolveInner(pos, 1);
    let insideClosedOrEscaped = false;
    while (inner && inner !== block) {
      if (codeNodes.has(inner.name) || inner.name === "Escape") {
        insideClosedOrEscaped = true;
        pos = text.indexOf("`", inner.to);
        break;
      }
      if (!inner.parent) break;
      inner = inner.parent;
    }
    if (!insideClosedOrEscaped) return true;
  }
  return false;
}

export function projectWebCitationText(text: string, appendOnly = false) {
  if (!text.includes(markerStart)) return { text, displayOffset: (offset: number) => offset };

  const ranges = Array.from(text.matchAll(completeMarker), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
  const tailStart = text.lastIndexOf(markerStart);
  const tail = text.slice(tailStart);
  const references = tail.slice(markerHeader.length);
  if (markerHeader.startsWith(tail) ||
      (tail.startsWith(markerHeader) && partialReferences.exec(references)?.[0] === references)) {
    ranges.push({ start: tailStart, end: text.length });
  }

  const markdown = commonmarkParser.parse(text);
  const removed: typeof ranges = [];
  let display = "", cursor = 0;
  for (const range of ranges) {
    const { start, end } = range;
    let node = markdown.resolveInner(start, 1);
    while (node.parent && !codeNodes.has(node.name)) node = node.parent;
    if (codeNodes.has(node.name)) continue;
    // A later backtick can turn an unclosed backtick span in the current block
    // into a code span. Only hold back when an unclosed backtick precedes start.
    if (appendOnly && hasUnclosedBacktickBefore(markdown, text, start)) {
      display += text.slice(cursor, start);
      removed.push({ start, end: text.length });
      cursor = text.length;
      break;
    }
    display += text.slice(cursor, start);
    removed.push(range);
    cursor = end;
  }

  return {
    text: display + text.slice(cursor),
    displayOffset(offset: number) {
      let removedLength = 0;
      for (const { start, end } of removed) {
        if (offset <= start) break;
        removedLength += Math.min(offset, end) - start;
      }
      return offset - removedLength;
    },
  };
}

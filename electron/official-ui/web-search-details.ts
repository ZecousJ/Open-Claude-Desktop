import type { Item } from "../../shared/types";
import { searchQueries } from "../../shared/web-search-queries";
import { transcriptToolText } from "./native/code-tool-transcript";

export function webSearchDetails(item: Item, maxOutputBytes = Infinity) {
  const queries = searchQueries(item);
  const query = queries.join(" · ");
  const links = (Array.isArray(item.sources) ? item.sources : []).flatMap(source => {
    if (!source || typeof source.url !== "string" || !source.url.trim()) return [];
    const url = source.url.trim();
    let title = typeof source.title === "string" ? source.title.trim() : "";
    if (!title) {
      try {
        const parsed = new URL(url);
        title = parsed.hostname + decodeURIComponent(parsed.pathname).replace(/\/+$/, "");
      } catch {
        title = url;
      }
    }
    return [{ ...source, url, title }];
  });
  const answer = transcriptToolText(item.error ?? item.result);
  const result = { query, queries, results: [{ content: links }, ...(answer ? [answer] : [])] };
  const header = maxOutputBytes === Infinity && query ? `Web search results for query: "${query}"\n\n` : "";
  // The reader parses the entire Links line. Keep it valid in slim histories.
  let linkText = "";
  let remaining = maxOutputBytes - Buffer.byteLength(header + "Links: []\n\n");
  for (const { title, url } of links) {
    const entry = JSON.stringify({ title, url });
    const size = Buffer.byteLength(entry) + (linkText ? 1 : 0);
    if (size > remaining) continue;
    remaining -= size;
    linkText += (linkText ? "," : "") + entry;
  }
  const parts = [linkText && `Links: [${linkText}]`, answer].filter(Boolean);
  return { input: { query }, output: parts.length ? header + parts.join("\n\n") : "", result };
}

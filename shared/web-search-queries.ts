import type { Item } from "./types";

export function searchQueries(item: Item): string[] {
  const action = item.action;
  const queries = Array.isArray(action?.queries) ? action.queries : [];
  const terms = [...queries, action?.query, item.query]
    .filter((query): query is string => typeof query === "string" && !!query.trim());
  return [...new Set(terms.map(query => query.trim()))];
}

/**
 * Official 18.35363.2 (`ion-dist`) no-op parity module.
 *
 * In 4.4212.0, this patched the gated Connect-RPC Hub transport chunk
 * (`transportTakesMidTurnSends: B.current?.outcomeAcks ?? Ie`).
 * In 18.35363.2 `ion-dist`, `claude_ai_hub_web_delivery` is not bundled and
 * standard Chat uses the frontend queue (`frontendQueueEnabled` in
 * `shared-31-CKsaN19w.js` / `shared-36-Ca-J0nGa.js`), which already dispatches
 * one Chat turn at a time on every platform.
 */
import fs from "node:fs";
import path from "node:path";

export const chatQueueModule = "shared-31-CKsaN19w.js";
const legacyBefore = /transportTakesMidTurnSends:\s*[A-Za-z0-9_$]+\.current\?\.outcomeAcks\s*\?\?\s*[A-Za-z0-9_$]+,/;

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

export function deriveOfficialChatQueue(file, source) {
  if (typeof source !== "string") return source;
  if (!source.includes("transportTakesMidTurnSends")) return source;
  const matches = [...source.matchAll(new RegExp(legacyBefore.source, "g"))];
  if (matches.length !== 1) {
    throw Error("The shared Chat transport changed; review its queue capability.");
  }
  const m = matches[0];
  return (
    source.slice(0, m.index) +
    "transportTakesMidTurnSends:!1," +
    source.slice(m.index + m[0].length)
  );
}

export function applyOfficialChatQueue(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (source.includes("transportTakesMidTurnSends")) hits.push({ file, source });
  }
  if (hits.length === 0) {
    // Verified native in 18.35363.2: Hub Connect-RPC transport is absent and
    // standard Chat uses the frontend turn queue.
    return true;
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "chat-queue": expected 0 or 1 match, got ${hits.length}`,
    );
  }
  const { file, source } = hits[0];
  const output = deriveOfficialChatQueue(file, source);
  index.set(file, output);
  if (index.fromDisk) {
    fs.writeFileSync(path.join(index.dir, file), output);
  }
  return true;
}

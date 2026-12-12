import type { Json } from "./web-protocol";

// ---------------------------------------------------------------------------
// Bytes inside JSON: Uint8Array ⇄ {"$bytes": base64}

const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const lookup = new Map([...alphabet].map((c, i) => [c, i]));
const base64Pattern = /^[A-Za-z0-9+/]*={0,2}$/;

type BufferCtor = {
  from(
    input: ArrayBufferLike | string,
    byteOffsetOrEncoding?: number | string,
    length?: number,
  ): Uint8Array & { toString(encoding: string): string };
};

const NodeBuffer = (globalThis as { Buffer?: BufferCtor }).Buffer;
const uint8ArrayCtor = Uint8Array as Uint8ArrayConstructor & {
  fromBase64?: (text: string) => Uint8Array;
};

export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  if (NodeBuffer?.from) {
    return NodeBuffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    ).toString("base64");
  }
  const native = bytes as Uint8Array & { toBase64?: () => string };
  if (typeof native.toBase64 === "function") return native.toBase64();
  if (typeof btoa === "function") {
    const chunkSize = 0x8000;
    const parts: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const end = Math.min(i + chunkSize, bytes.length);
      parts.push(String.fromCharCode(...bytes.subarray(i, end)));
    }
    return btoa(parts.join(""));
  }
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    parts.push(
      alphabet[a >> 2]!,
      alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)]!,
      b === undefined ? "=" : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)]!,
      c === undefined ? "=" : alphabet[c & 63]!,
    );
  }
  return parts.join("");
}

export function base64ToBytes(text: string): Uint8Array {
  if (text.length % 4 !== 0 || !base64Pattern.test(text))
    fail("invalid base64");
  if (text.length === 0) return new Uint8Array(0);
  if (NodeBuffer?.from) {
    const buf = NodeBuffer.from(text, "base64");
    const out = new Uint8Array(buf.length);
    out.set(buf);
    return out;
  }
  if (typeof uint8ArrayCtor.fromBase64 === "function")
    return uint8ArrayCtor.fromBase64(text);
  if (typeof atob === "function") {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  const pad = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    const n =
      (lookup.get(text[i]!)! << 18) |
      (lookup.get(text[i + 1]!)! << 12) |
      ((lookup.get(text[i + 2]!) ?? 0) << 6) |
      (lookup.get(text[i + 3]!) ?? 0);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/**
 * Sets an own property, so a "__proto__" key from JSON.parse stays data
 * instead of replacing the new object's prototype.
 */
function put(out: Json, key: string, value: unknown) {
  if (key === "__proto__")
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  else out[key] = value;
}

/** The JSON form of a value, with every Uint8Array as {"$bytes": base64}. */
export function encodeWireValue(value: unknown): unknown {
  if (value instanceof Uint8Array) return { $bytes: bytesToBase64(value) };
  if (Array.isArray(value)) return value.map(encodeWireValue);
  if (value && typeof value === "object") {
    const out: Json = {};
    for (const [key, item] of Object.entries(value))
      if (item !== undefined) put(out, key, encodeWireValue(item));
    return out;
  }
  return value;
}

/** Reverses encodeWireValue. */
export function decodeWireValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeWireValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value);
    if (
      entries.length === 1 &&
      entries[0]![0] === "$bytes" &&
      typeof entries[0]![1] === "string"
    )
      return base64ToBytes(entries[0]![1]);
    const out: Json = {};
    for (const [key, item] of entries) put(out, key, decodeWireValue(item));
    return out;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Small validation helpers

export class WebProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebProtocolError";
  }
}

export function fail(message: string): never {
  throw new WebProtocolError(message);
}

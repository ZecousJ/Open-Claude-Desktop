import { randomBytes } from "node:crypto";
import type http from "node:http";
import { documentPreviewTokenHeader } from "../../shared/official-ui-web";

export const documentPreviewMaxBytes = 8_000_000;
export const nativeDocumentPreviewMaxBytes = 25 * 1024 * 1024;
const extensions: Record<string, string> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

export function createDocumentPreviewTokens<T = undefined>(
  currentSession: () => unknown,
) {
  const tokens = new Map<
    string,
    { session: unknown; expires: number; value?: T }
  >();
  const authorized = (token: string) => {
    const entry = tokens.get(token);
    return entry &&
      entry.expires > Date.now() &&
      entry.session === currentSession()
      ? entry
      : undefined;
  };
  return {
    issueToken(value?: T) {
      const session = currentSession();
      if (!session) throw Error("Sign in to preview documents.");
      for (const [key, entry] of tokens)
        if (entry.expires <= Date.now() || entry.session !== session)
          tokens.delete(key);
      if (tokens.size >= 128) tokens.delete(tokens.keys().next().value!);
      const token = randomBytes(32).toString("hex");
      tokens.set(token, { session, expires: Date.now() + 120_000, value });
      return token;
    },
    accepts: (token: string) => !!authorized(token),
    value: (token: string) => authorized(token)?.value,
  };
}

/** Official /api/convert-pdf contract. Only the local Office runtime reads document bytes. */
export function createDocumentPreviewHandler(options: {
  maxBytes?: number;
  authorize(token: string, signal: AbortSignal): boolean | Promise<boolean>;
  convert(
    data: Buffer,
    extension: string,
    signal: AbortSignal,
  ): Promise<Buffer>;
}) {
  const maxBytes = options.maxBytes ?? documentPreviewMaxBytes;
  let active = 0;
  const error = (status: number, message: string) =>
    Response.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  return {
    async handle(request: Request): Promise<Response> {
      if (request.method !== "POST") return error(405, "method_not_allowed");
      const token = request.headers.get(documentPreviewTokenHeader) ?? "";
      const authorized = () => options.authorize(token, request.signal);
      if (!(await authorized())) return error(401, "unauthorized");
      const extension =
        extensions[
          (request.headers.get("content-type") ?? "")
            .split(";", 1)[0]
            .trim()
            .toLowerCase()
        ];
      if (!extension) return error(415, "unsupported_format");
      if (active >= 2) return error(429, "converter_busy");
      if (
        Number(request.headers.get("content-length")) > maxBytes
      )
        return error(413, "file_too_large");
      active++;
      try {
        const reader = request.body?.getReader();
        if (!reader) return error(400, "empty_document");
        let size = 0;
        const chunks: Uint8Array[] = [];
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxBytes) {
              await reader.cancel();
              return error(413, "file_too_large");
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        const data = Buffer.concat(chunks);
        if (data.length < 4 || data.readUInt32LE(0) !== 0x04034b50)
          return error(422, "invalid_document");
        if (!(await authorized())) return error(401, "unauthorized");
        const start = performance.now();
        const pdf = await options.convert(data, extension, request.signal);
        if (!(await authorized())) return error(401, "unauthorized");
        if (pdf.subarray(0, 5).toString() !== "%PDF-")
          return error(422, "conversion_failed");
        return new Response(new Uint8Array(pdf), {
          headers: {
            "Content-Type": "application/pdf",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Server-Timing":
              "converter;dur=" + Math.round(performance.now() - start),
          },
        });
      } catch (e) {
        return error(request.signal.aborted ? 499 : 422, "conversion_failed");
      } finally {
        active--;
      }
    },
  };
}

export function createDocumentPreviewService(options: {
  maxBytes?: number;
  currentSession(): unknown;
  convert(
    data: Buffer,
    extension: string,
    signal: AbortSignal,
  ): Promise<Buffer>;
}) {
  const tokens = createDocumentPreviewTokens(options.currentSession);
  return {
    issueToken: tokens.issueToken,
    ...createDocumentPreviewHandler({
      maxBytes: options.maxBytes,
      authorize: tokens.accepts,
      convert: options.convert,
    }),
  };
}

const OFFICE_PREVIEW_RPC_BASE =
  "/claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/";

export interface OfficePreviewRpcFile {
  fileId: string;
  fileName: string;
  extension: "docx" | "pptx" | "xlsx";
  data: Buffer;
}

export interface OfficePreviewRpcOptions {
  maxBytes?: number;
  resolveFile(request: {
    orgUuid: string;
    fileId: string;
    shared: boolean;
  }): Promise<OfficePreviewRpcFile | undefined>;
  convert(
    data: Buffer,
    extension: string,
    signal: AbortSignal,
  ): Promise<Buffer>;
}

function encodeVarint(value: number): Buffer {
  const out: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return Buffer.from(out);
}

function encodeLengthDelimitedField(fieldNumber: number, payload: Buffer): Buffer {
  return Buffer.concat([
    encodeVarint((fieldNumber << 3) | 2),
    encodeVarint(payload.length),
    payload,
  ]);
}

function encodeVarintField(fieldNumber: number, value: number): Buffer {
  return Buffer.concat([
    encodeVarint((fieldNumber << 3) | 0),
    encodeVarint(value),
  ]);
}

function connectFrame(flags: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(5);
  header[0] = flags;
  header.writeUInt32BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

function decodeConnectProtoStrings(body: Buffer): string[] {
  // Unwrap optional 5-byte Connect envelope when present.
  let slice = body;
  if (body.length >= 5) {
    const frameLen = body.readUInt32BE(1);
    if (body[0] === 0 && frameLen + 5 === body.length) {
      slice = body.subarray(5);
    }
  }
  const fields: string[] = [];
  let i = 0;
  while (i < slice.length) {
    const tag = slice[i++];
    const wire = tag & 0x07;
    if (wire === 2) {
      let len = 0;
      let shift = 0;
      while (i < slice.length) {
        const b = slice[i++];
        len |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0) break;
        shift += 7;
      }
      if (i + len > slice.length) break;
      fields.push(slice.subarray(i, i + len).toString("utf8"));
      i += len;
    } else if (wire === 0) {
      while (i < slice.length && (slice[i++] & 0x80) !== 0) {}
    } else {
      break;
    }
  }
  return fields;
}

/**
 * Local LibreOffice-backed handler for official 18.35363.2 Connect RPC endpoints:
 * - `POST /claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/ConvertFileToPdf`
 * - `POST /claudeai-rpc/anthropic.claudeai_chats.api.v1alpha.OfficePreviewService/ConvertSharedFileToPdf`
 *
 * Accepts both JSON Connect payloads and `application/connect+proto` streams.
 */
export function officePreviewRpcRoute(options: OfficePreviewRpcOptions) {
  const maxBytes = options.maxBytes ?? nativeDocumentPreviewMaxBytes;
  return async (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    p: string,
  ): Promise<boolean> => {
    if (!p.startsWith(OFFICE_PREVIEW_RPC_BASE)) return false;
    const rpcMethod = p.slice(OFFICE_PREVIEW_RPC_BASE.length);
    if (
      rpcMethod !== "ConvertFileToPdf" &&
      rpcMethod !== "ConvertSharedFileToPdf"
    ) {
      return false;
    }
    const shared = rpcMethod === "ConvertSharedFileToPdf";
    if ((req.method ?? "GET") !== "POST") {
      res.writeHead(405, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ code: "unimplemented", message: "Use POST." }));
      return true;
    }
    const contentType = String(req.headers["content-type"] ?? "").toLowerCase();
    const isConnectProto = contentType.startsWith("application/connect+proto");

    const chunks: Buffer[] = [];
    let bodySize = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bodySize += buf.length;
      if (bodySize > 64 * 1024) {
        res.writeHead(413, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ code: "resource_exhausted", message: "Request too large." }));
        return true;
      }
      chunks.push(buf);
    }
    const rawBody = Buffer.concat(chunks);
    const headerOrg =
      typeof req.headers["x-organization-uuid"] === "string"
        ? req.headers["x-organization-uuid"]
        : "";

    let orgUuid = headerOrg;
    let fileId = "";
    if (isConnectProto) {
      const strings = decodeConnectProtoStrings(rawBody);
      orgUuid = strings[0] || headerOrg;
      fileId = strings[1] || "";
    } else {
      try {
        const parsed = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
        orgUuid =
          (typeof parsed.organization_uuid === "string" && parsed.organization_uuid) ||
          (typeof parsed.organizationUuid === "string" && parsed.organizationUuid) ||
          headerOrg;
        fileId =
          (typeof parsed.file_uuid === "string" && parsed.file_uuid) ||
          (typeof parsed.fileUuid === "string" && parsed.fileUuid) ||
          (typeof parsed.file_id === "string" && parsed.file_id) ||
          "";
      } catch {
        res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ code: "invalid_argument", message: "Invalid request JSON." }));
        return true;
      }
    }

    const sendError = (connectCode: string, httpStatus: number, message: string) => {
      if (isConnectProto) {
        const trailer = Buffer.from(
          JSON.stringify({ error: { code: connectCode, message } }),
          "utf8",
        );
        res.writeHead(200, {
          "Content-Type": "application/connect+proto",
          "Cache-Control": "no-store",
        });
        res.end(connectFrame(2, trailer));
      } else {
        res.writeHead(httpStatus, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify({ code: connectCode, message }));
      }
      return true;
    };

    if (!orgUuid || !fileId) {
      return sendError("invalid_argument", 400, "Organization and file IDs are required.");
    }

    const resolved = await options
      .resolveFile({ orgUuid, fileId, shared })
      .catch(() => undefined);
    if (!resolved) {
      return sendError("not_found", 404, "Office document not found.");
    }
    if (resolved.data.length > maxBytes) {
      return sendError("resource_exhausted", 413, "Office document exceeds preview limit.");
    }
    if (
      resolved.data.length < 4 ||
      resolved.data.readUInt32LE(0) !== 0x04034b50
    ) {
      return sendError("failed_precondition", 422, "Invalid Office document.");
    }

    const abort = new AbortController();
    const onClose = () => abort.abort();
    res.once("close", onClose);
    const routeStart = performance.now();
    try {
      const convertStart = performance.now();
      const pdf = await options.convert(
        resolved.data,
        resolved.extension,
        abort.signal,
      );
      const convertDur = Math.max(0, Math.round(performance.now() - convertStart));
      const routeDur = Math.max(0, Math.round(performance.now() - routeStart));
      if (pdf.subarray(0, 5).toString("ascii") !== "%PDF-") {
        return sendError("internal", 422, "PDF conversion did not produce a PDF.");
      }

      if (!isConnectProto) {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(
          JSON.stringify({
            status: "ok",
            file_uuid: resolved.fileId,
            file_name: resolved.fileName,
            content_type: "application/pdf",
            size_bytes: pdf.length,
            pdf_base64: pdf.toString("base64"),
            server_timing: `converter;dur=${convertDur}, route;dur=${routeDur}`,
            made_in_sandbox: false,
          }),
        );
        return true;
      }

      // Stream Connect+proto messages matching `c2bdd5e66-DrPRtLPy.js` (`pe` / `fe`).
      const frames: Buffer[] = [];
      const wrapIfShared = (inner: Buffer) =>
        shared ? encodeLengthDelimitedField(2, inner) : inner;

      if (shared) {
        const identity = Buffer.concat([
          encodeLengthDelimitedField(1, Buffer.from(resolved.fileId, "utf8")),
          encodeLengthDelimitedField(2, Buffer.from(resolved.fileName, "utf8")),
        ]);
        frames.push(connectFrame(0, encodeLengthDelimitedField(1, identity)));
      }

      // Message 1: cache/key metadata (field 1 -> submessage field 1 = digest bytes).
      const digestHint = Buffer.from(resolved.fileId, "utf8");
      const meta1 = encodeLengthDelimitedField(
        1,
        encodeLengthDelimitedField(1, digestHint),
      );
      frames.push(connectFrame(0, wrapIfShared(meta1)));

      // Message 2: header metadata (field 2 -> status=1(OK), size, convertDur, routeDur, sandbox=0).
      const headerMeta = Buffer.concat([
        encodeVarintField(1, 1),
        encodeVarintField(2, pdf.length),
        encodeVarintField(3, convertDur),
        encodeVarintField(4, routeDur),
        encodeVarintField(5, 0),
      ]);
      frames.push(connectFrame(0, wrapIfShared(encodeLengthDelimitedField(2, headerMeta))));

      // Message 3+: PDF chunks (field 3 = bytes).
      const chunkSize = 64 * 1024;
      for (let offset = 0; offset < pdf.length; offset += chunkSize) {
        const piece = pdf.subarray(offset, Math.min(pdf.length, offset + chunkSize));
        frames.push(connectFrame(0, wrapIfShared(encodeLengthDelimitedField(3, piece))));
      }

      // End-of-stream trailer frame (flags = 2, empty JSON object = OK).
      frames.push(connectFrame(2, Buffer.from("{}", "utf8")));

      res.writeHead(200, {
        "Content-Type": "application/connect+proto",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(Buffer.concat(frames));
      return true;
    } catch {
      return sendError(
        abort.signal.aborted ? "canceled" : "internal",
        abort.signal.aborted ? 499 : 422,
        "Office document preview conversion failed.",
      );
    } finally {
      res.off("close", onClose);
    }
  };
}

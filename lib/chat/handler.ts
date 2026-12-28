import postgres from "postgres";
import { dispatch } from "./alerts";
import { ChatError, createSchema, updateSchema } from "./contract";
import { settings } from "./gate";
import { checkLimit, testLimits } from "./limits";
import { accept } from "./store";

const limits = testLimits();
const maxBytes = 16 * 1024;
let pool: { url: string; sql: postgres.Sql } | undefined;

function connect(url: string) {
  if (pool && pool.url !== url) throw new ChatError(503, "CHAT_UNAVAILABLE");
  pool ??= { url, sql: postgres(url, {
    max: 4, prepare: false, connect_timeout: 3, idle_timeout: 10, onnotice: () => {},
    connection: { statement_timeout: 5000, lock_timeout: 3000 },
  }) };
  return pool.sql;
}

function json(status: number, body: object, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function methodDenied() {
  return json(405, { error: "METHOD" }, { Allow: "POST" });
}

function perimeter(request: Request, origin: string) {
  const headers = request.headers;
  if (headers.get("origin") !== origin ||
      (headers.has("sec-fetch-site") && headers.get("sec-fetch-site") !== "same-origin")) {
    throw new ChatError(403, "ORIGIN");
  }
  if (request.url.includes("?")) throw new ChatError(400, "INVALID");
  if (headers.has("content-encoding") ||
      !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(headers.get("content-type") ?? "")) {
    throw new ChatError(415, "MEDIA");
  }
  const size = headers.get("content-length");
  if (size !== null && !/^\d+$/.test(size)) throw new ChatError(400, "INVALID");
  if (size !== null && Number(size) > maxBytes) throw new ChatError(413, "SIZE");
}

async function read(request: Request) {
  const reader = request.body?.getReader();
  const invalid = new ChatError(400, "INVALID");
  if (!reader) throw invalid;
  const bytes = new Uint8Array(maxBytes);
  let offset = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.byteLength > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new ChatError(413, "SIZE");
      }
      bytes.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)));
  } catch (error) {
    if (error instanceof ChatError) throw error;
    throw invalid;
  } finally {
    reader.releaseLock();
  }
}

export function handler(operation: "create" | "update", database = connect) {
  return async function post(request: Request) {
    try {
      if (request.method !== "POST") return methodDenied();
      const cfg = settings();
      perimeter(request, cfg.origin);
      const retry = await checkLimit(request, operation, cfg.secret, limits);
      if (retry) return json(429, { error: "LIMITED" }, { "Retry-After": String(retry) });
      const raw = await read(request);
      const parsed = (operation === "create" ? createSchema : updateSchema).safeParse(raw);
      if (!parsed.success) throw new ChatError(400, "INVALID");
      if (parsed.data.honeypot) return json(200, { accepted: false });
      const token = request.headers.get("x-chat-update");
      if (operation === "create" && token !== null) throw new ChatError(400, "INVALID");
      if (operation === "update" && !token) throw new ChatError(401, "INVALID_TOKEN");
      const sql = database(cfg.url);
      const result = await accept(sql, cfg, parsed.data, token ?? undefined);
      if (result.alert) {
        try {
          await dispatch(sql, cfg, result.alert);
        } catch {
          // Committed. Pending or uncertain dispatch remains visible in recovery.
        }
      }
      return json(result.status, result.body);
    } catch (error) {
      if (error instanceof ChatError) return json(error.status, { error: error.message });
      return json(503, { error: "CHAT_UNAVAILABLE" });
    }
  };
}

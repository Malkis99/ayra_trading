/** Capped streaming read of a request body (shared by game handlers). */
import { reply, type ApiHttp } from "./day-api";

export async function readCapped(req: Request, max: number): Promise<{ ok: true; text: string; bytes: number } | { ok: false; http: ApiHttp }> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return { ok: false, http: reply(413, { error: "too_large" }) };
  if (!req.body) return { ok: true, text: "", bytes: 0 };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    let result: ReadableStreamReadResult<Uint8Array>;
    try {
      result = await reader.read();
    } catch {
      await reader.cancel().catch(() => undefined);
      return { ok: false, http: reply(400, { error: "bad_request" }) };
    }
    const { done, value } = result;
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel().catch(() => undefined);
      return { ok: false, http: reply(413, { error: "too_large" }) };
    }
    chunks.push(value);
  }
  const all = new Uint8Array(bytes);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(all), bytes };
  } catch {
    return { ok: false, http: reply(400, { error: "bad_request" }) };
  }
}
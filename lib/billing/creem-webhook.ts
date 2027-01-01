import { createHmac, timingSafeEqual } from "node:crypto";

export type CreemTestEvent = { id: string; eventType: string; created_at: number; object: Record<string, unknown> };

/** Verify the exact provider body before parsing or performing any action. Test events only. */
export function verifyCreemTestEvent(raw: string, signature: string | null, secret: string): CreemTestEvent | null {
  if (!secret || !signature || !/^[0-9a-f]{64}$/i.test(signature) || Buffer.byteLength(raw) > 1024 * 1024) return null;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest();
  const received = Buffer.from(signature, "hex");
  if (!timingSafeEqual(expected, received)) return null;
  try {
    const event = JSON.parse(raw) as CreemTestEvent;
    if (typeof event.id !== "string" || !/^evt_[A-Za-z0-9_-]+$/.test(event.id) || typeof event.eventType !== "string" || !Number.isSafeInteger(event.created_at) || !event.object || typeof event.object !== "object" || Array.isArray(event.object)) return null;
    if (event.object.mode !== "test" && event.object.mode !== "sandbox") return null;
    return event;
  } catch { return null; }
}

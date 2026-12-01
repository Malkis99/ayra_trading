import { validateUserId } from "@/lib/storage";
import { FocusDataError, migrateFocusV1 } from "@/lib/market/market-focus";

/**
 * The Market Focus database itself: opening, the per-space epoch and erasing a space. Kept apart from the Focus logic
 * (custom sessions, alerts → the Temporal polyfill), so erasing a profile does not need that code on every page.
 */
export const FOCUS_DATABASE = "ayra_market_focus_v1";
export const FOCUS_EVENT = "ayra-market-focus-change", FOCUS_CHANNEL = "ayra-market-focus-local";
export type FocusNotice = { spaceId: string; instrumentId: string | null };
export function validateFocusSpace(space: string) {
  if (space === "guest") return;
  if (!space.startsWith("account:")) throw new FocusDataError("invalid");
  validateUserId(space.slice(8));
}
export function notifyFocus(detail: FocusNotice) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail }));
  try { const channel = new BroadcastChannel(FOCUS_CHANNEL); channel.postMessage(detail); channel.close(); } catch { /* focus/visibility refresh remains available */ }
}
export function openFocusDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let done = false;
    const request = indexedDB.open(name, 2);
    const fail = () => { done = true; reject(new FocusDataError("storage")); };
    request.onupgradeneeded = event => {
      const db = request.result, tx = request.transaction!;
      if ((event as IDBVersionChangeEvent).oldVersion === 0) {
        db.createObjectStore("entries", { keyPath: ["spaceId", "instrumentId"] });
        db.createObjectStore("preferences", { keyPath: "spaceId" });
      }
      db.createObjectStore("spaces", { keyPath: "spaceId" });
      if ((event as IDBVersionChangeEvent).oldVersion === 1) {
        const cursor = tx.objectStore("entries").openCursor();
        cursor.onsuccess = () => {
          const row = cursor.result; if (!row) return;
          try { const migrated = migrateFocusV1(row.value); if (migrated !== row.value) row.update(migrated); row.continue(); }
          catch { tx.abort(); }
        };
      }
    };
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); if (done) request.result.close(); else resolve(request.result); };
    request.onerror = request.onblocked = fail;
  });
}
/** A read-only probe never creates an empty database just to export/clear a profile. */
export function existingFocusDatabase(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let absent = false, blocked = false;
    const request = indexedDB.open(name);
    request.onupgradeneeded = () => { absent = true; request.transaction!.abort(); };
    request.onerror = () => absent ? resolve(null) : reject(new FocusDataError("storage"));
    request.onblocked = () => { blocked = true; reject(new FocusDataError("storage")); };
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => db.close(); if (blocked) db.close(); else if (db.version > 2) { db.close(); reject(new FocusDataError("unsupported")); } else resolve(db); };
  });
}
export function focusControl(raw: unknown, space: string): number {
  if (raw === undefined) return 0;
  if (!raw || typeof raw !== "object" || !("spaceId" in raw) || raw.spaceId !== space || !("epoch" in raw) || !Number.isSafeInteger(raw.epoch) || Number(raw.epoch) < 0) throw new FocusDataError("invalid");
  return Number(raw.epoch);
}
export async function clearFocusSpace(name: string, space: string) {
  validateFocusSpace(space); const probe = await existingFocusDatabase(name); if (!probe) return; probe.close();
  const db = await openFocusDatabase(name);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["entries", "preferences", "spaces"], "readwrite");
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(new FocusDataError("storage")); };
    try {
      const control = tx.objectStore("spaces").get(space);
      control.onsuccess = () => { try { const epoch = focusControl(control.result, space) + 1; if (!Number.isSafeInteger(epoch)) throw new FocusDataError("invalid"); tx.objectStore("spaces").put({ spaceId: space, epoch }); } catch { tx.abort(); } };
      const cursor = tx.objectStore("entries").openCursor();
      cursor.onsuccess = () => { const row = cursor.result; if (!row) return; try { if (Array.isArray(row.key) && row.key[0] === space) row.delete(); row.continue(); } catch { tx.abort(); } };
      tx.objectStore("preferences").delete(space);
    } catch { tx.abort(); }
  });
  notifyFocus({ spaceId: space, instrumentId: null });
}

import { clearedFocus, FocusDataError, parseFocus, patchFocus, type FocusEntry, type FocusPatch } from "@/lib/market/market-focus";
import type { InstrumentId } from "@/lib/market/instruments";
import { alertsOf, claimAlert, recordCompletion, type FocusAlert } from "@/lib/market/focus-notifications";
import type { SessionSettings } from "@/lib/market/sessions";
import { FOCUS_CATALOG_NOTICE, catalogFromPreference, catalogSnapshot, patchCatalog, type CatalogCommand, type CatalogSnapshot } from "@/lib/market/focus-catalog";
import { customAlertCurrent, armCustomSelection } from "@/lib/market/custom-session-alerts";
import { FOCUS_CHANNEL as CHANNEL, FOCUS_DATABASE, FOCUS_EVENT as EVENT, clearFocusSpace, existingFocusDatabase, focusControl, notifyFocus as notify, openFocusDatabase, validateFocusSpace as validateSpace, type FocusNotice } from "./market-focus-db";

export { FOCUS_DATABASE, type FocusNotice };
export function subscribeFocus(listener: (notice: FocusNotice) => void) {
  const received = (detail: FocusNotice) => { if (detail && typeof detail.spaceId === "string" && (typeof detail.instrumentId === "string" || detail.instrumentId === null)) listener(detail); };
  const local = (event: Event) => received((event as CustomEvent<FocusNotice>).detail);
  window.addEventListener(EVENT, local);
  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel(CHANNEL); channel.onmessage = event => received(event.data); } catch { /* no polling */ }
  return () => { window.removeEventListener(EVENT, local); channel?.close(); };
}
/** Separate local database. No Market cloud events, REST, metadata outbox, or production schema. */
export class FocusStorage {
  constructor(private name = FOCUS_DATABASE) {}
  private open(): Promise<IDBDatabase> { return openFocusDatabase(this.name); }
  private async transaction<T>(space: string, storeName: "entries" | "preferences" | "spaces", key: IDBValidKey, write: boolean,
    apply: (raw: unknown, store: IDBObjectStore, preference?: unknown) => T, epoch?: number, withCatalog = false): Promise<T> {
    validateSpace(space);
    const db = await this.open();
    return new Promise((resolve, reject) => {
      let value: T, failure: unknown;
      let tx: IDBTransaction;
      try { tx = db.transaction([...new Set([storeName, ...(epoch === undefined ? [] : ["spaces"]), ...(withCatalog ? ["preferences"] : [])])], write ? "readwrite" : "readonly"); }
      catch (error) { db.close(); reject(error); return; }
      const store = tx.objectStore(storeName);
      const load = () => {
        const read = (preference?: unknown) => { const request = store.get(key); request.onsuccess = () => { try { value = apply(request.result, store, preference); } catch (e) { failure = e; tx.abort(); } }; };
        if (withCatalog) { const pref = tx.objectStore("preferences").get(space); pref.onsuccess = () => read(pref.result); } else read();
      };
      if (epoch === undefined) load();
      else {
        const guard = tx.objectStore("spaces").get(space);
        guard.onsuccess = () => { try { if (this.control(guard.result, space) !== epoch) throw new FocusDataError("cleared"); load(); } catch (e) { failure = e; tx.abort(); } };
      }
      tx.oncomplete = () => { db.close(); resolve(value); };
      tx.onabort = tx.onerror = () => { db.close(); reject(failure ?? new FocusDataError("storage")); };
    });
  }
  private control(raw: unknown, space: string): number { return focusControl(raw, space); }
  epoch(space: string) { return this.transaction(space, "spaces", space, false, raw => this.control(raw, space)); }
  read(space: string, id: InstrumentId, epoch?: number) { return this.transaction(space, "entries", [space, id], false, raw => parseFocus(raw, space, id), epoch); }
  private async change(space: string, id: InstrumentId, change: (entry: FocusEntry, preference?: unknown) => { entry: FocusEntry; write: boolean }, epoch?: number, withCatalog = false, current: () => boolean = () => true) {
    const ticket = epoch ?? await this.epoch(space);
    const result = await this.transaction(space, "entries", [space, id], true, (raw, store, preference) => {
      if (!current()) throw new FocusDataError("cleared");
      const entry = parseFocus(raw, space, id), result = change(entry, preference);
      if (result.write) {
        if (entry.revision + 1 >= Number.MAX_SAFE_INTEGER) throw new FocusDataError("invalid");
        result.entry = { ...result.entry, revision: entry.revision + 1 };
        store.put(result.entry);
      }
      return result;
    }, ticket, withCatalog);
    if (result.write) notify({ spaceId: space, instrumentId: id });
    return result;
  }
  async patch(space: string, id: InstrumentId, patch: FocusPatch, epoch?: number, current?: () => boolean) {
    return (await this.change(space, id, (entry, preference) => {
      if ("custom" in patch) {
        const catalog = catalogFromPreference(preference, space), item = catalog.items.find(value => value.id === patch.id);
        if (!item || item.deleted || item.kind !== patch.custom || item.revision !== patch.catalogRevision) throw new FocusDataError("conflict");
      }
      const now=Date.now(), changed=patchFocus(entry,patch);
      const selected="custom" in patch && patch.custom === "session" ? armCustomSelection(entry,changed,now) : changed;
      return { entry: recordCompletion(entry, selected, patch, now), write: true };
    }, epoch, "custom" in patch, current)).entry;
  }
  async catalog(space: string): Promise<CatalogSnapshot> { const snapshot = await this.exportSpace(space); return catalogSnapshot(snapshot.preferences, snapshot.entries, space); }
  async changeCatalog(space: string, selected: InstrumentId, command: CatalogCommand, epoch: number, current: () => boolean = () => true): Promise<CatalogSnapshot> {
    validateSpace(space); const db = await this.open();
    const result = await new Promise<CatalogSnapshot>((resolve, reject) => {
      let tx: IDBTransaction;
      try { tx = db.transaction(["entries", "preferences", "spaces"], "readwrite"); } catch (error) { db.close(); reject(error); return; }
      let failure: unknown, result: CatalogSnapshot, preference: unknown, ready = 0;
      const rows: unknown[] = [];
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(failure ?? new FocusDataError("storage")); };
      const fail = (error: unknown) => { failure = error; tx.abort(); };
      const finish = () => {
        if (++ready !== 3) return;
        try {
          if (!current()) throw new FocusDataError("cleared");
          this.preference(preference, space);
          const snapshot = catalogSnapshot(preference, rows, space), catalog = patchCatalog(snapshot, command, space);
          tx.objectStore("preferences").put({ ...(preference as object | undefined), version: 1, spaceId: space, selectedInstrumentId: this.preference(preference, space) ?? selected, customCatalog: catalog });
          result = { ...snapshot, catalog };
        } catch (error) { fail(error); }
      };
      const guard = tx.objectStore("spaces").get(space);
      guard.onsuccess = () => { try { if (this.control(guard.result, space) !== epoch) throw new FocusDataError("cleared"); finish(); } catch (error) { fail(error); } };
      const pref = tx.objectStore("preferences").get(space); pref.onsuccess = () => { preference = pref.result; finish(); };
      const cursor = tx.objectStore("entries").openCursor(); cursor.onsuccess = () => { try { const row = cursor.result; if (!row) { finish(); return; } if (Array.isArray(row.key) && row.key[0] === space) rows.push(row.value); row.continue(); } catch (error) { fail(error); } };
    });
    notify({ spaceId: space, instrumentId: FOCUS_CATALOG_NOTICE });
    return result;
  }
  async configureAlerts(space: string, id: InstrumentId, revision: number, values: { completion: boolean; session: boolean; lead: number; reminder: number | null }, epoch: number) {
    return (await this.change(space, id, entry => {
      const a = alertsOf(entry);
      if (a.revision !== revision) throw new FocusDataError("conflict");
      if (typeof values.completion !== "boolean" || typeof values.session !== "boolean" || ![0, 5, 15].includes(values.lead)
        || !(values.reminder === null || Number.isSafeInteger(values.reminder) && values.reminder > Date.now() && Number.isFinite(new Date(values.reminder).getTime()))) throw new FocusDataError("invalid");
      if (!Number.isSafeInteger(a.revision + 1)) throw new FocusDataError("invalid");
      return { entry: { ...entry, localAlerts: { ...a, ...values, revision: a.revision + 1, enabledAt: Date.now(), completionEvent: null } }, write: true };
    }, epoch)).entry;
  }
  async claimAlert(space: string, id: InstrumentId, alert: FocusAlert, epoch: number, hours?: SessionSettings) {
    return (await this.change(space, id, (entry, preference) => {
      const next = claimAlert(entry, alert, Date.now(), hours, alert.custom ? catalogFromPreference(preference,space) : undefined);
      return { entry: next ?? entry, write: next !== null };
    }, epoch, !!alert.custom)).write;
  }
  async currentCustomAlert(space: string, id: InstrumentId, alert: FocusAlert, epoch: number) {
    return this.transaction(space,"entries",[space,id],false,(raw,_store,preference) => !!alert.custom && customAlertCurrent(parseFocus(raw,space,id),catalogFromPreference(preference,space),alert.custom),epoch,true);
  }
  async reset(space: string, id: InstrumentId, revision: number, epoch?: number, current?: () => boolean) {
    const result = await this.change(space, id, entry => entry.revision === revision ? { entry: clearedFocus(entry), write: true } : { entry, write: false }, epoch, false, current);
    return { kind: result.write ? "saved" as const : "conflict" as const, entry: result.entry };
  }
  private preference(raw: unknown, space: string): string | null {
    if (raw === undefined) return null;
    if (raw && typeof raw === "object" && "version" in raw && typeof raw.version === "number" && raw.version > 1) throw new FocusDataError("unsupported");
    if (!raw || typeof raw !== "object" || !("version" in raw) || raw.version !== 1 || !("spaceId" in raw) || raw.spaceId !== space || !("selectedInstrumentId" in raw) || typeof raw.selectedInstrumentId !== "string") throw new FocusDataError("invalid");
    return raw.selectedInstrumentId;
  }
  selection(space: string) { return this.transaction(space, "preferences", space, false, raw => this.preference(raw, space)); }
  async select(space: string, id: InstrumentId, epoch?: number, current: () => boolean = () => true) {
    const ticket = epoch ?? await this.epoch(space);
    await this.transaction(space, "preferences", space, true, (raw, store) => {
      if (!current()) throw new FocusDataError("cleared");
      this.preference(raw, space);
      store.put({ ...(raw as object | undefined), version: 1, spaceId: space, selectedInstrumentId: id });
    }, ticket);
  }
  /** A read-only probe never creates an empty database just to export/clear a profile. */
  private existing(): Promise<IDBDatabase | null> { return existingFocusDatabase(this.name); }
  async exportSpace(space: string): Promise<FocusSnapshot> {
    validateSpace(space); const db = await this.existing();
    if (!db) return { databaseVersion: 2, entries: [], preferences: null };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["entries", "preferences"], "readonly"), rows: unknown[] = [];
      const cursor = tx.objectStore("entries").openCursor(), pref = tx.objectStore("preferences").get(space);
      cursor.onsuccess = () => { const row = cursor.result; if (!row) return; if (Array.isArray(row.key) && row.key[0] === space) rows.push(row.value); row.continue(); };
      tx.oncomplete = () => { const snapshot = { databaseVersion: db.version, entries: rows, preferences: pref.result ?? null }; db.close(); resolve(snapshot); };
      tx.onerror = tx.onabort = () => { db.close(); reject(new FocusDataError("storage")); };
    });
  }
  clearSpace(space: string) { return clearFocusSpace(this.name, space); }
}
export interface FocusSnapshot { databaseVersion: number; entries: unknown[]; preferences: unknown }
export const focusStorage = new FocusStorage();

import { AppStorage, validateUserId } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { parseRiskBundle, RiskError } from "@/lib/journal/risk/model";
import { riskChanges, type RiskObject } from "@/lib/journal/risk/records";
import { emptyRiskBundle, type RiskBundle, type RiskReceipt } from "@/lib/journal/risk/types";

export const RISK_DATABASE = "ayra-journal-risk-v1";
export interface RiskPending { id: string; expectedRemoteRevision: number; changes: RiskObject[]; }
export interface RiskLocalRow {
  space: string; bundle: RiskBundle; remoteRevision: number; pending: RiskPending[];
  conflict: { revision: number; document: RiskBundle } | null;
  backups: RiskBundle[];
  receiptIntents?: RiskReceipt[];
}
let generation = 0, watching = false;
/** Generation, not just space equality: A → B → A cannot revive an old asynchronous operation. */
export function riskScopeTicket() {
  if (!watching && typeof window !== "undefined") { watching = true; spaceTabChannel.subscribe(() => { generation++; }); }
  const space = AppStorage.getActiveSpaceId(), current = generation;
  return { space, active: () => AppStorage.getActiveSpaceId() === space && generation === current };
}
function validateSpace(space: string) {
  if (space === "guest") return;
  if (!space.startsWith("account:")) throw new RiskError("scope");
  try { validateUserId(space.slice(8)); } catch { throw new RiskError("scope"); }
}
const emptyRow = (space: string): RiskLocalRow => ({ space, bundle: emptyRiskBundle(), remoteRevision: 0, pending: [], conflict: null, backups: [] });
function parseRow(raw: unknown, space: string): RiskLocalRow {
  if (raw === undefined) return emptyRow(space);
  if (!raw || typeof raw !== "object" || !("space" in raw) || raw.space !== space || !("bundle" in raw) || !("remoteRevision" in raw) || !Number.isSafeInteger(raw.remoteRevision) || Number(raw.remoteRevision) < 0 || !("pending" in raw) || !Array.isArray(raw.pending) || !("backups" in raw) || !Array.isArray(raw.backups) || !("conflict" in raw)) throw new RiskError("invalid");
  const row = raw as RiskLocalRow;
  const bundle = parseRiskBundle(row.bundle);
  for (const operation of row.pending) {
    if (!operation || typeof operation.id !== "string" || !Number.isSafeInteger(operation.expectedRemoteRevision) || operation.expectedRemoteRevision < 0) throw new RiskError("invalid");
    if (!Array.isArray(operation.changes) || operation.changes.some(change => !change || typeof change.id !== "string" || !change.data || typeof change.data !== "object")) throw new RiskError("invalid");
  }
  row.backups.forEach(parseRiskBundle);
  if(row.receiptIntents!==undefined){if(!Array.isArray(row.receiptIntents))throw new RiskError("invalid");for(const receipt of row.receiptIntents)if(!bundle.receipts.some(item=>item.id===receipt.id))parseRiskBundle({...bundle,receipts:[...bundle.receipts,receipt]});}
  if (row.conflict) { if (!Number.isSafeInteger(row.conflict.revision) || row.conflict.revision < 0) throw new RiskError("invalid"); parseRiskBundle(row.conflict.document); }
  return { ...row, bundle };
}
const EVENT = "ayra:risk-changed", CHANNEL = "ayra-risk";
function notify(space: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVENT, {detail:space}));
  try { const channel = new BroadcastChannel(CHANNEL); channel.postMessage(space); channel.close(); } catch { /* focus refresh remains available */ }
}
export function subscribeRisk(space: string, changed: () => void) {
  const local = (event: Event) => { if ((event as CustomEvent<unknown>).detail === space) changed(); };
  window.addEventListener(EVENT, local); window.addEventListener("focus", changed);
  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel(CHANNEL); channel.onmessage = event => { if (event.data === space) changed(); }; } catch { /* no polling */ }
  return () => { window.removeEventListener(EVENT, local); window.removeEventListener("focus", changed); channel?.close(); };
}
export class RiskStore {
  constructor(private name = RISK_DATABASE) {}
  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      let failed = false;
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("spaces", {keyPath:"space"});
      request.onblocked = request.onerror = () => { failed = true; reject(new RiskError("storage")); };
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => db.close(); if (failed) db.close(); else resolve(db); };
    });
  }
  private async transaction<T>(space: string, write: boolean, apply: (row: RiskLocalRow, save: (next: RiskLocalRow) => void) => T, active: () => boolean): Promise<T> {
    validateSpace(space);
    if (!active()) throw new RiskError("scope");
    let db: IDBDatabase;
    try { db = await this.open(); } catch { throw new RiskError("storage"); }
    return new Promise((resolve,reject) => {
      let result: T, failure: unknown, wrote = false;
      if (!active()) { db.close(); reject(new RiskError("scope")); return; }
      const tx = db.transaction("spaces", write ? "readwrite" : "readonly"), store = tx.objectStore("spaces");
      const request = store.get(space);
      request.onsuccess = () => {
        try {
          if (!active()) throw new RiskError("scope");
          result = apply(parseRow(request.result, space), next => { if (!write || next.space !== space || !active()) throw new RiskError("scope"); parseRow(next,space); store.put(next); wrote = true; });
        } catch(error) { failure=error; tx.abort(); }
      };
      tx.oncomplete = () => { db.close(); if (!active()) reject(new RiskError("scope")); else { if (wrote) notify(space); resolve(result); } };
      tx.onerror = tx.onabort = () => { db.close(); reject(failure ?? new RiskError("storage")); };
    });
  }
  read(space: string, active = () => true) { return this.transaction(space,false,row => row,active); }
  stageReceipt(space:string,receipt:RiskReceipt,active=()=>true) {
    return this.transaction(space,true,(row,save)=>{
      const old=row.receiptIntents?.find(item=>item.id===receipt.id);
      if(old) {if(JSON.stringify(old)!==JSON.stringify(receipt))throw new RiskError("historical");return row;}
      parseRiskBundle({...row.bundle,receipts:[...row.bundle.receipts,receipt]});
      const next={...row,receiptIntents:[...(row.receiptIntents??[]),receipt]};save(next);return next;
    },active);
  }
  finishReceipt(space:string,receipt:RiskReceipt,active=()=>true) {
    return this.transaction(space,true,(row,save)=>{
      const old=row.bundle.receipts.find(item=>item.id===receipt.id);
      if(old&&JSON.stringify(old)!==JSON.stringify(receipt))throw new RiskError("historical");
      const bundle=parseRiskBundle({...row.bundle,revision:row.bundle.revision+1,receipts:old?row.bundle.receipts:[...row.bundle.receipts,receipt]});
      const changes=riskChanges(row.bundle,bundle);
      const next={...row,bundle,receiptIntents:(row.receiptIntents??[]).filter(item=>item.id!==receipt.id),pending:space==="guest"||!changes.length?row.pending:[...row.pending,{id:crypto.randomUUID(),expectedRemoteRevision:row.remoteRevision+row.pending.length,changes}]};
      save(next);return next;
    },active);
  }
  change(space: string, expectedRevision: number, apply: (bundle: RiskBundle) => RiskBundle, active = () => true, operationId = crypto.randomUUID()): Promise<RiskLocalRow> {
    return this.transaction(space,true,(row,save) => {
      if (row.bundle.revision !== expectedRevision) throw new RiskError("conflict");
      const proposed = parseRiskBundle(apply(structuredClone(row.bundle)));
      const bundle = parseRiskBundle({...proposed, revision:row.bundle.revision+1});
      const changes = riskChanges(row.bundle,bundle);
      const pending = space === "guest" || !changes.length ? row.pending : [...row.pending, {id:operationId, expectedRemoteRevision:row.remoteRevision+row.pending.length, changes}];
      const next = {...row,bundle,pending}; save(next); return next;
    },active);
  }
  acknowledge(space: string, operationId: string, remoteRevision: number, active = () => true) {
    return this.transaction(space,true,(row,save) => {
      if (row.pending[0]?.id !== operationId || remoteRevision !== row.pending[0].expectedRemoteRevision+1) throw new RiskError("conflict");
      const next = {...row,remoteRevision,pending:row.pending.slice(1)}; save(next); return next;
    },active);
  }
  receive(space: string, remoteRevision: number, raw: unknown, active = () => true) {
    const document = parseRiskBundle(raw);
    return this.transaction(space,true,(row,save) => {
      if (!Number.isSafeInteger(remoteRevision) || remoteRevision < row.remoteRevision) throw new RiskError("invalid");
      if (remoteRevision === row.remoteRevision) return row;
      let missingHistory = false;
      try { riskChanges(row.bundle,document); } catch { missingHistory = true; }
      if (row.pending.length || missingHistory) { const next={...row,conflict:{revision:remoteRevision,document}}; save(next); return next; }
      const bundle = {...document,revision:row.bundle.revision+1};
      const next={...row,bundle,remoteRevision,conflict:null}; save(next); return next;
    },active);
  }
  acceptCloud(space: string, expectedRevision: number, active = () => true) {
    return this.transaction(space,true,(row,save) => {
      if (!row.conflict || row.bundle.revision !== expectedRevision) throw new RiskError("conflict");
      // Explicit resolution keeps the entire local draft as a recoverable backup. No silent loss.
      const next: RiskLocalRow = {...row,bundle:{...row.conflict.document,revision:row.bundle.revision+1},remoteRevision:row.conflict.revision,pending:[],conflict:null,backups:[...row.backups,row.bundle]};
      save(next); return next;
    },active);
  }
}
export const riskStore = new RiskStore();

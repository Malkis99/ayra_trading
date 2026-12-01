import type { TradingPlan, WeekPlan } from './types';
import { AppStorage } from '@/lib/storage';

export type PlanRecord = TradingPlan | WeekPlan;
export type PlanWriteState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';
export type PlanDraft<T extends PlanRecord = PlanRecord> = { id: string; scope: string; kind: 'day' | 'week'; key: string; base: T | null; value: T };
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export class PlanConflict extends Error { constructor() { super('Plan changed'); } }

/** Three-way merge: independent fields merge; arrays are indivisible (including structural checklist edits). */
export function mergePlan<T extends PlanRecord>(base: T | null, mine: T, current: T | null): T {
  if (!base) { if (current && !equal(current, mine)) throw new PlanConflict(); return mine; }
  if (!current || current.deletedAt || base.deletedAt) throw new PlanConflict();
  function merge(b: unknown, m: unknown, c: unknown): unknown {
    if (equal(m, b)) return c;
    if (equal(c, b) || equal(m, c)) return m;
    if (object(b) && object(m) && object(c)) {
      const out: Record<string, unknown> = {};
      for (const key of new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(c)])) {
        if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new PlanConflict();
        out[key] = ['updatedAt', 'deletedAt', 'firstSavedAt'].includes(key) ? c[key] : merge(b[key], m[key], c[key]);
      }
      return out;
    }
    throw new PlanConflict();
  }
  return merge(base, mine, current) as T;
}

/** Shared with every UI writer/restore. No unlocked fallback that could acknowledge a racing write. */
export async function withPlanLock<T>(scope: string, run: () => T): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) throw new Error('Atomic plan writes unavailable');
  return navigator.locks.request(`ayra:journal-plan:${scope}`, () => {
    if (AppStorage.getActiveSpaceId() !== scope) throw new Error('Plan owner changed');
    return run();
  });
}

let database: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('ayra-plan-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = undefined; }; resolve(request.result); };
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onblocked = () => { database = undefined; reject(new Error('Draft storage blocked')); };
  });
  return database;
}
async function draftsTransaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('drafts', mode), request = run(tx.objectStore('drafts'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Draft write failed'));
  });
}
export const planDrafts = {
  put: (draft: PlanDraft) => draftsTransaction('readwrite', store => store.put(draft)),
  remove: (id: string) => draftsTransaction('readwrite', store => store.delete(id)),
  async list(scope: string): Promise<PlanDraft[]> {
    return (await draftsTransaction('readonly', store => store.getAll()) as PlanDraft[]).filter(row => row.scope === scope);
  },
};

/** Durable drafts are evidence of unsaved intent, never a second source of confirmed Journal records. */
export class ReliablePlanQueue<T extends PlanRecord> {
  private base: T | null = null;
  private pending: PlanDraft<T> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private durable: Promise<unknown> = Promise.resolve();
  private running: Promise<boolean> | null = null;
  private readonly id = crypto.randomUUID();
  private recoveryId: string | null = null;
  constructor(private kind: 'day' | 'week', private scope: string,
    private read: (key: string) => T | null, private save: (value: T) => T,
    private state: (state: PlanWriteState) => void, private saved: (value: T, original: T) => void) {}
  observe(value: T | null) { if (!this.hasPending()) this.base = value; }
  draft() { return this.pending; }
  retainAndReload() { clearTimeout(this.timer); this.pending = null; this.state('idle'); }
  hasPending() { return this.pending !== null || this.running !== null; }
  recover(draft: PlanDraft<T>) {
    if (draft.scope !== this.scope || draft.kind !== this.kind) throw new Error('Other owner');
    this.recoveryId = draft.id; this.base = draft.base; this.enqueue(draft.value);
  }
  enqueue(value: T) {
    this.pending = { id: this.id, scope: this.scope, kind: this.kind, key: 'date' in value ? value.date : value.weekStartDate, base: this.base, value };
    const draft = this.pending;
    this.state('saving');
    // Chain writes so a slow older draft transaction cannot replace a newer edit.
    this.durable = this.durable.catch(() => undefined).then(() => planDrafts.put(draft));
    void this.durable.catch(() => this.state('error'));
    clearTimeout(this.timer); this.timer = setTimeout(() => { void this.flush(); }, 500);
  }
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.running) { const ok = await this.running; return ok && this.pending ? this.flush() : ok; }
    if (!this.pending) return true;
    const draft = this.pending;
    this.running = (async () => {
      try {
        await this.durable; // recovery must be durable before attempting the confirmed Journal write
        const saved = await withPlanLock(this.scope, () => {
          const value = mergePlan(draft.base, draft.value, this.read(draft.key));
          return this.save(value);
        });
        this.base = saved;
        if (this.pending === draft) {
          this.pending = null;
          await planDrafts.remove(this.id);
          if (this.recoveryId) { await planDrafts.remove(this.recoveryId); this.recoveryId = null; }
          this.saved(saved, draft.value); this.state('saved');
        } else if (this.pending) {
          this.pending = { ...this.pending, base: saved, value: mergePlan(draft.value, this.pending.value, saved) };
          const next = this.pending;
          this.durable = this.durable.catch(() => undefined).then(() => planDrafts.put(next));
        }
        return true;
      } catch (error) { this.state(error instanceof PlanConflict ? 'conflict' : 'error'); return false; }
    })();
    try { return await this.running; } finally { this.running = null; }
  }
}

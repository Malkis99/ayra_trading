/**
 * SYNC-05 browser harness: bundled by e2e/sync-runtime-idb.spec.ts and injected into blank pages of real Chromium /
 * Firefox / WebKit. The coordinator, lease and store are the production lib/sync code over the browser's IndexedDB and
 * real timers; the transport calls back into ONE Node-side fake server shared by every tab (page.exposeFunction).
 */
import { captureSyncScope, type SyncOwnerContext } from "../../lib/sync/scope";
import { createSyncLocalStore, SyncStoreError } from "../../lib/sync/local";
import { createSyncCoordinator, type SyncCoordinator, type SyncTransport, type SyncRuntimeConfig } from "../../lib/sync/runtime";

const A = "00000000-0000-4000-8000-0000000000a1";
const ctx: SyncOwnerContext = {
  confirmedUserId: A, project: "e2e-project", dataEpoch: "5", controlRevision: "1", lifecycle: "active",
  activeSpace: `account:${A}`, loadedSpace: `account:${A}`, authGeneration: 1, spaceGeneration: 1,
};
const now = () => ctx;
const scope = () => captureSyncScope(ctx)!;
const op = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const reasonOf = (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other:${String((e as Error)?.name ?? e)}`);
type Bridge = { __syncSend(cmd: unknown): Promise<unknown>; __syncRead(req: unknown): Promise<unknown> };
const bridge = globalThis as unknown as Bridge;

const transport: SyncTransport = {
  async send(cmd, signal) {
    const result = bridge.__syncSend(cmd);
    return new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      result.then((r) => resolve(r as never), reject);
    });
  },
  async readChanges(req) { return (await bridge.__syncRead(req)) as never; },
};
const store = createSyncLocalStore({ idb: indexedDB });
let coordinator: SyncCoordinator | null = null;

/** The network the coordinator listens to (the test flips it) and a gate that parks the lease acquisition. */
let online = true;
const listeners = new Set<() => void>();
const network = { isOnline: () => online, subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; } };
const gate = { on: false, reached: false, open: () => undefined as void, wait: Promise.resolve() as Promise<void> };
/** FIX-08: parks a claim AFTER it was committed (the command is `sending` in IndexedDB, nothing is sent yet). */
const claimGate = { on: false, reached: false, open: () => undefined as void, wait: Promise.resolve() as Promise<void> };
const gatedStore = new Proxy(store, {
  get(target, key) {
    const value = (target as unknown as Record<string | symbol, unknown>)[key];
    if (typeof value !== "function") return value;
    if (key === "claimNext") return async (...args: unknown[]) => {
      const claimed = await (value as (...a: unknown[]) => unknown).apply(target, args);
      if (claimGate.on && claimed) { claimGate.reached = true; await claimGate.wait; }
      return claimed;
    };
    if (key === "acquireLease") return async (...args: unknown[]) => { if (gate.on) { gate.reached = true; await gate.wait; } return (value as (...a: unknown[]) => unknown).apply(target, args); };
    return (value as (...a: unknown[]) => unknown).bind(target);
  },
});
let stopping: Promise<unknown> | null = null;
const rawLeasePut = (value: unknown) => new Promise<void>((resolve, reject) => {
  const open = indexedDB.open("ayra_sync_v1");
  open.onsuccess = () => {
    const db = open.result, tx = db.transaction("leases", "readwrite");
    tx.objectStore("leases").put(value);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  };
  open.onerror = () => reject(open.error);
});

const harness = {
  async bind() { try { await store.bindAccount(scope(), now); return "ok"; } catch (e) { return reasonOf(e); } },
  async enqueue(from: number, count: number) {
    for (let n = from; n < from + count; n++) {
      const prepared = await store.prepareCommand(scope(), op(n), { domain: "journal", kind: "journal.mutate", entityId: `t${n}`, action: "create", expectedRevision: null }, { n }, now);
      await store.commitLocalChange(scope(), prepared, now);
    }
    return true;
  },
  start(config: Partial<SyncRuntimeConfig>) {
    coordinator = createSyncCoordinator({ store: gatedStore, transport, now, config, network });
    coordinator.start();
    return true;
  },
  async stop() { await coordinator?.stop(); return coordinator?.status().state ?? null; },
  /** FIX-01: park the next lease acquisition, then stop() while it is in progress. */
  parkAcquisition() {
    let open!: () => void;
    gate.wait = new Promise<void>((r) => { open = r; });
    gate.open = open; gate.on = true; gate.reached = false;
    return true;
  },
  acquisitionParked() { return gate.reached; },
  parkClaim() {
    let open!: () => void;
    claimGate.wait = new Promise<void>((r) => { open = r; });
    claimGate.open = open; claimGate.on = true; claimGate.reached = false;
    return true;
  },
  claimParked() { return claimGate.reached; },
  beginStop() { stopping = coordinator!.stop(); return true; },
  async finishStop() { gate.on = false; gate.open(); claimGate.on = false; claimGate.open(); await stopping; return coordinator?.status().state ?? null; },
  /** FIX-02: the browser goes offline / online. */
  setOnline(next: boolean) { online = next; [...listeners].forEach((l) => l()); return true; },
  /** FIX-04: several lease terms, a claim made in the last one, then the lease record is damaged. */
  async threeTermsThenDamage() {
    let fence = await store.acquireLease(scope(), "holder-term-0001", null, now);
    for (const holder of ["holder-term-0002", "holder-term-0003"]) { await store.releaseLease(fence); fence = await store.acquireLease(scope(), holder, null, now); }
    const claimed = await store.claimNext(scope(), now, fence);
    await rawLeasePut({ project: ctx.project, account: A, holder: 42, token: 3, beat: "x" });
    let readable = "yes";
    try { await store.readLease(ctx.project, A); } catch (e) { readable = reasonOf(e); }
    return { token: fence.token, claim: claimed?.claimId?.split(".")[0] ?? null, readable };
  },
  async quarantine() { return store.quarantineCorrupt(scope(), now); },
  status() { return coordinator?.status() ?? null; },
  async states() { return (await store.readQueue(scope())).commands.map((c) => [c.operationId.slice(-3), c.state] as const); },
  async lease() { const l = await store.readLease(ctx.project, A); return l ? { token: l.token, held: l.holder !== null } : null; },
};
(globalThis as unknown as { SyncRuntime: typeof harness }).SyncRuntime = harness;

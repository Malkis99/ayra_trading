/**
 * SYNC-05B step 4 browser harness: bundled by e2e/sync-bootstrap-idb.spec.ts and injected into blank pages of real
 * Chromium / Firefox / WebKit. The bootstrap coordinator and the store are the production lib/sync code over the
 * browser's IndexedDB and real timers; the transport calls back into ONE Node-side fake server shared by every tab.
 */
import { createSyncBootstrap, type BootstrapTransport, type SyncBootstrapCoordinator } from "../../lib/sync/bootstrap";
import { createSyncLocalStore } from "../../lib/sync/local";
import type { SyncOwnerContext } from "../../lib/sync/scope";

const A = "00000000-0000-4000-8000-0000000000a1", PROJECT = "e2e-project";
let ctx: SyncOwnerContext = {
  confirmedUserId: A, project: PROJECT, dataEpoch: null, controlRevision: null, lifecycle: "unknown",
  activeSpace: `account:${A}`, loadedSpace: `account:${A}`, authGeneration: 1, spaceGeneration: 1,
};
type Bridge = { __bootRead(): Promise<unknown>; __bootProvision(): Promise<unknown> };
const bridge = globalThis as unknown as Bridge;
const abortable = <T>(result: Promise<unknown>, signal: AbortSignal) => new Promise<T>((resolve, reject) => {
  signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  result.then((r) => resolve(r as T), reject);
});
const transport: BootstrapTransport = {
  readBootstrap: (_request, signal) => abortable(bridge.__bootRead(), signal),
  provision: (_request, signal) => abortable(bridge.__bootProvision(), signal),
};
const store = createSyncLocalStore({ idb: indexedDB });
let online = true;
const listeners = new Set<() => void>();
let coordinator: SyncBootstrapCoordinator | null = null;

const harness = {
  start() {
    coordinator = createSyncBootstrap({
      store, transport, now: () => ctx, config: { requestTimeoutMs: 20_000, backoffBaseMs: 200, backoffMaxMs: 1000, retryAfterMaxMs: 1000 },
      install: (c) => { ctx = { ...ctx, dataEpoch: c.dataEpoch, controlRevision: c.controlRevision, lifecycle: c.lifecycle }; },
      network: { isOnline: () => online, subscribe: (l) => { listeners.add(l); return () => { listeners.delete(l); }; } },
    });
    coordinator.start();
    return true;
  },
  setOnline(next: boolean) { online = next; [...listeners].forEach((l) => l()); return true; },
  signOut() { ctx = { ...ctx, confirmedUserId: null, activeSpace: "guest", loadedSpace: "guest", authGeneration: 2, spaceGeneration: 2 }; coordinator?.kick(); return true; },
  status() { return coordinator?.status() ?? null; },
  epoch() { return ctx.dataEpoch; },
  async bound() { return (await store.readAccount(PROJECT, A))?.dataEpoch ?? null; },
};
(globalThis as unknown as { SyncBootstrap: typeof harness }).SyncBootstrap = harness;

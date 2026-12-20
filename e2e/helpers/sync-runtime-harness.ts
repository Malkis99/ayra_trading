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
    coordinator = createSyncCoordinator({ store, transport, now, config });
    coordinator.start();
    return true;
  },
  async stop() { await coordinator?.stop(); return coordinator?.status().state ?? null; },
  status() { return coordinator?.status() ?? null; },
  async states() { return (await store.readQueue(scope())).commands.map((c) => [c.operationId.slice(-3), c.state] as const); },
  async lease() { const l = await store.readLease(ctx.project, A); return l ? { token: l.token, held: l.holder !== null } : null; },
};
(globalThis as unknown as { SyncRuntime: typeof harness }).SyncRuntime = harness;

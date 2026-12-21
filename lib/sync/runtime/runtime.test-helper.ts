/** Test-only helpers for the SYNC-05 runtime: a fake monotonic clock + timers, an idempotent fake server, scenarios. */
import { applied as appliedAnswer, freshStore, identity, liveOwner, op } from "../local/store.test-helper";
import type { ChangesReadScope } from "../changes";
import { SyncStoreError } from "../local/schema";
import type { SyncLocalStore } from "../local/store";
import { createSyncCoordinator, type CoordinatorOptions, type SyncCoordinator } from "./coordinator";
import type { Timers } from "./timers";
import type { FeedResult, OutgoingCommand, SendResult, SyncTransport } from "./transport";

export { appliedAnswer, identity, liveOwner, op };

/** A one-shot barrier: `wait()` parks the caller until the test calls `open()`; `reached` resolves when someone parks. */
export function barrier() {
  let open!: () => void, reached!: () => void;
  const gate = new Promise<void>((r) => { open = r; });
  const arrived = new Promise<void>((r) => { reached = r; });
  return { open, arrived, wait: () => { reached(); return gate; } };
}

type StoreCall = (...args: unknown[]) => unknown;
type Hook = (...args: unknown[]) => Promise<void> | void;
/** The store with hooks around chosen async methods (park, fail once, count). Compose OUTSIDE tracked(). */
export function gated(store: SyncLocalStore, hooks: Partial<Record<keyof SyncLocalStore, { before?: Hook; after?: Hook }>>): SyncLocalStore {
  return new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== "function") return value;
      const hook = hooks[key as keyof SyncLocalStore];
      if (!hook) return (value as StoreCall).bind(target);
      return async (...args: unknown[]) => {
        await hook.before?.(...args);
        const result = await (value as StoreCall).apply(target, args);
        await hook.after?.(result);
        return result;
      };
    },
  });
}
/** A hook that throws one transient store failure, once. */
export function failOnce(reason: "unavailable" | "quota" | "aborted" = "unavailable"): Hook {
  let done = false;
  return () => { if (!done) { done = true; throw new SyncStoreError(reason); } };
}

/** A network status the test drives; counts live subscriptions. */
export function fakeNetwork(initial = true) {
  let online = initial;
  const listeners = new Set<() => void>();
  let subscribed = 0, unsubscribed = 0;
  return {
    isOnline: () => online,
    subscribe: (l: () => void) => { subscribed++; listeners.add(l); return () => { unsubscribed++; listeners.delete(l); }; },
    set(next: boolean) { online = next; [...listeners].forEach((l) => l()); },
    counts: () => ({ subscribed, unsubscribed, live: listeners.size }),
  };
}

/** Store operations still running (any tab of the scenario). Settling waits until there are none. */
let storeBusy = 0;
/** The same store, with every async method counted while it runs (so tests settle on quiescence, not on a guess). */
export function tracked(store: SyncLocalStore): SyncLocalStore {
  return new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const result = (value as (...a: unknown[]) => unknown).apply(target, args);
        if (!(result instanceof Promise)) return result;
        storeBusy++;
        return result.finally(() => { storeBusy--; });
      };
    },
  });
}
/** Settle: event-loop turns until no store operation has been running for QUIET consecutive turns (bounded). */
const QUIET_TURNS = 10, MAX_TURNS = 100_000;
async function settle() {
  for (let turn = 0, quiet = 0; quiet < QUIET_TURNS; turn++) {
    if (turn > MAX_TURNS) throw new Error("fake clock: IndexedDB work did not settle");
    await new Promise((r) => setImmediate(r));
    quiet = storeBusy === 0 ? quiet + 1 : 0;
  }
}

/** Monotonic fake clock with timers; `advance` fires due timers in order and lets IndexedDB work settle. */
export function fakeClock() {
  let mono = 0, seq = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  const timers: Timers = {
    setTimeout(fn, ms) { const id = ++seq; pending.set(id, { at: mono + Math.max(0, ms), fn }); return id; },
    clearTimeout(h) { pending.delete(h as number); },
  };
  const flush = settle;
  async function advance(ms: number) {
    const target = mono + ms;
    for (;;) {
      await flush();
      const due = [...pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      mono = Math.max(mono, due[1].at);
      pending.delete(due[0]);
      due[1].fn();
    }
    mono = target;
    await flush();
  }
  return { timers, monotonic: () => mono, advance, flush, pending: () => pending.size };
}

interface Stored { readonly hash: string; readonly answer: ReturnType<typeof appliedAnswer> }
type ScriptResult = SendResult | "apply" | "apply_then_lose";
export type Script = (cmd: OutgoingCommand, server: FakeServer) => ScriptResult | Promise<ScriptResult>;

/** An idempotent server: one stored result per operationId (a replay repeats it), a per-account feed of changes. */
export class FakeServer implements SyncTransport {
  readonly sends: OutgoingCommand[] = [];
  readonly reads: ChangesReadScope[] = [];
  readonly results = new Map<string, Stored>();
  readonly feed: Array<{ cursor: string; operationId: string; domain: string; entityId: string; revision: string; tombstone: boolean }> = [];
  script: Script[] = [];
  feedScript: Array<(req: ChangesReadScope) => FeedResult | Promise<FeedResult>> = [];
  applies = 0;
  inFlight = 0;
  maxInFlight = 0;
  constructor(readonly project = "test-project", readonly account = "", readonly epoch = "5") {}

  apply(cmd: OutgoingCommand) {
    const known = this.results.get(cmd.operationId);
    if (known) return known.hash === cmd.requestHash ? { ...known.answer, status: "replay" as const } : null;
    this.applies++;
    const revision = String(this.feed.length + 1);
    const answer = appliedAnswer(cmd.operationId, revision, cmd.dataEpoch);
    this.results.set(cmd.operationId, { hash: cmd.requestHash, answer });
    this.feed.push({ cursor: revision, operationId: cmd.operationId, domain: cmd.domain, entityId: cmd.entityId, revision, tombstone: cmd.action === "delete" });
    return answer;
  }
  async send(cmd: OutgoingCommand, signal: AbortSignal): Promise<SendResult> {
    this.sends.push(cmd);
    this.inFlight++; this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      const step = this.script.shift();
      const r = step ? await step(cmd, this) : "apply";
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      if (r === "apply" || r === "apply_then_lose") {
        const answer = this.apply(cmd);
        if (!answer) return { kind: "refused", code: "hash_mismatch" };
        if (r === "apply_then_lose") return { kind: "retry", retryAfterMs: null }; // committed on the server, answer lost
        return { kind: "answer", answer };
      }
      return r;
    } finally { this.inFlight--; }
  }
  async readChanges(req: ChangesReadScope): Promise<FeedResult> {
    this.reads.push(req);
    const step = this.feedScript.shift();
    if (step) return step(req);
    const after = BigInt(req.after);
    const changes = this.feed.filter((c) => BigInt(c.cursor) > after).slice(0, req.limit);
    return { kind: "page", page: { account: req.account, project: req.project, dataEpoch: req.dataEpoch, after: req.after, head: String(this.feed.length), changes } };
  }
}

/** A bound store + live owner + fake clock + server; `coordinator()` builds one more tab over the same database. */
export async function scenario(extra: Partial<CoordinatorOptions> = {}) {
  const s = freshStore(), o = liveOwner(), clock = fakeClock();
  await s.store.bindAccount(o.scope(), o.now);
  const server = new FakeServer("test-project", o.get().confirmedUserId!, "5");
  const coordinators: SyncCoordinator[] = [];
  const coordinator = (more: Partial<CoordinatorOptions> = {}, store: SyncLocalStore = s.another(), wrap: (store: SyncLocalStore) => SyncLocalStore = (x) => x) => {
    const c = createSyncCoordinator({ store: wrap(tracked(store)), transport: server, now: o.now, timers: clock.timers, monotonic: clock.monotonic, random: () => 0.5,
      ...extra, ...more,
      config: { leaseRenewMs: 1000, leaseTtlMs: 3000, leaseCheckMs: 1000, pollMs: 10_000, requestTimeoutMs: 5000, backoffBaseMs: 1000, backoffMaxMs: 8000,
        retryAfterMaxMs: 20_000, recoverAfterMs: 60_000, ...extra.config, ...more.config } });
    coordinators.push(c);
    return c;
  };
  let n = 0;
  const enqueue = async (entity?: string) => {
    const num = ++n;
    entity ??= `t${num}`;
    const prepared = await s.store.prepareCommand(o.scope(), op(num), identity(entity, "create"), { num, entity }, o.now);
    return s.store.commitLocalChange(o.scope(), prepared, o.now);
  };
  const states = async () => (await s.store.readQueue(o.scope())).commands.map((c) => [c.operationId, c.state, c.attempts] as const);
  const stopAll = () => Promise.all(coordinators.map((c) => c.stop()));
  return { ...s, o, clock, server, coordinator, enqueue, states, stopAll };
}

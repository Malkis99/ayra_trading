/**
 * Tests only: a Web Locks manager with the browser's rules (shared or exclusive, first come first served, abort while
 * waiting), plus a pause hook so a test can stop a lock holder at a chosen point and run something else meanwhile.
 */
type Waiter = { mode: LockMode; grant: () => void; signal?: AbortSignal; reject: (e: unknown) => void };

export interface FakeLocks {
  request: LockManager["request"];
  /** Names and modes held right now. */
  held(): { name: string; mode: LockMode }[];
  /** The next grant of this name in this mode waits until the returned release function is called. */
  pauseNext(name: string, mode: LockMode): { granted: Promise<void>; resume: () => void };
}

export function fakeLocks(): FakeLocks {
  const holders = new Map<string, { mode: LockMode; count: number }>();
  const queues = new Map<string, Waiter[]>();
  const pauses: { name: string; mode: LockMode; granted: () => void; gate: Promise<void> }[] = [];

  const compatible = (name: string, mode: LockMode) => {
    const h = holders.get(name);
    if (!h || h.count === 0) return true;
    return h.mode === "shared" && mode === "shared";
  };
  const pump = (name: string) => {
    const q = queues.get(name) ?? [];
    while (q.length && compatible(name, q[0].mode)) {
      const w = q.shift()!;
      const h = holders.get(name);
      holders.set(name, { mode: w.mode, count: h && h.count > 0 ? h.count + 1 : 1 });
      w.grant();
      if (w.mode === "exclusive") break;
    }
  };

  const request = ((name: string, optionsOrCb: unknown, maybeCb?: unknown) => {
    const options = (typeof optionsOrCb === "function" ? {} : optionsOrCb) as LockOptions;
    const cb = (typeof optionsOrCb === "function" ? optionsOrCb : maybeCb) as (lock: Lock | null) => unknown;
    const mode: LockMode = options.mode ?? "exclusive";
    return new Promise<unknown>((resolve, reject) => {
      const waiter: Waiter = {
        mode,
        signal: options.signal,
        reject,
        grant: () => {
          options.signal?.removeEventListener("abort", onAbort);
          const pauseAt = pauses.findIndex((p) => p.name === name && p.mode === mode);
          const pause = pauseAt >= 0 ? pauses.splice(pauseAt, 1)[0] : null;
          const run = async () => {
            if (pause) {
              pause.granted();
              await pause.gate;
            }
            return cb({ name, mode } as Lock);
          };
          run().then(resolve, reject).finally(() => {
            const h = holders.get(name)!;
            h.count -= 1;
            pump(name);
          });
        },
      };
      const onAbort = () => {
        const q = queues.get(name) ?? [];
        const i = q.indexOf(waiter);
        if (i >= 0) {
          q.splice(i, 1);
          reject(new DOMException("The lock request was aborted", "AbortError"));
        }
      };
      if (options.signal?.aborted) {
        reject(new DOMException("The lock request was aborted", "AbortError"));
        return;
      }
      options.signal?.addEventListener("abort", onAbort);
      const q = queues.get(name) ?? [];
      queues.set(name, q);
      q.push(waiter);
      pump(name);
    });
  }) as LockManager["request"];

  return {
    request,
    held: () => [...holders.entries()].filter(([, h]) => h.count > 0).map(([name, h]) => ({ name, mode: h.mode })),
    pauseNext(name, mode) {
      let resume!: () => void;
      let granted!: () => void;
      const gate = new Promise<void>((r) => (resume = r));
      const grantedP = new Promise<void>((r) => (granted = r));
      pauses.push({ name, mode, granted, gate });
      return { granted: grantedP, resume };
    },
  };
}

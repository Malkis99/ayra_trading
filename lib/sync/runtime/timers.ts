/** SYNC-05: injectable timers (tests drive a fake clock; nothing runs after the owner cancels it). */
export interface Timers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
export const systemTimers: Timers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};
export const systemMonotonic = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Runs `call` with a signal aborted by the parent signal or after `ms`; the timer is always cleared. */
export async function withTimeout<T>(timers: Timers, ms: number, parent: AbortSignal, call: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (parent.aborted) controller.abort(); else parent.addEventListener("abort", onAbort, { once: true });
  const handle = timers.setTimeout(() => controller.abort(), ms);
  try {
    return await new Promise<T>((resolve, reject) => {
      controller.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      if (controller.signal.aborted) { reject(new DOMException("Aborted", "AbortError")); return; }
      call(controller.signal).then(resolve, reject);
    });
  } finally {
    timers.clearTimeout(handle);
    parent.removeEventListener("abort", onAbort);
  }
}

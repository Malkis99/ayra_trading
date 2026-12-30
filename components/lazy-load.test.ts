import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useIdleWarmUp, useLazyComponent, useLazyComponentWithRetry } from "./lazy-load";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A loader whose every call is settled by the test, in order. */
function controlled() {
  const calls: { resolve: (v: string) => void; reject: () => void }[] = [];
  const load = vi.fn(() => new Promise<string>((resolve, reject) => { calls.push({ resolve, reject: () => reject(new Error("ChunkLoadError")) }); }));
  return { load, calls };
}
const online = () => act(() => { window.dispatchEvent(new Event("online")); });

describe("useLazyComponent", () => {
  it("is fetched only when wanted, and kept", async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ wanted }) => useLazyComponent(load, wanted), { initialProps: { wanted: false } });
    expect(load).not.toHaveBeenCalled();
    rerender({ wanted: true });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => calls[0].resolve("Section"));
    expect(result.current).toBe("Section");
    rerender({ wanted: false });
    expect(result.current).toBe("Section");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a fetch failed offline waits for the network to come back, then is tried again", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponent(load, true));
    await act(async () => calls[0].reject());
    expect(load).toHaveBeenCalledTimes(1); // no loop while offline
    online();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => calls[1].resolve("Section"));
    expect(result.current).toBe("Section");
  });

  it("the network coming back while the fetch begun offline is still failing is not missed", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponent(load, true));
    online(); // before the failure
    await act(async () => calls[0].reject());
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => calls[1].resolve("Section"));
    expect(result.current).toBe("Section");
  });

  it("a try that joins files still failing from offline is followed by another (CI run 46858003913)", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponent(load, true));
    online();
    await act(async () => calls[0].reject()); // the first file begun offline
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => calls[1].reject()); // the second one, joined by that try
    await waitFor(() => expect(load).toHaveBeenCalledTimes(3));
    await act(async () => calls[2].resolve("Section"));
    expect(result.current).toBe("Section");
  });

  it("never loops: a file that stays missing costs a bounded number of tries per return of the network", async () => {
    const { load, calls } = controlled();
    renderHook(() => useLazyComponent(load, true));
    await act(async () => calls[0].reject());
    online();
    for (let i = 1; i <= 5; i++) {
      await waitFor(() => expect(calls.length).toBeGreaterThan(i));
      await act(async () => calls[i].reject());
    }
    await act(async () => undefined);
    expect(load).toHaveBeenCalledTimes(6); // the first fetch and 5 tries
    online(); // another return of the network gives another few
    await waitFor(() => expect(load).toHaveBeenCalledTimes(7));
  });

  it("stops caring once no longer mounted", async () => {
    const { load, calls } = controlled();
    const { unmount } = renderHook(() => useLazyComponent(load, true));
    unmount();
    await act(async () => calls[0].reject());
    online();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("useLazyComponentWithRetry", () => {
  /** A loader whose every call is settled by the test, in order. */
  function controlled() {
    const calls: { resolve: (v: string) => void; reject: () => void }[] = [];
    const load = vi.fn(() => new Promise<string>((resolve, reject) => { calls.push({ resolve, reject: () => reject(new Error("ChunkLoadError")) }); }));
    return { load, calls };
  }
  const online = () => act(() => { window.dispatchEvent(new Event("online")); });

  it("loads and clears error when component settles", async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ wanted }) => useLazyComponentWithRetry(load, wanted), { initialProps: { wanted: false } });
    expect(load).not.toHaveBeenCalled();
    rerender({ wanted: true });
    await act(async () => calls[0].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
    rerender({ wanted: false });
    expect(result.current.component).toBe("Section");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("sets error after initial load failure, retry function resets it", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    await act(async () => calls[0].reject()); // first attempt fails, tries.current=0 -> error = true
    expect(result.current.component).toBeNull();
    expect(result.current.error).toBe(true);
    await act(async () => { result.current.retry(); });
    expect(result.current.component).toBeNull(); // still null until new load resolves
    expect(result.current.error).toBe(false); // retry cleared error
    expect(load).toHaveBeenCalledTimes(2); // retry triggered second load attempt
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });

  it("automatically retries on network coming back when error is set", async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(() => useLazyComponentWithRetry(load, true));
    await act(async () => calls[0].reject());
    expect(result.current.error).toBe(true);
    online();
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });

  it("error remains true after tries exhausted, retry clears it", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    // First attempt fails; since tries.current=0, error true.
    await act(async () => calls[0].reject());
    expect(result.current.error).toBe(true);
    // Second retry (our retry function) clears error without network event
    await act(async () => { result.current.retry(); });
    expect(result.current.error).toBe(false);
    // Now successful load
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });

  it("a manual retry gives a bounded number of automatic tries before the error returns", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    await act(async () => calls[0].reject()); // tries.current=0: the first failure shows the error at once
    expect(result.current.error).toBe(true);
    await act(async () => { result.current.retry(); });
    expect(result.current.error).toBe(false);
    // The retry grants TRIES_PER_RETURN (=5) more tries after itself: the retry's own attempt and 5 auto-tries; the
    // sixth failure sets the error. No loop: the number of tries is exact.
    for (let i = 1; i <= 6; i++) {
      await waitFor(() => expect(calls.length).toBeGreaterThan(i));
      await act(async () => calls[i].reject());
    }
    await act(async () => undefined);
    expect(load).toHaveBeenCalledTimes(7); // the first fetch, the manual retry and 5 auto-tries
    expect(result.current.error).toBe(true);
    online(); // another return of the network gives another few
    await waitFor(() => expect(load).toHaveBeenCalledTimes(8));
  });

  it("stops listening to the network once no longer mounted", async () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { load, calls } = controlled();
    const { unmount } = renderHook(() => useLazyComponentWithRetry(load, true));
    unmount();
    expect(remove.mock.calls.some(([type]) => type === "online")).toBe(true);
    remove.mockRestore();
    await act(async () => calls[0].reject());
    online();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("error remains true after tries exhausted, retry clears it", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    // First attempt fails; since tries.current=0, error true.
    await act(async () => calls[0].reject());
    expect(result.current.error).toBe(true);
    // Second retry (our retry function) clears error without network event
    await act(async () => { result.current.retry(); });
    expect(result.current.error).toBe(false);
    // Now successful load
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });
});

describe("useIdleWarmUp", () => {
  it("asks for an idle moment at once, or only after the delay", () => {
    vi.useFakeTimers();
    const ric = vi.fn((cb: IdleRequestCallback) => { cb({ didTimeout: false, timeRemaining: () => 50 }); return 1; });
    vi.stubGlobal("requestIdleCallback", ric);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const now = vi.fn(), later = vi.fn();
    renderHook(() => useIdleWarmUp(now, 0));
    renderHook(() => useIdleWarmUp(later, 2000));
    expect(now).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("does nothing once unmounted before the delay", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", vi.fn(() => 1));
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const warm = vi.fn();
    const { unmount } = renderHook(() => useIdleWarmUp(warm, 2000));
    unmount();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(window.requestIdleCallback).not.toHaveBeenCalled();
    expect(warm).not.toHaveBeenCalled();
  });
});
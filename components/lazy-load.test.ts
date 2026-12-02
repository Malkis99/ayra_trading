import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useIdleWarmUp, useLazyComponent } from "./lazy-load";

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

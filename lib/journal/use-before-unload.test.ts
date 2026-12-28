"use client";

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { useBeforeUnloadWhenDirty } from "./use-before-unload";

/**
 * jsdom's Event.returnValue converts the assigned string to a boolean, so we
 * intercept the assignment to check that the handler sets returnValue = "".
 */
function dispatchBeforeUnload() {
  const ev = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
  let assigned: unknown;
  Object.defineProperty(ev, "returnValue", {
    configurable: true,
    get: () => assigned,
    set: (v) => {
      assigned = v;
    },
  });
  window.dispatchEvent(ev);
  return { ev, assigned: () => assigned };
}

describe("useBeforeUnloadWhenDirty", () => {
  afterEach(cleanup);

  it("adds beforeunload listener when active=true", () => {
    const { unmount } = renderHook(() => useBeforeUnloadWhenDirty(true));
    const { ev, assigned } = dispatchBeforeUnload();
    expect(ev.defaultPrevented).toBe(true);
    expect(assigned()).toBe("");
    unmount();
  });

  it("does not prevent default when active=false", () => {
    renderHook(() => useBeforeUnloadWhenDirty(false));
    const { ev } = dispatchBeforeUnload();
    expect(ev.defaultPrevented).toBe(false);
  });

  it("removes listener on unmount when was active", () => {
    const { unmount } = renderHook(() => useBeforeUnloadWhenDirty(true));
    unmount();
    const { ev } = dispatchBeforeUnload();
    expect(ev.defaultPrevented).toBe(false);
  });

  it("removes listener when active changes from true to false", () => {
    const { rerender } = renderHook(({ active }) => useBeforeUnloadWhenDirty(active), {
      initialProps: { active: true },
    });
    rerender({ active: false });
    const { ev } = dispatchBeforeUnload();
    expect(ev.defaultPrevented).toBe(false);
  });

  it("adds listener when active changes from false to true", () => {
    const { rerender } = renderHook(({ active }) => useBeforeUnloadWhenDirty(active), {
      initialProps: { active: false },
    });
    rerender({ active: true });
    const { ev, assigned } = dispatchBeforeUnload();
    expect(ev.defaultPrevented).toBe(true);
    expect(assigned()).toBe("");
  });
});

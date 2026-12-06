import { describe, it, expect, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { setLocalEraseRunning, useLocalEraseRunning } from "./local-erase";

describe("local erase state (Q4.7-Б1: no sign-in screen before the device's copy is gone)", () => {
  afterEach(() => act(() => setLocalEraseRunning(false)));

  it("is off by default and every reader sees it switch on and off", () => {
    const first = renderHook(() => useLocalEraseRunning());
    const second = renderHook(() => useLocalEraseRunning());
    expect(first.result.current).toBe(false);
    act(() => setLocalEraseRunning(true));
    expect(first.result.current).toBe(true);
    expect(second.result.current).toBe(true);
    act(() => setLocalEraseRunning(false));
    expect(first.result.current).toBe(false);
    expect(second.result.current).toBe(false);
  });

  it("a reader mounted while it runs sees it running", () => {
    act(() => setLocalEraseRunning(true));
    expect(renderHook(() => useLocalEraseRunning()).result.current).toBe(true);
  });
});

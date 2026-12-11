import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { usePlacement } from "./popover";

const viewport = { width: window.innerWidth, height: window.innerHeight };
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: viewport.width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: viewport.height });
});
function anchor(top: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
  const ref: React.RefObject<HTMLElement> = { current: document.createElement("button") };
  const bounds = (y: number) => ({ top: y, bottom: y + 44, left: 190, right: 320, width: 130, height: 44, x: 190, y, toJSON: () => ({}) });
  const rect = vi.spyOn(ref.current!, "getBoundingClientRect").mockReturnValue(bounds(top));
  return { ref, rect, bounds };
}
it("preserves automatic below placement for existing popovers", () => {
  const { ref } = anchor(246);
  const { result } = renderHook(() => usePlacement(ref, true, 220, 280));
  expect(result.current).toEqual({ top: 296, left: 162, width: 220, maxHeight: 280 });
});
it("opens a Reports account menu above without covering the header or lower section tabs", () => {
  const { ref, rect, bounds } = anchor(246);
  const { result } = renderHook(() => usePlacement(ref, true, 220, 280, "above"));
  expect(result.current).toEqual({ bottom: 604, left: 162, width: 220, maxHeight: 174 });
  rect.mockReturnValue(bounds(214));
  act(() => window.dispatchEvent(new Event("scroll")));
  expect(result.current).toEqual({ bottom: 636, left: 162, width: 220, maxHeight: 142 });
});
it("falls back below when an anchor near the top has insufficient room above", () => {
  const { ref } = anchor(80);
  const { result } = renderHook(() => usePlacement(ref, true, 220, 280, "above"));
  expect(result.current).toEqual({ top: 130, left: 162, width: 220, maxHeight: 280 });
});

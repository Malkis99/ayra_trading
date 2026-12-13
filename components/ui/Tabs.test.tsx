import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tabs } from "./Tabs";

const items = [{ id: "a", label: "Overview" }, { id: "b", label: "Statistics" }, { id: "c", label: "Accounts" }];
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(snap = false) {
  let notify = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { notify = callback; }
    observe() {}
    disconnect = disconnect;
  });
  const onChange = vi.fn();
  const view = render(<Tabs items={items} value="c" label="Sections" onChange={onChange} snap={snap} />);
  const row = screen.getByRole("tablist");
  let width = 900;
  Object.defineProperties(row, { clientWidth: { get: () => width }, scrollWidth: { get: () => 700 } });
  screen.getAllByRole("tab").forEach((tab, index) => Object.defineProperties(tab, {
    offsetLeft: { get: () => index * 240 }, offsetWidth: { get: () => 180 },
  }));
  return { ...view, row, onChange, disconnect, resize: (next: number) => { width = next; act(() => notify()); } };
}

describe("Tabs container resizing", () => {
  for (const snap of [false, true]) it(`keeps the same selection visible after container shrink (snap=${snap}) without moving focus`, () => {
    const { row, resize, onChange } = setup(snap);
    const selected = screen.getByRole("tab", { selected: true });
    selected.focus();
    resize(320);
    expect(row.scrollLeft).toBeGreaterThanOrEqual(340);
    expect(row.scrollLeft).toBeLessThanOrEqual(480);
    expect(document.activeElement).toBe(selected);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getAllByRole("tab", { selected: true })).toHaveLength(1);
  });

  it("does not recenter ordinary manual scrolling or an already visible selection", () => {
    const { row, resize, onChange } = setup();
    resize(700);
    expect(row.scrollLeft).toBe(0);
    resize(320);
    row.scrollLeft = 0;
    fireEvent.scroll(row);
    expect(row.scrollLeft).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps a nearly full-width tab visible and stabilizes oversized labels", () => {
    const { row, resize } = setup();
    resize(200);
    expect(row.scrollLeft).toBe(470);
    expect(row.scrollLeft + 200).toBeGreaterThanOrEqual(660);
    resize(150);
    expect(row.scrollLeft).toBe(480);
    resize(150);
    expect(row.scrollLeft).toBe(480);
  });

  it("disconnects its observer on unmount", () => {
    const { unmount, disconnect } = setup();
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("renders and supports keyboard selection without ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const onChange = vi.fn();
    render(<Tabs items={items} value="a" label="Sections" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("tab", { selected: true }), { key: "End" });
    expect(onChange).toHaveBeenCalledWith("c");
  });
});

import React, { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DateTimePicker } from "./DateTimePicker";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function Controlled({ valid = () => {} }: { valid?: (valid: boolean) => void }) {
  const [value, setValue] = useState("2026-11-20T09:05");
  return <DateTimePicker label="Opened" value={value} onChange={setValue} onValidityChange={valid} />;
}
it("keeps raw digits while editing and pads only on blur or Enter", () => {
  render(<Controlled />); fireEvent.click(screen.getByRole("button", { name: "Opened" }));
  const hours = screen.getByRole("textbox", { name: "Часы" }) as HTMLInputElement;
  fireEvent.focus(hours); fireEvent.change(hours, { target: { value: "" } }); expect(hours.value).toBe("");
  fireEvent.change(hours, { target: { value: "1" } }); expect(hours.value).toBe("1");
  fireEvent.change(hours, { target: { value: "14" } }); expect(hours.value).toBe("14");
  expect(screen.getByRole("button", { name: "Opened" }).getAttribute("data-value")).toBe("2026-11-20T14:05");
  fireEvent.change(hours, { target: { value: "9" } }); fireEvent.blur(hours); expect(hours.value).toBe("09");
});
it("does not clamp invalid time or replace a missing date with Now", () => {
  const valid = vi.fn(); render(<Controlled valid={valid} />);
  fireEvent.click(screen.getByRole("button", { name: "Opened" }));
  const minutes = screen.getByRole("textbox", { name: "Минуты" }) as HTMLInputElement;
  fireEvent.focus(minutes); fireEvent.change(minutes, { target: { value: "99" } });
  expect(minutes.value).toBe("99"); expect(valid).toHaveBeenLastCalledWith(false);
  expect(screen.getByRole("button", { name: "Opened" }).getAttribute("data-value")).toBe("2026-11-20T09:05");
  expect(screen.getByRole("button", { name: "Готово" }).hasAttribute("disabled")).toBe(true);
});
it("does not steal focus from a time field when the opening animation frame runs late", () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  render(<Controlled />); fireEvent.click(screen.getByRole("button", { name: "Opened" }));
  const minutes = screen.getByRole("textbox", { name: "Минуты" }) as HTMLInputElement;
  minutes.focus(); fireEvent.change(minutes, { target: { value: "9" } });
  for (const frame of frames) frame(0);
  expect(document.activeElement).toBe(minutes); expect(minutes.value).toBe("9");
});

it("ignores a date-only reference in datetime mode and preserves the actual Now instant", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-03-08T07:30:15Z"));
    const onChange = vi.fn(), onNow = vi.fn();
    render(<DateTimePicker label="Opened" value="2026-11-20T09:05" todayDate="2026-03-07" onChange={onChange} onNow={onNow} />);
    fireEvent.click(screen.getByRole("button", { name: "Сейчас" }));
    expect(onNow).toHaveBeenCalledWith(new Date("2026-03-08T07:30:15Z"));
    const instant = new Date();
    const key = `${instant.getFullYear()}-${String(instant.getMonth()+1).padStart(2,"0")}-${String(instant.getDate()).padStart(2,"0")}T${String(instant.getHours()).padStart(2,"0")}:${String(instant.getMinutes()).padStart(2,"0")}`;
    expect(onChange).toHaveBeenCalledWith(key);
  } finally { vi.useRealTimers(); }
});

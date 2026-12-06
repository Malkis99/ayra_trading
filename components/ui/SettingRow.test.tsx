import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { SettingRow } from "./SettingRow";
import { Modal } from "./Modal";

const renderRow = () =>
  render(
    <SettingRow title="Главный счёт по умолчанию" hint="Этот счёт выбирается сам." hintLabel="Подсказка" data-testid="row">
      <input aria-label="value" />
    </SettingRow>
  );

const hint = () => screen.getByText("Этот счёт выбирается сам.");
const button = () => screen.getByRole("button", { name: "Подсказка: Главный счёт по умолчанию" });

describe("«?» hint of a setting (setup plan section 2)", () => {
  it("is the description of the question for screen readers, hidden until asked", () => {
    renderRow();
    const group = screen.getByRole("group", { name: "Главный счёт по умолчанию" });
    expect(group.getAttribute("aria-describedby")).toBe(hint().id);
    expect(hint().hidden).toBe(true);
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens on hover and closes when the pointer leaves", () => {
    renderRow();
    fireEvent.mouseEnter(button());
    expect(hint().hidden).toBe(false);
    fireEvent.mouseLeave(button());
    expect(hint().hidden).toBe(true);
  });

  it("stays open while the pointer moves from the button onto the hint, closes when it leaves the hint", () => {
    renderRow();
    fireEvent.mouseEnter(button());
    // a taller dialog re-centres and the button slides from under a still pointer onto the hint: one move, both events
    act(() => {
      fireEvent.mouseLeave(button(), { relatedTarget: hint() });
      fireEvent.mouseEnter(hint(), { relatedTarget: button() });
    });
    expect(hint().hidden).toBe(false);
    expect(button().getAttribute("aria-expanded")).toBe("true");
    fireEvent.mouseLeave(hint());
    expect(hint().hidden).toBe(true);
  });

  it("Esc with the pointer on the hint keeps it closed when the button slides back under the pointer", () => {
    renderRow();
    fireEvent.mouseEnter(button());
    act(() => {
      fireEvent.mouseLeave(button(), { relatedTarget: hint() });
      fireEvent.mouseEnter(hint(), { relatedTarget: button() });
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(hint().hidden).toBe(true);
    // the closed hint shrinks the dialog: the pointer «leaves» the hint and is over the button again
    act(() => {
      fireEvent.mouseLeave(hint(), { relatedTarget: button() });
      fireEvent.mouseEnter(button(), { relatedTarget: hint() });
    });
    expect(hint().hidden).toBe(true);
    // only leaving the button ends the Esc; the next hover opens it again
    fireEvent.mouseLeave(button());
    fireEvent.mouseEnter(button());
    expect(hint().hidden).toBe(false);
  });

  it("Esc with the pointer on the hint, then the pointer goes away without touching the button: the next hover opens it", () => {
    renderRow();
    const row = screen.getByRole("group", { name: "Главный счёт по умолчанию" });
    fireEvent.mouseEnter(button());
    act(() => {
      fireEvent.mouseLeave(button(), { relatedTarget: hint() });
      fireEvent.mouseEnter(hint(), { relatedTarget: button() });
    });
    fireEvent.keyDown(window, { key: "Escape" });
    act(() => {
      fireEvent.mouseLeave(hint());
      fireEvent.mouseLeave(row);
    });
    fireEvent.mouseEnter(button());
    expect(hint().hidden).toBe(false);
  });

  it("opens on keyboard focus; Esc closes it", () => {
    renderRow();
    fireEvent.focus(button());
    expect(hint().hidden).toBe(false);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(hint().hidden).toBe(true);
  });

  it("a tap opens it, a second tap closes it", () => {
    renderRow();
    fireEvent.focus(button()); // a tap focuses the button first
    fireEvent.click(button());
    expect(hint().hidden).toBe(false);
    fireEvent.click(button());
    expect(hint().hidden).toBe(true);
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });
});

// Order of Esc between an open hint and the dialog around it (journal-setup-window.spec.ts:51): the hint takes it first and
// only the hint closes. The timing half of that failure (the listener attached too late on a slow CPU) cannot be reproduced in
// jsdom, where React runs the effect before any observer; it is covered by the CPU-throttled test in that e2e file.
describe("Esc with an open hint inside a dialog", () => {
  it("closes the hint, not the dialog; a second Esc closes the dialog", () => {
    const closeDialog = vi.fn();
    render(
      <Modal isOpen onClose={closeDialog} title="Настроим Журнал" closeLabel="Закрыть">
        <SettingRow title="Показатель результата по умолчанию" hint="R — результат в рисках сделки" hintLabel="Подсказка">
          <input aria-label="unit" />
        </SettingRow>
      </Modal>
    );
    const btn = screen.getByRole("button", { name: "Подсказка: Показатель результата по умолчанию" });
    fireEvent.mouseEnter(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    // like a real key press: from the focused element up through document (the dialog) to window (the hint, capture)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(closeDialog).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(closeDialog).toHaveBeenCalledTimes(1);
  });
});

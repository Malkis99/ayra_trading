import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReportDisclosure, ReportExportAction, ReportEmpty } from "./ReportsUI";
afterEach(cleanup);
it("keeps export choices distinct, refuses disabled actions and restores focus on Escape", () => {
  const raw = vi.fn(),
    summary = vi.fn();
  render(
    <ReportExportAction
      label="Export"
      choices={[
        { label: "Trades CSV", disabled: false, onClick: raw },
        { label: "Summary CSV", disabled: true, onClick: summary },
      ]}
    />
  );
  const trigger = screen.getByRole("button", { name: "Export" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "Summary CSV" }));
  expect(summary).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("button", { name: "Trades CSV" }), { key: "Escape" });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "Trades CSV" }));
  expect(raw).toHaveBeenCalledTimes(1);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});
it("disables the single export trigger when every dataset is empty", () => {
  const action = vi.fn();
  render(
    <ReportExportAction
      label="Export"
      choices={[{ label: "Trades CSV", disabled: true, onClick: action }]}
    />
  );
  const trigger = screen.getByRole("button", { name: "Export" });
  expect((trigger as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(trigger);
  expect(screen.queryByRole("button", { name: "Trades CSV" })).toBeNull();
  expect(action).not.toHaveBeenCalled();
});
it("closes an account disclosure with Escape without changing its selected values", () => {
  render(
    <ReportDisclosure label="Account">
      <input type="checkbox" aria-label="USD" defaultChecked />
    </ReportDisclosure>
  );
  const trigger = screen.getByRole("button", { name: "Account" });
  fireEvent.click(trigger);
  const checkbox = screen.getByRole("checkbox");
  fireEvent.keyDown(checkbox, { key: "Escape" });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect((checkbox as HTMLInputElement).checked).toBe(true);
  expect(document.activeElement).toBe(trigger);
});
it("only resets an empty selection after the explicit action", () => {
  const reset = vi.fn();
  render(
    <ReportEmpty
      title="No trades"
      description="Filters exclude the available records"
      resetLabel="Reset"
      onReset={reset}
    />
  );
  expect(reset).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(reset).toHaveBeenCalledTimes(1);
});

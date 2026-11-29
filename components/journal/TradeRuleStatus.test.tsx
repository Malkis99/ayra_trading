import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TradeRuleStatus } from "./TradeRuleStatus";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
afterEach(cleanup);
it.each([ru, en])("retains full radio names and keyboard semantics behind compact labels", dict => {
  const onChange = vi.fn();
  render(<TradeRuleStatus name="Rule" value="passed" onChange={onChange} dict={dict} />);
  const passed = screen.getByRole("radio", { name: dict.journal.addTradeModal.rulePassed });
  expect(passed.textContent).toBe(dict.journal.polish.ruleStates.yes);
  fireEvent.keyDown(passed, { key: "ArrowRight" });
  expect(onChange).toHaveBeenCalledWith("failed");
  expect(document.activeElement).toBe(screen.getByRole("radio", { name: dict.journal.addTradeModal.ruleFailed }));
});

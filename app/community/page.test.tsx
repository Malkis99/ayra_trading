import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import CommunityPage from "./page";
const state = vi.hoisted(() => ({ lang: "ru" }));
vi.mock("@/lib/context", () => ({ useApp: () => ({ dict: state.lang === "ru" ? ru : en }) }));
afterEach(cleanup);
for (const lang of ["ru", "en"]) it(`Community exposes one selected tab and matching panel (${lang})`, () => {
  state.lang = lang;
  render(<CommunityPage />);
  const tabs = screen.getAllByRole("tab");
  for (const tab of tabs) {
    fireEvent.click(tab);
    expect(screen.getAllByRole("tab", { selected: true })).toEqual([tab]);
    const panel = screen.getByRole("tabpanel");
    expect(panel.id).toBe(tab.getAttribute("aria-controls"));
    expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
  }
  fireEvent.keyDown(tabs[3], { key: "Home" });
  expect(document.activeElement).toBe(tabs[0]);
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
});

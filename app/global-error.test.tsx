import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import GlobalErrorPage from "./global-error";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/" }));

const renderPage = (reset: () => void, lang: "ru" | "en" = "ru") => {
  document.documentElement.lang = lang;
  return render(<GlobalErrorPage error={new Error("layout failed")} reset={reset} />);
};

beforeEach(() => {
  nav.refresh.mockReset();
});
afterEach(() => {
  cleanup();
  document.documentElement.lang = "ru";
});

describe("global-error boundary (top-level error)", () => {
  it("ru: shows title, body, retry button that resets and refreshes, and home link", () => {
    const reset = vi.fn();
    renderPage(reset, "ru");
    expect(screen.getByText(/Страница временно недоступна/)).toBeTruthy();
    expect(screen.getByText("Произошла ошибка. Попробуйте ещё раз или вернитесь на главную.")).toBeTruthy();
    act(() => screen.getByRole("button", { name: /Повторить/ }).click());
    expect(reset).toHaveBeenCalledTimes(1);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /На главную/ }).getAttribute("href")).toBe("/");
  });

  it("en: shows translated texts", () => {
    const reset = vi.fn();
    renderPage(reset, "en");
    expect(screen.getByText(/Page temporarily unavailable/)).toBeTruthy();
    expect(screen.getByText("An error occurred. Try again or return home.")).toBeTruthy();
    act(() => screen.getByRole("button", { name: /Try again/ }).click());
    expect(reset).toHaveBeenCalledTimes(1);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /Go home/ }).getAttribute("href")).toBe("/");
  });
});

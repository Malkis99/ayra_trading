import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import ErrorPage from "./error";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/journal" }));

const renderPage = (reset: () => void, lang: "ru" | "en" = "ru") => {
  document.documentElement.lang = lang;
  return render(<ErrorPage error={new Error("boom")} reset={reset} />);
};

beforeEach(() => {
  nav.refresh.mockReset();
});
afterEach(() => {
  cleanup();
  document.documentElement.lang = "ru";
});

describe("error boundary (route error)", () => {
  it("ru: shows title, body, retry button that resets and refreshes, and home link", () => {
    const reset = vi.fn();
    renderPage(reset, "ru");
    expect(screen.getByText(/Что-то пошло не так/)).toBeTruthy();
    expect(screen.getByText("Попробуйте обновить страницу или вернитесь на главную.")).toBeTruthy();
    act(() => screen.getByRole("button", { name: /Повторить/ }).click());
    expect(reset).toHaveBeenCalledTimes(1);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /На главную/ }).getAttribute("href")).toBe("/");
  });

  it("en: shows translated texts", () => {
    const reset = vi.fn();
    renderPage(reset, "en");
    expect(screen.getByText(/Something went wrong/)).toBeTruthy();
    expect(screen.getByText("Try refreshing the page or return home.")).toBeTruthy();
    act(() => screen.getByRole("button", { name: /Try again/ }).click());
    expect(reset).toHaveBeenCalledTimes(1);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /Go home/ }).getAttribute("href")).toBe("/");
  });

  it("treats a regional English locale as en", () => {
    document.documentElement.lang = "en-US";
    render(<ErrorPage error={new Error("x")} reset={vi.fn()} />);
    expect(screen.getByText(/Something went wrong/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
  });

  it("treats an upper-case English locale as en", () => {
    document.documentElement.lang = "EN-US";
    render(<ErrorPage error={new Error("x")} reset={vi.fn()} />);
    expect(screen.getByText(/Something went wrong/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
  });

  it("falls back to ru for an unknown lang", () => {
    document.documentElement.lang = "de";
    render(<ErrorPage error={new Error("x")} reset={vi.fn()} />);
    expect(screen.getByText(/Что-то пошло не так/)).toBeTruthy();
  });
});

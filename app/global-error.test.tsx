import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import GlobalErrorPage from "./global-error";

// No next/navigation mock on purpose: the top-level boundary must work without the client router.
const renderPage = (reset: () => void, lang?: string) => {
  if (lang === undefined) {
    document.documentElement.lang = "";
  } else {
    document.documentElement.lang = lang;
  }
  return render(<GlobalErrorPage error={new Error("layout failed")} reset={reset} />);
};

afterEach(() => {
  cleanup();
  document.documentElement.lang = "ru";
});

describe("global-error boundary (top-level error)", () => {
  it("ru: shows title, body, retry button that resets, and a plain home link", () => {
    const reset = vi.fn();
    renderPage(reset, "ru");
    expect(screen.getByText(/Страница временно недоступна/)).toBeTruthy();
    expect(screen.getByText("Произошла ошибка. Попробуйте ещё раз или вернитесь на главную.")).toBeTruthy();
    act(() => screen.getByRole("button", { name: /Повторить/ }).click());
    expect(reset).toHaveBeenCalledTimes(1);
    const home = screen.getByRole("link", { name: /На главную/ });
    expect(home.getAttribute("href")).toBe("/");
    // Plain <a href="/">: rendering here runs without any next/navigation mock (no client router).
    expect(home.tagName).toBe("A");
  });

  it("en: shows translated texts and switches the document language", () => {
    const reset = vi.fn();
    renderPage(reset, "en");
    expect(document.body.querySelector("html")?.getAttribute("lang")).toBe("en");
    expect(screen.getByText(/Page temporarily unavailable/)).toBeTruthy();
    expect(screen.getByText("An error occurred. Try again or return home.")).toBeTruthy();
    act(() => screen.getByRole("button", { name: /Try again/ }).click());
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /Go home/ }).getAttribute("href")).toBe("/");
  });

  it("renders its own <html> and <body> with the AYRA dark background", () => {
    renderPage(vi.fn(), "ru");
    const html = document.body.querySelector("html");
    const body = html?.querySelector("body");
    expect(html?.getAttribute("lang")).toBe("ru");
    expect(body).toBeTruthy();
    expect(body?.style.backgroundColor).toBe("rgb(18, 17, 23)");
    expect(body?.style.color).toBe("rgb(235, 233, 243)");
  });

  it("treats a regional English locale as en", () => {
    renderPage(vi.fn(), "en-US");
    expect(screen.getByText(/Page temporarily unavailable/)).toBeTruthy();
    expect(document.body.querySelector("html")?.getAttribute("lang")).toBe("en");
  });

  it("treats an upper-case English locale as en", () => {
    renderPage(vi.fn(), "EN-US");
    expect(screen.getByText(/Page temporarily unavailable/)).toBeTruthy();
    expect(document.body.querySelector("html")?.getAttribute("lang")).toBe("en");
  });

  it("falls back to ru for an unknown or empty lang", () => {
    renderPage(vi.fn(), "");
    expect(screen.getByText(/Страница временно недоступна/)).toBeTruthy();
  });
});

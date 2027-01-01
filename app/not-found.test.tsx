import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AppProvider } from "@/lib/context";
import NotFoundPage from "./not-found";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/does-not-exist",
  useSearchParams: () => new URLSearchParams(),
}));

const cookies = vi.hoisted(() => ({ get: vi.fn(() => ({ value: undefined as string | undefined })) }));
vi.mock("next/headers", () => ({ cookies: () => cookies }));

const renderPage = (lang: "ru" | "en" = "ru") => {
  cookies.get.mockReturnValue({ value: lang === "en" ? "en" : undefined });
  return render(
    <AppProvider initialLang={lang}>
      <NotFoundPage />
    </AppProvider>
  );
};

beforeEach(() => {
  cookies.get.mockReset();
});
afterEach(() => {
  cleanup();
});

describe("not-found (404)", () => {
  it("ru: shows the 404 title, body and home button", () => {
    renderPage("ru");
    expect(screen.getByText(/404 · Страница не найдена/)).toBeTruthy();
    expect(screen.getByText("Проверьте адрес или вернитесь на главную.")).toBeTruthy();
    const home = screen.getByRole("link", { name: /На главную/ });
    expect(home.getAttribute("href")).toBe("/");
  });

  it("en: shows the translated 404 title, body and home button", () => {
    renderPage("en");
    expect(screen.getByText(/404 · Page not found/)).toBeTruthy();
    expect(screen.getByText("Check the address or return home.")).toBeTruthy();
    const home = screen.getByRole("link", { name: /Go home/ });
    expect(home.getAttribute("href")).toBe("/");
  });

  it("defaults to ru when the locale cookie is missing", () => {
    cookies.get.mockReturnValue({ value: undefined });
    renderPage();
    expect(screen.getByText(/404 · Страница не найдена/)).toBeTruthy();
  });
});

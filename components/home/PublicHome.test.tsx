import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDictionary } from "@/lib/i18n";
import { PublicHome } from "./PublicHome";

const ru = getDictionary("ru");

const app = vi.hoisted(() => ({ lang: "ru" as "ru" | "en" }));
vi.mock("@/lib/context", async () => {
  const { getDictionary: dictOf } = await import("@/lib/i18n");
  const use = () => ({ dict: dictOf(app.lang), lang: app.lang });
  return { useApp: use, useOptionalApp: use };
});

const auth = vi.hoisted(() => ({
  setGuestDismissed: vi.fn(),
  isPublicVisitor: true,
  isGuest: true,
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));

vi.mock("@/components/market/TodayImportant", () => ({
  TodayImportant: () => <section data-testid="today-important">Today important (stub)</section>,
}));

beforeEach(() => {
  auth.setGuestDismissed.mockReset();
  app.lang = "ru";
});
afterEach(cleanup);

describe("PublicHome (guest)", () => {
  it("shows the shared blocks and the real market block, without demo data or an example quest", () => {
    render(<PublicHome />);

    const root = screen.getByTestId("public-home");
    expect(document.body.contains(root)).toBe(true);

    // getBy* throws when the element is absent or hidden from the accessibility tree
    const signInLinks = screen.getAllByRole("link", { name: "Войти" });
    expect(signInLinks).toHaveLength(1);
    expect(signInLinks[0].getAttribute("href")).toBe("/login");

    const continueButtons = screen.getAllByRole("button", { name: "Продолжить без входа" });
    expect(continueButtons).toHaveLength(1);

    // the real market block keeps its heading, its link and the TodayImportant widget
    const marketHeadings = screen.getAllByRole("heading", { name: "Рынок сегодня" });
    expect(marketHeadings).toHaveLength(1);
    const marketLinks = screen.getAllByRole("link", { name: "Открыть рынок" });
    expect(marketLinks).toHaveLength(1);
    expect(marketLinks[0].getAttribute("href")).toBe("/market");
    expect(screen.getAllByTestId("today-important")).toHaveLength(1);

    // the topic of the day is rendered exactly once, as one h4 with its link and summary
    const topicHeadings = Array.from(root.querySelectorAll("h4")).filter((h) =>
      (h.textContent ?? "").trim() === "Тема дня"
    );
    expect(topicHeadings).toHaveLength(1);
    expect(topicHeadings[0]?.className).toContain("h4");
    const topicLink = screen.getByRole("link", { name: "Открыть тему" });
    expect(topicLink.getAttribute("href")).toMatch(/^\/academy\//);

    expect(screen.getByText("Не является финансовой рекомендацией.")).toBeTruthy();

    // the dictionary itself carries the same literals (RU)
    expect(ru.publicHome.marketTodayTitle).toBe("Рынок сегодня");
    expect(ru.publicHome.marketOpenLink).toBe("Открыть рынок");

    const text = root.textContent ?? "";
    expect(text).toContain("Рынок сегодня");
    expect(text).toContain(ru.publicHome.signInTitle);
    expect(text).toContain("Тема дня");
    expect(text).toContain("Не является финансовой рекомендацией.");

    // no demo data anywhere on the page
    const page = document.body.textContent ?? "";
    expect(page).not.toContain("ДЕМО-ДАННЫЕ");
    expect(page).not.toContain("ДЕМО");
    expect(page).not.toContain("Демо-данные для примера");
    expect(page).not.toContain("Пример задания");
    // the demo market and calendar cards stay out of the guest home
    expect(text).not.toContain(ru.home.marketBlock.title);
    expect(text).not.toContain(ru.home.calendarBlock.title);
  });

  it("takes the market strings from the active dictionary (en)", () => {
    app.lang = "en";
    render(<PublicHome />);
    expect(screen.queryAllByRole("heading", { name: "Рынок сегодня" })).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Market today" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "Open Market" });
    expect(link.getAttribute("href")).toBe("/market");
    expect(screen.getByRole("heading", { name: "Topic of the day" })).toBeTruthy();
  });

  it("'Продолжить без входа' calls setGuestDismissed", () => {
    render(<PublicHome />);
    const button = screen.getByRole("button", { name: ru.publicHome.continueGuestLink });
    act(() => fireEvent.click(button));
    expect(auth.setGuestDismissed).toHaveBeenCalledWith(true);
  });
});

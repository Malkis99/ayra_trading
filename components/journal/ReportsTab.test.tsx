import React from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import { timeZoneLabel } from "@/lib/timezones";
const profile = vi.hoisted(() => ({ zone: "UTC" }));
import type { Account, Trade } from "@/lib/journal/types";
const space = vi.hoisted(() => ({ id: "account:A", listeners: new Set<() => void>() }));
vi.mock("@/lib/storage", () => ({ AppStorage: { getActiveSpaceId: () => space.id } }));
vi.mock("@/lib/auth/space-channel", () => ({
  spaceTabChannel: {
    subscribe: (fn: () => void) => {
      space.listeners.add(fn);
      return () => space.listeners.delete(fn);
    },
  },
}));
vi.mock("@/lib/game-context", () => ({
  useGame: () => ({ gameState: { profile: { timezone: profile.zone } } }),
}));
vi.mock("@/lib/journal/context", () => ({
  useJournal: () => ({
    strategies: [],
    notes: [],
    ready: true,
    cloudSettled: true,
    cloudActive: false,
    online: true,
    cloudStatus: { state: "local", pending: 0, blocked: 0, conflicts: 0 },
  }),
}));
import { ReportsTab } from "./ReportsTab";
const account: Account = {
  id: "a",
  name: "Synthetic",
  type: "personal",
  currency: "USD",
  platform: "manual",
  createdAt: "2026-01-01Z",
  startBalance: 10000,
};
const trade = (instrument: string, pnlMoney: number): Trade => ({
  id: instrument,
  instrument,
  accountId: "a",
  direction: "long",
  status: "closed",
  result: "win",
  pnlMoney,
  rMultiple: pnlMoney / 100,
  openedAt: new Date().toISOString(),
  closedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  schemaVersion: 6,
  emotions: [],
  mistakes: [],
  source: "manual",
  verification: "unverified",
});
afterEach(() => {
  cleanup();
  space.id = "account:A";
  profile.zone = "UTC";
});
describe("Reports read-only account workspace", () => {
  it.each([[ru, "ru"], [en, "en"]] as const)("defaults and resets to all history, retaining a manual period between sections (%s)", (dict, lang) => {
    const t = dict.journal.reports2;
    render(<ReportsTab trades={[{ ...trade("OLD", 100), openedAt: "2020-01-01T10:00:00Z", closedAt: "2020-01-01T12:00:00Z" }, trade("NEW", 200)]} accounts={[account]} unit="R" dict={dict} lang={lang} onOpenTrade={vi.fn()} />);
    const period = screen.getByLabelText(t.period) as HTMLSelectElement;
    expect(period.value).toBe("all");
    expect(period.selectedOptions[0].textContent).toBe(t.allTime);
    expect(screen.getByTestId("reports-metric-trades").textContent).toContain("2");
    expect(screen.getByTestId("reports-metric-net").textContent).toContain("+3.00 R");
    fireEvent.change(period, { target: { value: "7d" } });
    expect(screen.getByTestId("reports-metric-trades").textContent).toContain("1");
    for (const id of ["time", "symbols", "risk", "strategies", "comparison", "backtests", "process", "overview"]) {
      fireEvent.click(screen.getByTestId(`reports-section-${id}`));
      expect(period.value).toBe("7d");
      expect(screen.getByRole("tabpanel").getAttribute("data-section")).toBe(id);
    }
    fireEvent.click(screen.getByRole("button", { name: t.reset }));
    expect(period.value).toBe("all");
    expect(screen.getByTestId("reports-metric-trades").textContent).toContain("2");
    expect(screen.getByTestId("reports-metric-net").textContent).toContain("+3.00 R");
  });
  it.each([[ru, "ru"], [en, "en"]] as const)("keeps primary controls available and secondary filters read-only (%s)", (dict, lang) => {
    const t = dict.journal.reports2;
    render(<ReportsTab trades={[trade("AAA", 100), trade("BBB", 200)]} accounts={[account]} unit="R" dict={dict} lang={lang} onOpenTrade={vi.fn()} />);
    const more = screen.getByRole("button", { name: t.moreFilters });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByLabelText(t.instrument).closest("[hidden]")).not.toBeNull();
    expect(screen.getByLabelText(t.period).closest("[hidden]")).toBeNull();
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByLabelText(t.instrument).closest("[hidden]")).toBeNull();
    fireEvent.change(screen.getByLabelText(t.instrument), { target: { value: "AAA" } });
    fireEvent.keyDown(screen.getByLabelText(t.instrument), { key: "Escape" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("reports-active-filters").textContent).toContain("AAA");
    expect(screen.getByTestId("reports-metric-net").textContent).toContain("+1.00 R");
    fireEvent.click(screen.getByRole("button", { name: t.reset }));
    expect(screen.getByTestId("reports-metric-net").textContent).toContain("+3.00 R");
  });
  it("retains intersected filters between sections and clears them on A → B → Guest → A", () => {
    const open = vi.fn(),
      props = {
        accounts: [account],
        unit: "money" as const,
        dict: ru,
        lang: "ru",
        onOpenTrade: open,
      };
    const a = [trade("AAA", 100)],
      b = [trade("BBB", 200)],
      guest = [trade("CCC", 300)];
    const view = render(<ReportsTab {...props} trades={a} />);
    fireEvent.change(screen.getByLabelText(ru.journal.reports2.search), {
      target: { value: "AAA" },
    });
    fireEvent.click(screen.getByTestId("reports-section-symbols"));
    expect((screen.getByLabelText(ru.journal.reports2.search) as HTMLInputElement).value).toBe(
      "AAA"
    );
    for (const [id, rows, value] of [
      ["account:B", b, "200"],
      ["guest", guest, "300"],
      ["account:A", a, "100"],
    ] as const) {
      act(() => {
        space.id = id;
        space.listeners.forEach((fn) => fn());
      });
      view.rerender(
        <ReportsTab {...props} accounts={[{ ...account, name: id }]} trades={[...rows]} />
      );
      expect(screen.getByLabelText(`${id} · USD`)).toBeTruthy();
      for (const foreign of ["account:A", "account:B", "guest"].filter((other) => other !== id))
        expect(screen.queryByLabelText(`${foreign} · USD`)).toBeNull();
      expect((screen.getByLabelText(ru.journal.reports2.search) as HTMLInputElement).value).toBe(
        ""
      );
      expect(screen.getByTestId("reports-metric-net").textContent).toContain(value);
    }
    expect(open).not.toHaveBeenCalled();
  });
  it("does not mutate source records when filtering, sorting and switching units", () => {
    const rows = [trade("AAA", 0), trade("BBB", 200)],
      snapshot = JSON.stringify(rows);
    render(
      <ReportsTab
        trades={rows}
        accounts={[account]}
        unit="R"
        dict={ru}
        lang="ru"
        onOpenTrade={vi.fn()}
      />
    );
    fireEvent.change(screen.getByLabelText(ru.journal.reports2.unit), {
      target: { value: "percent" },
    });
    fireEvent.click(screen.getByTestId("reports-section-symbols"));
    fireEvent.click(screen.getByRole("button", { name: ru.journal.reports2.trades }));
    expect(JSON.stringify(rows)).toBe(snapshot);
  });
});

describe("Reports profile time zone presentation", () => {
  for (const lang of ["ru", "en"] as const)
    it.each(["Asia/Tbilisi", "America/New_York", "Europe/London", "UTC"])(
      `${lang}: localises %s without exposing a raw id`,
      (zone) => {
        profile.zone = zone;
        render(
          <ReportsTab
            trades={[trade("AAA", 100)]}
            accounts={[account]}
            unit="R"
            dict={lang === "ru" ? ru : en}
            lang={lang}
            onOpenTrade={vi.fn()}
          />
        );
        const metadata = screen.getByTestId("reports-freshness").textContent!;
        expect(metadata).toContain(timeZoneLabel(zone, lang));
        for (const id of ["Asia/Tbilisi", "America/New_York", "Europe/London"])
          expect(metadata).not.toContain(id);
        expect(metadata).toContain((lang === "ru" ? ru : en).journal.reports2.profileTimezone);
      }
    );
});

describe("Reports tab contract", () => {
  for (const lang of ["ru", "en"] as const)
    it(`${lang}: one selected tab, linked panel, keyboard and distinct empty states`, () => {
      const dict = lang === "ru" ? ru : en,
        t = dict.journal.reports2;
      render(
        <ReportsTab
          trades={[]}
          accounts={[account]}
          unit="R"
          dict={dict}
          lang={lang}
          onOpenTrade={vi.fn()}
        />
      );
      const sections = [
        "overview",
        "time",
        "symbols",
        "risk",
        "strategies",
        "comparison",
        "backtests",
        "process",
      ] as const;
      const messages = new Set<string>();
      for (const id of sections) {
        fireEvent.click(screen.getByTestId("reports-section-" + id));
        const active = screen.getByRole("tab", { name: t[id], selected: true });
        expect(screen.getAllByRole("tab", { selected: true })).toHaveLength(1);
        expect(active.hasAttribute("aria-pressed")).toBe(false);
        expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(active.id);
        expect(screen.getByRole("tabpanel").getAttribute("data-section")).toBe(id);
        if (id === "process") {
          // This mock has no owner-tagged repository snapshot: loading must not masquerade as zero data.
          expect(screen.getByTestId("reports-plan-actual").getAttribute("data-state")).toBe("loading");
          messages.add(screen.getByTestId("reports-plan-actual").textContent!);
        } else messages.add(screen.getByTestId("reports-empty").textContent!);
      }
      expect(messages.size).toBe(8);
      fireEvent.keyDown(screen.getByTestId("reports-section-process"), { key: "ArrowRight" });
      expect(screen.getByTestId("reports-section-overview").getAttribute("aria-selected")).toBe(
        "true"
      );
      expect(document.activeElement).toBe(screen.getByTestId("reports-section-overview"));
    });
});

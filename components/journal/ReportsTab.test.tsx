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
      view.rerender(<ReportsTab {...props} trades={[...rows]} />);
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

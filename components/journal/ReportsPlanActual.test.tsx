import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ReportsPlanActual } from "./ReportsPlanActual";
import { defaultReportFilters } from "@/lib/journal/reports";
import type { JournalEvidenceSnapshot } from "@/lib/journal/evidence-context";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
const fake = vi.hoisted(() => ({ owner: "guest", generation: 0, snapshot: null as JournalEvidenceSnapshot | null,
  source: { owner: "guest", generation: 0 }, ready: true, settled: true, active: false, online: true,
  status: { state: "local", pending: 0, blocked: 0, conflicts: 0 } }));
vi.mock("@/lib/storage", () => ({ AppStorage: { getActiveSpaceId: () => fake.owner } }));
vi.mock("@/lib/auth/auth-context", () => ({ useOptionalAuth: () => ({ authGeneration: fake.generation, activeSpaceId: fake.owner, isSpaceReady: true, isLoading: false, profileStatus: "loaded", profile: { id: fake.owner.slice(8), timezone: "America/New_York" } }) }));
vi.mock("@/lib/game-context", () => ({ useGame: () => ({ isLoaded: true, gameState: { profile: { timezone: "America/New_York" } } }) }));
vi.mock("@/lib/journal/context", () => ({ useJournal: () => ({ evidenceSnapshot: fake.snapshot, evidenceSourceScope: fake.source, ready: fake.ready,
  cloudFlagKnown: true, cloudActive: fake.active, cloudSettled: fake.settled, online: fake.online, cloudStatus: fake.status }) }));
afterEach(() => { cleanup(); fake.owner = "guest"; fake.generation = 0; fake.snapshot = null; fake.source = { owner: "guest", generation: 0 }; fake.active = false; fake.online = true; fake.settled = true; fake.ready = true; fake.status = { state: "local", pending: 0, blocked: 0, conflicts: 0 }; });
const now = new Date("2026-12-02T12:00:00Z");
function seed() {
  fake.snapshot = { owner: fake.owner, generation: fake.generation, trades: [], plans: [{ date: "2026-12-01", bias: [], levels: [], events: [], checklist: [], limits: { maxTrades: 0 }, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z", planRevision: "legacy-kept" }] };
}
it.each([[ru, "ru"], [en, "en"]] as const)("plan-only data, zero and Unknown remain distinct in %s", (dict, lang) => {
  seed();
  const props = { filters: { ...defaultReportFilters(), period: "all" as const }, now, names: {}, dict, lang };
  render(<ReportsPlanActual {...props} />);
  const day = screen.getByTestId("evidence-day-2026-12-01"); fireEvent.click(within(day).getByText(dict.journal.planActual.details));
  expect(within(day).getByTestId("evidence-opens").textContent).toContain("0");
  expect(within(day).getByTestId("evidence-cap").querySelector("dd")?.textContent).toBe("0");
  expect(within(day).getByTestId("evidence-assessment").querySelector("dd")?.textContent).toBe(dict.journal.planActual.unknown);
  expect(within(day).getByTestId("evidence-historical").querySelector("dd")?.textContent).toBe(dict.journal.planActual.not_applicable);
  expect(screen.getByRole("link", { name: dict.journal.planActual.plan }).getAttribute("href")).toBe("/journal?tab=plan&date=2026-12-01");
});
it("hides previous owner/generation data during transitions, and never calls a writer", () => {
  seed(); const props = { filters: defaultReportFilters(), now, names: {}, dict: en, lang: "en" };
  const writes = vi.spyOn(Storage.prototype, "setItem"); const view = render(<ReportsPlanActual {...props} />);
  for (const owner of ["account:A", "account:B", "guest", "account:A"]) {
    fake.owner = owner; fake.generation++;
    view.rerender(<ReportsPlanActual {...props} />);
    expect(screen.getByTestId("reports-plan-actual").getAttribute("data-state")).toBe("loading");
    expect(screen.queryByTestId("evidence-day-2026-12-01")).toBeNull();
    seed(); fake.source = { owner, generation: fake.generation };
    view.rerender(<ReportsPlanActual {...props} />);
    expect(screen.getByTestId("reports-plan-actual").getAttribute("data-state")).toBe("local");
    expect(screen.getByTestId("evidence-day-2026-12-01")).toBeTruthy();
  }
  expect(writes).not.toHaveBeenCalled(); writes.mockRestore();
});
it("cloud readiness is explicit; conflict/offline hides owner-wide conclusions until settled", () => {
  seed(); fake.active = true; fake.status.state = "synced";
  const props = { filters: defaultReportFilters(), now, names: {}, dict: en, lang: "en" };
  const view = render(<ReportsPlanActual {...props} />);
  expect(screen.getByTestId("reports-plan-actual").getAttribute("data-state")).toBe("cloud_confirmed");
  for (const status of ["partial", "conflict", "pending"] as const) {
    fake.online = status !== "partial"; fake.status.conflicts = status === "conflict" ? 1 : 0; fake.settled = status !== "pending";
    view.rerender(<ReportsPlanActual {...props} />);
    expect(screen.getByTestId("reports-plan-actual").getAttribute("data-state")).toBe(status);
    expect(screen.getByTestId("evidence-owner").querySelector("dd")?.textContent).toBe(en.journal.planActual.unknown);
  }
});
it("demo does not project real plans into synthetic trading performance", () => {
  seed(); render(<ReportsPlanActual filters={defaultReportFilters()} now={now} names={{}} dict={en} lang="en" demo />);
  expect(screen.queryByTestId("evidence-day-2026-12-01")).toBeNull();
  expect(screen.getByTestId("reports-plan-actual").textContent).toContain(en.journal.planActual.demo);
});
it("keeps the main view to four cards, one disclosure and no raw field names", () => {
  seed(); const view = render(<ReportsPlanActual filters={defaultReportFilters()} now={now} names={{}} dict={ru} lang="ru" />);
  expect(screen.getAllByRole("article")).toHaveLength(4);
  expect(screen.getAllByText(ru.journal.planActual.details)).toHaveLength(1);
  expect(view.container.querySelector("details")?.open).toBe(false);
  expect(screen.getByRole("link", { name: ru.journal.planActual.plan }).closest("details")?.open).toBe(false);
  expect(view.container.textContent).not.toContain("savedBeforeFirstTrade");
  expect(view.container.textContent).not.toContain("no_explicit_self_assessment");
  expect(screen.getByTestId("evidence-summary-trades").textContent).toContain(ru.journal.planActual.inLimit);
});
it("empty Review and checklist produce at most two factual observations; current excess is not historical guilt", () => {
  seed(); const p = fake.snapshot!.plans[0];
  p.checklist = [{ key: "events_checked", done: false }];
  p.firstSavedAt = "2026-12-01T15:00:00Z";
  p.review = { rating: 0, followedPlan: "yes", emotions: [], completedAt: "2026-12-01T20:00:00Z" };
  fake.snapshot!.trades = [{ id: "recorded-open", accountId: "usd", instrument: "EURUSD", status: "open", direction: "long", openedAt: "2026-12-01T14:00:00Z", createdAt: "2026-12-01T14:00:00Z", updatedAt: "2026-12-01T14:00:00Z", source: "import", verification: "imported", emotions: [], mistakes: [], result: "win", schemaVersion: 6 }];
  render(<ReportsPlanActual filters={defaultReportFilters()} now={now} names={{}} dict={en} lang="en" />);
  expect(screen.getByTestId("evidence-summary-trades").textContent).toContain(en.journal.planActual.aboveLimit);
  expect(screen.getByTestId("evidence-summary-timing").textContent).toContain(en.journal.planActual.afterTrading);
  expect(screen.getByTestId("evidence-summary-review").textContent).toContain(en.journal.planActual.reviewEmpty);
  const improve = screen.getByRole("complementary", { name: en.journal.planActual.improve });
  expect(within(improve).getAllByRole("listitem")).toHaveLength(2);
  expect(improve.textContent).toContain(en.journal.planActual.improveEmptyReview);
  expect(improve.textContent).not.toContain("violation");
});

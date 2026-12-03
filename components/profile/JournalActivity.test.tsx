import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { JournalActivity } from "./JournalActivity";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import type { JournalEvidenceSnapshot, EvidenceReadiness } from "@/lib/journal/evidence-context";
const fake = vi.hoisted(() => ({ lang: "ru", snapshot: null as JournalEvidenceSnapshot | null,
  readiness: { owner: "guest", generation: 0, ready: true, ownerReady: true, profileReady: true, cloudFlagKnown: true,
    cloudActive: false, cloudSettled: true, online: true, cloudStatus: { state: "local", pending: 0, blocked: 0, conflicts: 0 } } as EvidenceReadiness }));
vi.mock("@/lib/context", () => ({ useApp: () => ({ lang: fake.lang, dict: fake.lang === "ru" ? ru : en }) }));
vi.mock("@/lib/journal/use-evidence-source", () => ({ useEvidenceSource: () => ({ snapshot: fake.snapshot, readiness: fake.readiness, timezone: "America/New_York" }) }));
afterEach(() => { cleanup(); fake.lang = "ru"; fake.snapshot = null; fake.readiness.owner = "guest"; fake.readiness.generation = 0; fake.readiness.cloudActive = false; fake.readiness.online = true; });
const now = new Date("2026-11-02T12:00:00Z");
function seed() {
  fake.snapshot = { owner: "guest", generation: 0, plans: [], trades: [{ id: "zero", accountId: "usd", instrument: "EURUSD", status: "closed", direction: "long", result: "breakeven",
    openedAt: "2026-11-01T05:30:00Z", closedAt: "2026-11-01T07:30:00Z", createdAt: now.toISOString(), updatedAt: now.toISOString(),
    source: "import", verification: "imported", emotions: [], mistakes: [], processScore: 0, schemaVersion: 6 }] };
}
it.each(["ru", "en"])("%s: unknown R, real score zero, periods and read-only semantics", lang => {
  seed(); fake.lang = lang; const t = (lang === "ru" ? ru : en).profile.journalEvidence;
  const writes = vi.spyOn(Storage.prototype, "setItem");
  render(<JournalActivity now={now} />);
  expect(screen.getByTestId("profile-journal").getAttribute("data-period")).toBe("30d");
  expect(within(screen.getByTestId("profile-metric-r")).getByRole("definition").textContent).toBe("—");
  expect(screen.getByTestId("profile-metric-process").textContent).toContain("0/100");
  expect(screen.getByTestId("profile-metric-r").textContent).toContain(t.noR);
  expect(screen.getByText(t.details).closest("details")?.open).toBe(false);
  expect(screen.getByText(t.distinction)).toBeTruthy();
  expect(screen.getByRole("link", { name: t.reports }).getAttribute("href")).toBe("/journal?tab=reports");
  expect(writes).not.toHaveBeenCalled(); writes.mockRestore();
});
it("does not render previous owner statistics while the next owner's snapshot is unavailable", () => {
  seed(); const view = render(<JournalActivity now={now} />);
  fake.readiness.owner = "account:B"; fake.readiness.generation = 1;
  view.rerender(<JournalActivity now={now} />);
  expect(screen.getByTestId("profile-journal").getAttribute("data-state")).toBe("loading");
  expect(screen.queryByTestId("profile-metric-closed")).toBeNull();
});
it("labels an offline cloud copy without manufacturing missing R or a successful rule assessment", () => {
  seed(); fake.readiness.cloudActive = true; fake.readiness.online = false;
  render(<JournalActivity now={now} />);
  expect(screen.getByRole("status").textContent).toBe(ru.profile.journalEvidence.incomplete);
  expect(screen.getByTestId("profile-metric-r").textContent).toContain("—");
  expect(screen.getByTestId("profile-plan-facts").textContent).not.toContain("100%");
});

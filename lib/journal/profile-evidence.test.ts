import { describe, it, expect } from "vitest";
import { profileJournalEvidence } from "./profile-evidence";
import { calculateJournalStats } from "@/lib/stats";
import { calculateKpis } from "./overview";
import { reportSummary, reportTrades, defaultReportFilters } from "./reports";
import type { EvidenceReadiness, JournalEvidenceSnapshot } from "./evidence-context";
import type { Trade, TradingPlan } from "./types";

const asOf = "2026-11-02T12:00:00Z", zone = "America/New_York";
const ready: EvidenceReadiness = { owner: "guest", generation: 0, ready: true, ownerReady: true, profileReady: true,
  cloudFlagKnown: true, cloudActive: false, cloudSettled: true, online: true, cloudStatus: { state: "local", pending: 0, blocked: 0, conflicts: 0 } };
const trade: Trade = { id: "one", accountId: "usd", instrument: "EURUSD", status: "closed", direction: "long", result: "win",
  openedAt: "2026-11-01T05:30:00Z", closedAt: "2026-11-01T07:00:00Z", createdAt: asOf, updatedAt: asOf,
  source: "import", verification: "imported", emotions: [], mistakes: [], schemaVersion: 6 };
const plan: TradingPlan = { date: "2026-11-01", bias: [], levels: [], events: [], checklist: [], limits: {},
  createdAt: asOf, updatedAt: asOf, review: { rating: 0, followedPlan: "yes", emotions: [] } };
const snapshot = (trades: Trade[] = [trade], plans: TradingPlan[] = [plan]): JournalEvidenceSnapshot => ({ owner: "guest", generation: 0, trades, plans });
const read = (s = snapshot(), r = ready, timezone = zone, at = asOf) => profileJournalEvidence(s, r, "30d", timezone, at);

describe("J3-C confirmed Profile differences and shared projections", () => {
  it("reproduces legacy future/unknown and unassessed clean-day defects without changing legacy producers", () => {
    const future = { ...trade, openedAt: "2027-01-01T00:00:00Z" };
    expect(calculateJournalStats([future], 30, new Date(asOf)).periodTrades).toBe(1);
    expect(calculateJournalStats([trade], 30, new Date(asOf)).periodRResult).toBe(0);
    expect(calculateKpis([trade], [trade], [], zone).cleanDays).toBe(1);
    expect(read(snapshot([future])).statistics?.closedCount).toBe(0);
    expect(read().statistics?.r.result).toBeNull();
    expect(read().statistics?.outcomes.winRate).toBe(1); // independent of missing financial R
    expect(read().statistics?.process.avgScore).toBeNull();
    expect(read().evidence.daily[0].facts.historicalLimitCompliance.value).toBeNull();
  });
  it("keeps zero, unknown, partial R and saved Process Score zero distinct", () => {
    const s = read(snapshot([{ ...trade, rMultiple: 0, processScore: 0 }, { ...trade, id: "unknown", accountId: "eur" }]));
    expect(s.statistics?.r).toMatchObject({ result: 0, known: 1, total: 2, partial: true });
    expect(s.statistics?.process).toMatchObject({ avgScore: 0, rated: 1, assessed: 0, compliancePercent: null });
    expect(s.evidence.selected?.completedReviewDays).toBe(0);
    expect(s.evidence.daily[0].facts.selfAssessment.value).toBeNull();
  });
  it.each([undefined, null, Number.NaN, Infinity])("invalid or absent R %s is unknown, never a zero return", value => {
    // Raw legacy/import payloads can contain null despite the current optional-number model.
    const legacy = { ...trade, rMultiple: value } as unknown as Trade;
    expect(read(snapshot([legacy])).statistics?.r).toMatchObject({ result: null, known: 0, total: 1 });
  });
  it("matches Reports for the same period and rows, including mixed account currencies and partial coverage", () => {
    const rows = [{ ...trade, rMultiple: 2, pnlMoney: 200, processScore: 0 }, { ...trade, id: "eur", accountId: "eur", result: "loss" as const, pnlMoney: -20 }];
    const reference = reportSummary(reportTrades(rows, { ...defaultReportFilters(), period: "30d" }, new Date(asOf), zone), [], "R", zone);
    const value = read(snapshot(rows)).statistics!;
    expect(value.r.result).toBe(reference.r.result); expect(value.r.known).toBe(reference.r.known);
    expect(value.outcomes).toEqual(reference.outcomes); expect(value.process).toEqual(reference.evidence);
    expect(value.r.result).toBe(2); expect(value.outcomes.winRate).toBe(.5);
  });
  it("uses closes for financials and opens for Plan; future, deleted and date-only closes do not count", () => {
    const rows = [trade, { ...trade, id: "old-open", openedAt: "2000-01-01T00:00:00Z" },
      { ...trade, id: "open", status: "open" as const }, { ...trade, id: "future-close", closedAt: "2026-11-02T13:00:00Z" },
      { ...trade, id: "future-open", openedAt: "2026-11-02T13:00:00Z" },
      { ...trade, id: "deleted", deletedAt: asOf }, { ...trade, id: "date-only", openedAt: "2026-11-01", closedAt: "2026-11-01" }];
    const value = read(snapshot(rows)).statistics!;
    expect(value.closedCount).toBe(2); expect(value.openedCount).toBe(3);
  });
  it("uses profile-calendar period boundaries rather than a rolling 720 hours", () => {
    const rows = ["2026-10-04T03:59:59Z", "2026-10-04T04:00:00Z"].map((at, i) => ({ ...trade, id: String(i), openedAt: at, closedAt: at }));
    const data = read(snapshot(rows));
    expect(data.evidence.context?.from).toBe("2026-10-04"); expect(data.statistics?.closedCount).toBe(1);
  });
  it.each(["7d", "30d", "90d", "all"] as const)("%s is explicit, independent of Reports default", period => {
    const rows = [{ ...trade, id: "old", openedAt: "2001-01-01T00:00:00Z", closedAt: "2001-01-01T00:00:00Z" }, trade];
    expect(profileJournalEvidence(snapshot(rows), ready, period, zone, asOf).statistics?.closedCount).toBe(period === "all" ? 2 : 1);
  });
  it("counts activity days across DST fall fold and spring gap without inflating discipline", () => {
    const rows = ["2026-10-31T12:00:00Z", "2026-11-01T05:30:00Z", "2026-11-01T06:30:00Z"].map((at, i) => ({ ...trade, id: String(i), openedAt: at }));
    expect(read(snapshot(rows)).statistics?.activityStreak).toBe(2);
    const spring = ["2026-03-07T17:00:00Z", "2026-03-08T06:59:00Z", "2026-03-08T07:01:00Z"].map((at, i) => ({ ...trade, id: String(i), openedAt: at, closedAt: at }));
    expect(read(snapshot(spring), ready, zone, "2026-03-09T03:00:00Z").statistics?.activityStreak).toBe(2);
    const midnight = snapshot([{ ...trade, openedAt: "2026-11-01T01:30:00Z" }]);
    expect(read(midnight).statistics?.activityStreak).toBe(0); // Oct 31 in New York
    expect(read(midnight, ready, "Asia/Tokyo").statistics?.activityStreak).toBe(1); // Nov 1 in Tokyo
  });
  it("rejects stale owners/generations and pending profile, including returning to the same account", () => {
    for (const owner of ["account:A", "account:B", "guest"]) {
      const next = { ...ready, owner, generation: 1 };
      expect(read(snapshot(), next).statistics).toBeNull();
      expect(read({ ...snapshot(), owner, generation: 1 }, next).statistics?.closedCount).toBe(1);
    }
    for (const field of ["ownerReady", "profileReady", "ready", "cloudFlagKnown"] as const)
      expect(read(snapshot(), { ...ready, [field]: false }).statistics).toBeNull();
    expect(read(snapshot(), ready, "Invalid/Zone").statistics).toBeNull();
  });
  it("retains available-copy facts offline/conflicted but never labels them cloud-confirmed", () => {
    const offline = read(snapshot(), { ...ready, cloudActive: true, online: false });
    expect(offline.evidence.status).toBe("partial"); expect(offline.evidence.owner).toBeNull();
    const online = read(snapshot(), { ...ready, cloudActive: true, cloudStatus: { ...ready.cloudStatus, state: "synced" } });
    expect(online.evidence.status).toBe("cloud_confirmed");
    expect(online.statistics?.r.result).toEqual(offline.statistics?.r.result);
  });
  it("preserves frozen historical inputs, revisions and empty Review; no synthetic compliance or writes", () => {
    const s = snapshot(); const before = JSON.stringify(s);
    const freeze = (x: object) => { Object.freeze(x); Object.values(x).forEach(v => { if (v && typeof v === "object") freeze(v); }); }; freeze(s);
    const data = read(s);
    expect(data.evidence.daily[0].facts.savedBeforeFirstTrade.value).toBeNull();
    expect(data.evidence.daily[0].facts.processScore.value).toBeNull();
    expect(data.evidence.daily[0].facts.reviewCompleted.value).toBeNull();
    expect(JSON.stringify(s)).toBe(before);
    expect(read(snapshot([], [])).statistics?.r.result).toBeNull();
  });
});

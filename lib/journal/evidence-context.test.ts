import { describe, it, expect } from "vitest";
import { journalEvidence, type EvidenceReadiness, type JournalEvidenceSnapshot } from "./evidence-context";
import { defaultReportFilters, reportTrades, type ReportFilters } from "./reports";
import type { Trade, TradingPlan } from "./types";
const asOf = "2026-11-02T12:00:00Z";
const plan: TradingPlan = { date: "2026-11-01", bias: [], levels: [], events: [], checklist: [], limits: { maxTrades: 1 }, createdAt: "2026-11-01T01:00:00Z", firstSavedAt: "2026-11-01T01:00:00Z", planRevision: "v2", updatedAt: asOf };
const trade: Trade = { id: "usd", accountId: "usd", instrument: "EURUSD", status: "open", direction: "long", openedAt: "2026-11-01T05:30:00Z", createdAt: asOf, updatedAt: asOf, source: "import", verification: "imported", emotions: [], mistakes: [], result: "win", schemaVersion: 6 };
const state: EvidenceReadiness = { owner: "account:A", generation: 3, ownerReady: true, profileReady: true, ready: true, cloudFlagKnown: true, cloudActive: false, cloudSettled: true, online: true, cloudStatus: { state: "local", pending: 0, blocked: 0, conflicts: 0 } };
const snapshot: JournalEvidenceSnapshot = { owner: state.owner, generation: state.generation, trades: [trade, { ...trade, id: "eur", accountId: "eur", openedAt: "2026-11-01T06:30:00Z" }], plans: [plan] };
const filters = (): ReportFilters => ({ ...defaultReportFilters(), period: "custom", from: plan.date, to: plan.date });
const project = (s = snapshot, r = state, f = filters(), zone = "America/New_York") => journalEvidence(s, r, f, zone, asOf);

describe("J3-B shared evidence adapter", () => {
  it("separates filtered/account/owner opens and shared current limits, never historical compliance", () => {
    const data = project(snapshot, state, { ...filters(), accounts: ["usd"] });
    const d = data.daily[0];
    expect(data.status).toBe("local");
    expect(d.facts.trades.value).toBe(1);
    expect(d.accountFacts.latestCountComparison.value).toBe("within");
    expect(d.ownerFacts?.trades.value).toBe(2);
    expect(d.ownerFacts?.latestCountComparison.value).toBe("exceeded");
    expect(d.facts.historicalLimitCompliance.value).toBeNull();
    expect(d.facts.riskCompliance.reason).toBe("no_comparable_pre_entry_risk_evidence");
    expect(d.facts.maxTrades.sourceVersions["plan:2026-11-01"]).toContain("v2");
    expect(d.facts.trades.methodology).toBe("1.1");
    expect(d.facts.trades.asOf).toBe(asOf);
    expect(d.facts.trades.coverage).toEqual({ assessed: 1, total: 1, unit: "trades" });
  });
  it.each(["ready", "ownerReady", "profileReady", "cloudFlagKnown"] as const)("%s=false is loading, not zero", key => {
    const data = project(snapshot, { ...state, [key]: false });
    expect(data.status).toBe("loading"); expect(data.selected).toBeNull(); expect(data.daily).toEqual([]);
  });
  it("rejects stale owners and generations, including A → B → A and Guest", () => {
    for (const owner of ["account:B", "guest", "account:A"])
      expect(project(snapshot, { ...state, owner, generation: 4 }).selected).toBeNull();
    expect(project({ ...snapshot, generation: 4 }, { ...state, generation: 4 }).selected).not.toBeNull();
    expect(journalEvidence(null, state, filters(), "UTC", asOf).status).toBe("loading");
  });
  it.each([
    [{ cloudSettled: false, cloudStatus: { state: "syncing", pending: 0, blocked: 0, conflicts: 0 } }, "pending"],
    [{ cloudStatus: { state: "synced", pending: 1, blocked: 0, conflicts: 0 } }, "pending"],
    [{ online: false }, "partial"],
    [{ cloudStatus: { state: "error", pending: 0, blocked: 0, conflicts: 0 } }, "partial"],
    [{ cloudStatus: { state: "synced", pending: 0, blocked: 0, conflicts: 1 } }, "conflict"],
  ] as const)("incomplete copy %j cannot assert owner-wide totals", (change, status) => {
    const data = project(snapshot, { ...state, cloudActive: true, ...change });
    expect(data.status).toBe(status); expect(data.owner).toBeNull(); expect(data.daily[0].ownerFacts).toBeNull();
    expect(data.daily[0].facts.trades.value).toBe(2); // available-copy observations remain visible
  });
  it("settled cloud and local-offline expose only their recorded owner scope", () => {
    expect(project(snapshot, { ...state, cloudActive: true, cloudStatus: { ...state.cloudStatus, state: "synced" } }).status).toBe("cloud_confirmed");
    expect(project(snapshot, { ...state, online: false }).owner?.daily[0].facts.trades.value).toBe(2);
  });
  it("applies every trade filter to opens without requiring financial closes; plans stay shared", () => {
    for (const change of [{ instrument: "NO" }, { strategy: "NO" }, { session: "NO" }, { direction: "short" }, { source: "manual" }, { verification: "verified" }, { search: "NO" }]) {
      const d = project(snapshot, state, { ...filters(), ...change }).daily[0];
      expect(d.facts.trades.value).toBe(0); expect(d.accountFacts.trades.value).toBe(2); expect(d.facts.maxTrades.value).toBe(1);
    }
    expect(reportTrades(snapshot.trades, filters(), new Date(asOf), "America/New_York")).toEqual([]);
  });
  it("DST fold/gap use real instants and profile days; future/deleted/invalid opens excluded", () => {
    const s = { ...snapshot, trades: [...snapshot.trades,
      { ...trade, id: "previous-day", openedAt: "2026-11-01T03:59:00Z" },
      { ...trade, id: "future", openedAt: "2026-11-03T00:00:00Z" },
      { ...trade, id: "deleted", deletedAt: asOf }, { ...trade, id: "bad", openedAt: "2026-11-01" } ] };
    expect(project(s).daily[0].facts.trades.value).toBe(2); // both 01:30 fold instants
    expect(project(s, state, { ...filters(), from: "2026-10-31", to: "2026-10-31" }).daily[0].facts.trades.value).toBe(1);
    const spring = { ...snapshot, plans: [], trades: ["2026-03-08T06:59:00Z", "2026-03-08T07:01:00Z"].map((openedAt, i) => ({ ...trade, id: String(i), openedAt })) };
    expect(project(spring, state, { ...filters(), from: "2026-03-08", to: "2026-03-08" }).daily[0].facts.trades.value).toBe(2);
  });
  it("invalid zone/range is unknown; all-time retains old plans and plan-only zero", () => {
    expect(project(snapshot, state, filters(), "BAD").status).toBe("invalid_context");
    expect(project(snapshot, state, { ...filters(), from: "bad" }).selected).toBeNull();
    const old = { ...plan, date: "2001-01-01", limits: { maxTrades: 0 } };
    const data = project({ ...snapshot, plans: [old], trades: [] }, state, { ...filters(), period: "all" });
    expect(data.daily[0].facts.trades.value).toBe(0); expect(data.daily[0].facts.maxTrades.value).toBe(0);
    expect(data.daily[0].facts.selfAssessment.evidence).toBe("unknown");
    expect(data.daily[0].facts.checklist.evidence).toBe("not_applicable");
  });
  it("is read-only with frozen legacy/imported inputs and retains saved score zero", () => {
    const s = structuredClone(snapshot); s.trades[0].processScore = 0;
    const freeze = (v: object) => { Object.freeze(v); Object.values(v).forEach(x => { if (x && typeof x === "object") freeze(x); }); };
    const before = JSON.stringify(s); freeze(s);
    expect(project(s).daily[0].facts.processScore.value).toBe(0);
    expect(JSON.stringify(s)).toBe(before);
  });
});

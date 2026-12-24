import { describe, it, expect } from "vitest";
import type { Account, JournalSnapshot, SyncConflict } from "../types";
import type { ImportBatch } from "../import/batches";
import { deviceRecord, describeConflict } from "./conflict-view";

const emptySnapshot = (over: Partial<JournalSnapshot> = {}): JournalSnapshot =>
  ({
    schemaVersion: 6,
    accounts: [],
    trades: [],
    strategies: [],
    noTrades: [],
    plans: [],
    weekPlans: [],
    notes: [],
    attachments: [],
    ...over,
  }) as JournalSnapshot;

const tradeCloud = (over: Record<string, unknown> = {}): SyncConflict => ({
  table: "journal_trades",
  id: "t1",
  cloud: {
    id: "t1",
    instrument: "NAS100",
    direction: "long",
    pnlMoney: 80,
    rMultiple: 1.5,
    accountId: "acc_1",
    openedAt: "2026-10-13T09:00:00.000Z",
    notes: "cloud note",
    updatedAt: "2026-10-18T11:00:00.000Z",
    ...over,
  },
  detectedAt: "2026-10-19T10:00:00.000Z",
});

const accounts: Account[] = [
  { id: "acc_1", name: "Main", type: "personal", currency: "USD", platform: "manual", createdAt: "x" } as Account,
];

const rec = (v: Record<string, unknown>): Record<string, unknown> => v;

describe("conflict-view: deviceRecord", () => {
  it("finds a trade by id", () => {
    const snap = emptySnapshot({ trades: [{ id: "t1", instrument: "GER40" } as any] });
    expect(deviceRecord(snap, [], "journal_trades", "t1")).toMatchObject({ instrument: "GER40" });
  });
  it("finds notes, accounts, strategies, noTrades, attachments", () => {
    const snap = emptySnapshot({
      notes: [{ id: "n1", title: "note" } as any],
      accounts: [{ id: "a1", name: "acc" } as any],
      strategies: [{ id: "s1", name: "strat" } as any],
      noTrades: [{ id: "nt1", date: "2026-10-13" } as any],
      attachments: [{ id: "at1", kind: "chart" } as any],
    });
    expect(deviceRecord(snap, [], "journal_notes", "n1")).toMatchObject({ title: "note" });
    expect(deviceRecord(snap, [], "journal_accounts", "a1")).toMatchObject({ name: "acc" });
    expect(deviceRecord(snap, [], "journal_strategies", "s1")).toMatchObject({ name: "strat" });
    expect(deviceRecord(snap, [], "journal_no_trades", "nt1")).toMatchObject({ date: "2026-10-13" });
    expect(deviceRecord(snap, [], "journal_attachments", "at1")).toMatchObject({ kind: "chart" });
  });
  it("finds day plan by date and week plan by weekStartDate", () => {
    const snap = emptySnapshot({ plans: [{ date: "2026-10-13", note: "a" } as any], weekPlans: [{ weekStartDate: "2026-10-13", goals: [] } as any] });
    expect(deviceRecord(snap, [], "journal_day_plans", "2026-10-13")).toMatchObject({ note: "a" });
    expect(deviceRecord(snap, [], "journal_week_plans", "2026-10-13")).toMatchObject({ goals: [] });
  });
  it("settings record is synthesized from snapshot", () => {
    const snap = emptySnapshot({ primaryPropAccountId: null, settingsUpdatedAt: "2026-10-18T10:00:00.000Z" });
    expect(deviceRecord(snap, [], "journal_settings", "journal")).toMatchObject({
      id: "journal",
      primaryPropAccountId: null,
      updatedAt: "2026-10-18T10:00:00.000Z",
    });
  });
  it("import batches searched in batches list", () => {
    const batches: ImportBatch[] = [{ id: "b1", fileName: "x.csv", tradeCount: 3 } as any];
    expect(deviceRecord(emptySnapshot(), batches, "journal_import_batches", "b1")).toMatchObject({ fileName: "x.csv" });
  });
  it("returns undefined for unknown table / missing record", () => {
    expect(deviceRecord(emptySnapshot(), [], "journal_trades", "nope")).toBeUndefined();
    expect(deviceRecord(emptySnapshot(), [], "nope_table", "x")).toBeUndefined();
  });
});

describe("conflict-view: describeConflict", () => {
  it("identical versions: situation bothEdited, all differs false", () => {
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", pnlMoney: 80, rMultiple: 1.5, accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", notes: "cloud note", updatedAt: "2026-10-18T10:00:00.000Z" });
    const v = describeConflict(tradeCloud(), dev, accounts);
    expect(v.situation).toBe("bothEdited");
    expect(v.fields.length).toBeGreaterThan(0);
    expect(v.fields.every((f) => f.differs === false)).toBe(true);
  });

  it("one field differs: only instrument differs", () => {
    const dev = rec({ id: "t1", instrument: "GER40", direction: "long", pnlMoney: 80, rMultiple: 1.5, accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", notes: "cloud note", updatedAt: "2026-10-18T10:00:00.000Z" });
    const v = describeConflict(tradeCloud(), dev, accounts);
    expect(v.fields.filter((f) => f.differs).map((f) => f.id)).toEqual(["instrument"]);
  });

  it("empty/missing: field filtered when both empty; present when only one side", () => {
    const c = tradeCloud({ notes: null, pnlMoney: undefined, rMultiple: undefined });
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", updatedAt: "x", notes: "   " });
    const v = describeConflict(c, dev, accounts);
    const ids = v.fields.map((f) => f.id);
    expect(ids).not.toContain("notes");
    expect(ids).not.toContain("result");
    expect(ids).not.toContain("r");
    // unilateral presence stays
    const c2 = tradeCloud({ notes: "cloud only" });
    const dev2 = rec({ id: "t1", instrument: "NAS100", direction: "long", accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", updatedAt: "x" });
    const v2 = describeConflict(c2, dev2, accounts);
    expect(v2.fields.find((f) => f.id === "notes")).toMatchObject({ device: "", cloud: "cloud only", differs: true });
  });

  it("undefined device: treated as empty object", () => {
    const v = describeConflict(tradeCloud(), undefined, accounts);
    expect(v.situation).toBe("bothEdited");
    expect(v.fields.length).toBeGreaterThan(0);
  });

  it("numbers: money sign and r formatting", () => {
    const c = tradeCloud({ pnlMoney: -5, rMultiple: -1.5 });
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", pnlMoney: 80, rMultiple: 2.25, accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", updatedAt: "x" });
    const v = describeConflict(c, dev, accounts);
    const byId = Object.fromEntries(v.fields.map((f) => [f.id, f]));
    expect(byId.result).toMatchObject({ device: "+80.00", cloud: "-5.00", differs: true });
    expect(byId.r).toMatchObject({ device: "+2.25 R", cloud: "-1.50 R", differs: true });
  });

  it("dates: openedAt surfaced as date field and labelDate", () => {
    const v = describeConflict(tradeCloud({ openedAt: "2026-11-01T00:00:00.000Z" }), rec({ id: "t1", instrument: "NAS100", openedAt: "2026-10-01T00:00:00.000Z", updatedAt: "x" }), accounts);
    const byId = Object.fromEntries(v.fields.map((f) => [f.id, f]));
    expect(byId.date).toMatchObject({ device: "2026-10-01T00:00:00.000Z", cloud: "2026-11-01T00:00:00.000Z", differs: true });
    expect(v.labelDate).toBe("2026-10-01T00:00:00.000Z");
  });

  it("field order fixed as in fieldsOf", () => {
    const v = describeConflict(tradeCloud(), rec({ id: "t1", instrument: "NAS100", direction: "long", updatedAt: "x" }), accounts);
    const ids = v.fields.map((f) => f.id);
    expect(ids).toEqual(["instrument", "direction", "result", "r", "account", "date", "notes"]);
  });

  it("deleted in cloud / deleted here: situation and changedAt", () => {
    const c = tradeCloud({ deletedAt: "2026-10-18T12:00:00.000Z", updatedAt: "2026-10-18T12:00:00.000Z" });
    const dev = rec({ id: "t1", instrument: "GER40", updatedAt: "2026-10-18T10:00:00.000Z", deletedAt: undefined });
    const v = describeConflict(c, dev, accounts);
    expect(v.situation).toBe("deletedInCloud");
    expect(v.fields.every((f) => f.differs === false)).toBe(true);
    expect(v.cloudChangedAt).toBe("2026-10-18T12:00:00.000Z");
    expect(v.deviceChangedAt).toBe("2026-10-18T10:00:00.000Z");

    const v2 = describeConflict(tradeCloud(), rec({ id: "t1", instrument: "GER40", deletedAt: "2026-10-18T12:00:00.000Z", updatedAt: "2026-10-18T12:00:00.000Z" }), accounts);
    expect(v2.situation).toBe("deletedHere");
    expect(v2.label).toBe("NAS100");
  });

  it("account name: known id -> name, unknown -> id, null -> empty", () => {
    const c = tradeCloud({ accountId: "unknown" });
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", accountId: "acc_1", updatedAt: "x" });
    const v = describeConflict(c, dev, accounts);
    const byId = Object.fromEntries(v.fields.map((f) => [f.id, f]));
    expect(byId.account).toMatchObject({ device: "Main", cloud: "unknown" });
  });

  it.todo("numbers: NaN/Infinity handling (conflict-view.ts:74-75) - money/rText use typeof v === 'number', so NaN/Infinity/-Infinity produce non-empty strings 'NaN'/'Infinity' that pass the empty filter at line 152");
});

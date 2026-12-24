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

const conflictOf = (table: string, id: string, cloud: Record<string, unknown>): SyncConflict => ({
  table,
  id,
  cloud,
  detectedAt: "2026-10-19T10:00:00.000Z",
});

const fieldsById = (v: ReturnType<typeof describeConflict>) =>
  Object.fromEntries(v.fields.map((f) => [f.id, f]));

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
  it("settings record keeps real primaryPropAccountId and null when field is absent", () => {
    const withId = deviceRecord(
      emptySnapshot({ primaryPropAccountId: "acc_1", settingsUpdatedAt: "2026-10-18T10:00:00.000Z" }),
      [],
      "journal_settings",
      "journal",
    );
    expect(withId).toMatchObject({ id: "journal", primaryPropAccountId: "acc_1" });
    expect(withId?.primaryPropAccountId).toBe("acc_1");

    const withoutField = deviceRecord(emptySnapshot(), [], "journal_settings", "journal");
    expect(withoutField).toMatchObject({ id: "journal", primaryPropAccountId: null });
    expect(withoutField?.primaryPropAccountId).toBeNull();
    expect(withoutField?.updatedAt).toBeUndefined();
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
    expect(v.fields.every((f) => f.device === "" && f.differs === true)).toBe(true);
    expect(fieldsById(v).notes).toEqual({ id: "notes", device: "", cloud: "cloud note", differs: true });
    expect(fieldsById(v).instrument).toEqual({ id: "instrument", device: "", cloud: "NAS100", differs: true });
    expect(v.label).toBe("t1");
    expect(v.labelDate).toBeUndefined();
    expect(v.deviceChangedAt).toBeUndefined();
    expect(v.cloudChangedAt).toBe("2026-10-18T11:00:00.000Z");
  });

  it("numbers: money sign and r formatting", () => {
    const c = tradeCloud({ pnlMoney: -5, rMultiple: -1.5 });
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", pnlMoney: 80, rMultiple: 2.25, accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", updatedAt: "x" });
    const v = describeConflict(c, dev, accounts);
    const byId = Object.fromEntries(v.fields.map((f) => [f.id, f]));
    expect(byId.result).toMatchObject({ device: "+80.00", cloud: "-5.00", differs: true });
    expect(byId.r).toMatchObject({ device: "+2.25 R", cloud: "-1.50 R", differs: true });
  });

  it("zero result: 0.00 without plus and 0.00 R without plus", () => {
    const c = tradeCloud({ pnlMoney: 0, rMultiple: 0 });
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", pnlMoney: 0, rMultiple: 0, accountId: "acc_1", openedAt: "2026-10-13T09:00:00.000Z", updatedAt: "x" });
    const byId = fieldsById(describeConflict(c, dev, accounts));
    expect(byId.result).toEqual({ id: "result", device: "0.00", cloud: "0.00", differs: false });
    expect(byId.r).toEqual({ id: "r", device: "0.00 R", cloud: "0.00 R", differs: false });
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

  it("changedAt prefers deletedAt over a different updatedAt on both sides", () => {
    const c = tradeCloud({ deletedAt: "2026-10-18T14:00:00.000Z", updatedAt: "2026-10-18T11:00:00.000Z" });
    const dev = rec({ id: "t1", instrument: "GER40", deletedAt: "2026-10-18T13:00:00.000Z", updatedAt: "2026-10-18T10:00:00.000Z" });
    const v = describeConflict(c, dev, accounts);
    expect(v.cloudChangedAt).toBe("2026-10-18T14:00:00.000Z");
    expect(v.deviceChangedAt).toBe("2026-10-18T13:00:00.000Z");
  });

  it("changedAt without deletedAt uses updatedAt on both sides", () => {
    const c = tradeCloud({ deletedAt: undefined, updatedAt: "2026-10-18T11:00:00.000Z" });
    const dev = rec({ id: "t1", instrument: "GER40", updatedAt: "2026-10-18T10:00:00.000Z" });
    const v = describeConflict(c, dev, accounts);
    expect(v.cloudChangedAt).toBe("2026-10-18T11:00:00.000Z");
    expect(v.deviceChangedAt).toBe("2026-10-18T10:00:00.000Z");
  });

  it("label falls back to conflict id when the record has no name", () => {
    const v = describeConflict(conflictOf("journal_notes", "note-42", { id: "note-42", title: "", body: "" }), { id: "note-42" }, accounts);
    expect(v.kind).toBe("note");
    expect(v.label).toBe("note-42");

    const v2 = describeConflict(conflictOf("journal_accounts", "acc-7", { id: "acc-7" }), { id: "acc-7" }, accounts);
    expect(v2.kind).toBe("account");
    expect(v2.label).toBe("acc-7");
  });

  it("truncation: body 80, title 60, ellipsis, exact boundary not cut", () => {
    const len80 = "a".repeat(80);
    const long81 = "b".repeat(81);
    const len60 = "c".repeat(60);
    const long61 = "d".repeat(61);
    const cloud = { id: "n1", title: long61, body: long81 };
    const dev = { id: "n1", title: len60, body: len80 };
    const v = describeConflict(conflictOf("journal_notes", "n1", cloud), dev, accounts);
    const byId = fieldsById(v);
    expect(byId.body).toEqual({ id: "body", device: len80, cloud: `${"b".repeat(79)}…`, differs: true });
    expect(byId.title).toEqual({ id: "title", device: len60, cloud: `${"d".repeat(59)}…`, differs: true });
    expect(byId.body.cloud.length).toBe(80);
    expect(byId.title.cloud.length).toBe(60);
    expect(byId.body.device).toBe(len80);
    expect(byId.title.device).toBe(len60);
  });

  it("fields per kind: note, day plan, week plan, account, strategy, noTrade, importBatch, settings, screenshot", () => {
    const note = fieldsById(describeConflict(conflictOf("journal_notes", "n1", { id: "n1", title: "T", body: "B" }), { id: "n1", title: "T2", body: "B" }, accounts));
    expect(note.title).toEqual({ id: "title", device: "T2", cloud: "T", differs: true });
    expect(note.body).toEqual({ id: "body", device: "B", cloud: "B", differs: false });
    expect(Object.keys(note).sort()).toEqual(["body", "title"]);

    const day = fieldsById(describeConflict(conflictOf("journal_day_plans", "2026-10-13", { date: "2026-10-13", note: "plan" }), { date: "2026-10-13", note: "plan" }, accounts));
    expect(day.date).toEqual({ id: "date", device: "2026-10-13", cloud: "2026-10-13", differs: false });
    expect(day.notes).toEqual({ id: "notes", device: "plan", cloud: "plan", differs: false });
    expect(Object.keys(day).sort()).toEqual(["date", "notes"]);

    const week = fieldsById(
      describeConflict(
        conflictOf("journal_week_plans", "2026-10-13", { weekStartDate: "2026-10-13", goals: ["g1", "g2"], summary: "sum" }),
        { weekStartDate: "2026-10-13", goals: ["g1", "g2"], summary: "sum" },
        accounts,
      ),
    );
    expect(week.date).toEqual({ id: "date", device: "2026-10-13", cloud: "2026-10-13", differs: false });
    expect(week.goals).toEqual({ id: "goals", device: "g1 · g2", cloud: "g1 · g2", differs: false });
    expect(week.summary).toEqual({ id: "summary", device: "sum", cloud: "sum", differs: false });
    expect(Object.keys(week).sort()).toEqual(["date", "goals", "summary"]);

    const acc = fieldsById(describeConflict(conflictOf("journal_accounts", "a1", { name: "Main", type: "personal" }), { name: "Main", type: "prop" }, accounts));
    expect(acc.name).toEqual({ id: "name", device: "Main", cloud: "Main", differs: false });
    expect(acc.type).toEqual({ id: "type", device: "prop", cloud: "personal", differs: true });
    expect(Object.keys(acc).sort()).toEqual(["name", "type"]);

    const strat = fieldsById(describeConflict(conflictOf("journal_strategies", "s1", { name: "S", rules: ["r1", "r2", "r3"] }), { name: "S", rules: ["r1"] }, accounts));
    expect(strat.name).toEqual({ id: "name", device: "S", cloud: "S", differs: false });
    expect(strat.rules).toEqual({ id: "rules", device: "1", cloud: "3", differs: true });
    expect(Object.keys(strat).sort()).toEqual(["name", "rules"]);

    const stratEmpty = fieldsById(describeConflict(conflictOf("journal_strategies", "s2", { name: "S2", rules: [] }), { name: "S2", rules: [] }, accounts));
    expect(stratEmpty.rules).toEqual({ id: "rules", device: "0", cloud: "0", differs: false });

    const noTrade = fieldsById(describeConflict(conflictOf("journal_no_trades", "nt1", { date: "2026-10-13", reason: "sick", note: "n" }), { date: "2026-10-13", reason: "rest", note: "n" }, accounts));
    expect(noTrade.date).toEqual({ id: "date", device: "2026-10-13", cloud: "2026-10-13", differs: false });
    expect(noTrade.reason).toEqual({ id: "reason", device: "rest", cloud: "sick", differs: true });
    expect(noTrade.notes).toEqual({ id: "notes", device: "n", cloud: "n", differs: false });
    expect(Object.keys(noTrade).sort()).toEqual(["date", "notes", "reason"]);

    const imp = fieldsById(describeConflict(conflictOf("journal_import_batches", "b1", { fileName: "a.csv", tradeCount: 12 }), { fileName: "a.csv", tradeCount: 12 }, accounts));
    expect(imp.fileName).toEqual({ id: "fileName", device: "a.csv", cloud: "a.csv", differs: false });
    expect(imp.trades).toEqual({ id: "trades", device: "12", cloud: "12", differs: false });
    expect(Object.keys(imp).sort()).toEqual(["fileName", "trades"]);

    const settings = fieldsById(describeConflict(conflictOf("journal_settings", "journal", { primaryPropAccountId: "acc_1" }), { id: "journal", primaryPropAccountId: "acc_1" }, accounts));
    expect(settings.primaryProp).toEqual({ id: "primaryProp", device: "Main", cloud: "Main", differs: false });
    expect(Object.keys(settings)).toEqual(["primaryProp"]);

    const shot = fieldsById(describeConflict(conflictOf("journal_attachments", "at1", { kind: "before", caption: "cap" }), { kind: "after", caption: "cap" }, accounts));
    expect(shot.screenshotKind).toEqual({ id: "screenshotKind", device: "after", cloud: "before", differs: true });
    expect(shot.caption).toEqual({ id: "caption", device: "cap", cloud: "cap", differs: false });
    expect(Object.keys(shot).sort()).toEqual(["caption", "screenshotKind"]);
  });

  it("kind and label for each table", () => {
    const cases: Array<{ table: string; id: string; cloud: Record<string, unknown>; dev: Record<string, unknown>; kind: string; label: string }> = [
      { table: "journal_trades", id: "t1", cloud: { instrument: "NAS100" }, dev: { instrument: "NAS100" }, kind: "trade", label: "NAS100" },
      { table: "journal_notes", id: "n1", cloud: { title: "Note title" }, dev: { title: "Note title" }, kind: "note", label: "Note title" },
      { table: "journal_day_plans", id: "2026-10-13", cloud: { date: "2026-10-13" }, dev: { date: "2026-10-13" }, kind: "dayPlan", label: "2026-10-13" },
      { table: "journal_week_plans", id: "2026-10-13", cloud: { weekStartDate: "2026-10-13" }, dev: { weekStartDate: "2026-10-13" }, kind: "weekPlan", label: "2026-10-13" },
      { table: "journal_accounts", id: "a1", cloud: { name: "Main" }, dev: { name: "Main" }, kind: "account", label: "Main" },
      { table: "journal_strategies", id: "s1", cloud: { name: "Breakout" }, dev: { name: "Breakout" }, kind: "strategy", label: "Breakout" },
      { table: "journal_no_trades", id: "nt1", cloud: { date: "2026-10-14", reason: "sick" }, dev: { date: "2026-10-14", reason: "sick" }, kind: "noTrade", label: "2026-10-14" },
      { table: "journal_import_batches", id: "b1", cloud: { fileName: "trades.csv" }, dev: { fileName: "trades.csv" }, kind: "importBatch", label: "trades.csv" },
      { table: "journal_settings", id: "journal", cloud: { primaryPropAccountId: "acc_1" }, dev: { id: "journal", primaryPropAccountId: "acc_1" }, kind: "settings", label: "journal" },
      { table: "journal_attachments", id: "at1", cloud: { kind: "chart" }, dev: { kind: "chart" }, kind: "screenshot", label: "at1" },
    ];
    for (const c of cases) {
      const v = describeConflict(conflictOf(c.table, c.id, c.cloud), c.dev, accounts);
      expect({ table: c.table, kind: v.kind, label: v.label }).toEqual({ table: c.table, kind: c.kind, label: c.label });
    }
  });

  it("account name: known id -> name, unknown -> id, null -> empty", () => {
    const c = tradeCloud({ accountId: "unknown" });
    const dev = rec({ id: "t1", instrument: "NAS100", direction: "long", accountId: "acc_1", updatedAt: "x" });
    const v = describeConflict(c, dev, accounts);
    const byId = fieldsById(v);
    expect(byId.account).toMatchObject({ device: "Main", cloud: "unknown", differs: true });
    expect(byId.account).toEqual({ id: "account", device: "Main", cloud: "unknown", differs: true });

    // null accountId on both sides -> empty account name, field filtered out
    const vNull = describeConflict(tradeCloud({ accountId: null }), rec({ id: "t1", instrument: "NAS100", accountId: null, updatedAt: "x" }), accounts);
    expect(fieldsById(vNull).account).toBeUndefined();
    // null on cloud only -> device name stays, cloud is empty string
    const vMix = describeConflict(tradeCloud({ accountId: null }), rec({ id: "t1", instrument: "NAS100", accountId: "acc_1", updatedAt: "x" }), accounts);
    expect(fieldsById(vMix).account).toEqual({ id: "account", device: "Main", cloud: "", differs: true });
  });

  it.todo("numbers: NaN/Infinity handling (conflict-view.ts:74-75) - money/rText use typeof v === 'number', so NaN/Infinity/-Infinity produce non-empty strings 'NaN'/'Infinity' that pass the empty filter at line 152");
});

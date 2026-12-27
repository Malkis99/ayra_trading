import { describe, expect, it } from "vitest";
import { classify, CompanionCloudError, hasNews, syncCompanionOnce, type Base, type CompanionLocal, type CompanionRemote, type CompanionRow } from "./cloud-sync";
import { addEntry, changeEntry, EMPTY_DESK, ENTRIES_A_DAY, moveEntry, normalizeDesk, type DeskEntry } from "./desk";
import { DEFAULT_COMPANION, EMPTY_STATE, normalizeCompanion, normalizeState } from "./model";
import { fromRows, mergeAtoms, same, toRows, type Records } from "./sync-merge";

const fresh = (): Records => ({ settings: normalizeCompanion({}), state: normalizeState({}), desk: normalizeDesk({}) });
const entry = (id: string, text = id, more: Partial<DeskEntry> = {}): DeskEntry => ({ id, kind: "plan", text, at: "", done: false, ...more });
const DAY = "2026-12-28", NEXT = "2027-01-02";

/** The cloud of one account with the rules of migration 0035. */
class Cloud implements CompanionRemote {
  rowsById = new Map<string, CompanionRow>();
  clock = 1000;
  enabled = true;
  user: string | null = "u1";
  fail: unknown = null;
  writes = 0;
  before: (() => Promise<unknown>) | null = null;
  async currentUserId() { return this.user; }
  async isSyncEnabled() { if (this.fail) throw this.fail; return this.enabled; }
  async heads() { return Array.from(this.rowsById.values()).map(({ id, revision }) => ({ id, revision })); }
  async rows(_: string, ids: string[]) { return JSON.parse(JSON.stringify(ids.flatMap((id) => this.rowsById.get(id) ?? []))) as CompanionRow[]; }
  async put(_: string, id: string, data: CompanionRow["data"], from: number | null) {
    const first = this.before; this.before = null; await first?.();
    const now = this.rowsById.get(id);
    if ((now?.revision ?? null) !== from) return null;
    this.writes++;
    const revision = now ? now.revision + 1 : ++this.clock * 10;
    this.rowsById.set(id, { id, revision, data: JSON.parse(JSON.stringify(data)) });
    return revision;
  }
}
class Device implements CompanionLocal {
  records = fresh();
  kept: Base = {};
  user: string | null = "u1";
  full = false;
  constructor(readonly cloud: Cloud) {}
  userId() { return this.user; }
  read() { return JSON.parse(JSON.stringify(this.records)) as Records; }
  write(next: Records) { if (this.full) return false; this.records = JSON.parse(JSON.stringify(next)); return true; }
  base() { return JSON.parse(JSON.stringify(this.kept)) as Base; }
  saveBase(b: Base) { this.kept = JSON.parse(JSON.stringify(b)); return true; }
  sync() { return syncCompanionOnce(this.cloud, this); }
  set(patch: Partial<Records["settings"]>) { this.records.settings = normalizeCompanion({ ...this.records.settings, ...patch }); }
  desk(change: (d: Records["desk"]) => Records["desk"]) { this.records.desk = normalizeDesk(change(this.records.desk)); }
  texts(day = DAY) { return (this.records.desk.days[day] ?? []).map((e) => e.text).sort(); }
}
const pair = () => { const cloud = new Cloud(); return { cloud, a: new Device(cloud), b: new Device(cloud) }; };
const settle = async (...list: Device[]) => { for (let i = 0; i < 2; i++) for (const d of list) expect(await d.sync()).toBe("on"); };

describe("the companion's records as rows", () => {
  it("come back as they were; a default is not written down; what belongs to the device stays", () => {
    const r: Records = {
      settings: normalizeCompanion({ ...DEFAULT_COMPANION, on: false, skin: "owl", name: "Кеша", size: "l", aloud: true, spot: { x: 0.2, y: 0.4 }, reminders: [{ id: "r1", text: "Дневник", at: "21:00", days: [0, 2] }], win: { ...DEFAULT_COMPANION.win, accent: "gold", hide: ["market"], edge: "left", pin: true } }),
      state: normalizeState({ ...EMPTY_STATE, done: [`${DAY}|r1`], later: { news: 5 }, said: { [`${DAY}|news`]: 2 }, mute: DAY, met: true, last: 99, toured: ["quests"] }),
      desk: normalizeDesk({ ...EMPTY_DESK, days: { [DAY]: [entry("e1", "x", { at: "14:30" })], [NEXT]: [entry("e2")], "1999-01-01": [entry("old")] }, alarms: [{ id: "a1", at: "07:30", label: "", days: [], on: true, made: 1, last: "" }], timer: { kind: "focus", end: 9, total: 9 }, sums: ["1+1"], point: { XAUUSD: 100 } }),
    };
    const rows = toRows(r);
    expect(Object.keys(rows).sort()).toEqual(["days-2026-12", "days-2027-01", "main"]);
    expect(fromRows(rows, r)).toEqual(r);
    const other = fromRows(rows, fresh());
    expect(other.settings).toMatchObject({ on: false, skin: "owl", name: "Кеша", size: "m", aloud: false, spot: null, win: { accent: "gold", hide: ["market"], edge: "right", pin: false } });
    expect(other.desk).toMatchObject({ timer: null, sums: [], point: { XAUUSD: 100 } });
    expect(other.state).toMatchObject({ met: true, last: 0 });
    expect(toRows(fresh())).toEqual({ main: {} });
  });

  it("merge value by value: a change beats a removal, the parts of an entry are merged, counters only grow", () => {
    const e = (text: string, done: boolean) => ({ text, done });
    expect(mergeAtoms({ "e.1": e("a", false) }, { "e.1": e("a", true) }, { "e.1": e("b", false) })).toEqual({ "e.1": e("b", true) });
    expect(mergeAtoms({ x: 1, y: 1 }, { y: 2 }, { x: 1 })).toEqual({ y: 2 });
    expect(mergeAtoms({ x: 1 }, {}, { x: 2 })).toEqual({ x: 2 });
    expect(mergeAtoms({}, { "n.a": 3, "s.skin": "owl" }, { "n.a": 2, "s.skin": "bot" })).toEqual({ "n.a": 3, "s.skin": "bot" });
    expect(mergeAtoms({ "s.skin": "fox" }, { "s.skin": "owl" }, { "s.skin": "bot" })).toEqual({ "s.skin": "owl" });
    expect(same({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 })).toBe(true);
  });
});

describe("two devices of one account", () => {
  it("have the same look, entries, reminders and switch; a removal arrives too", async () => {
    const { a, b, cloud } = pair();
    a.set({ skin: "owl", reminders: [{ id: "r1", text: "Дневник", at: "21:00", days: [] }] });
    a.desk((d) => addEntry(d, DAY, entry("e1")));
    await settle(a, b);
    expect(b.records.settings).toMatchObject({ skin: "owl", reminders: [{ id: "r1" }] });
    expect(b.texts()).toEqual(["e1"]);
    b.desk((d) => changeEntry(d, DAY, "e1", null));
    b.set({ on: false, skin: "fox" });
    await settle(b, a);
    expect(a.texts()).toEqual([]);
    expect(a.records.settings).toMatchObject({ on: false, skin: "fox" });
    const writes = cloud.writes;
    await settle(a, b);
    expect(cloud.writes).toBe(writes); // nothing new, nothing sent
    expect(hasNews(a) || hasNews(b)).toBe(false);
  });

  it("join what each had before the first sync", async () => {
    const { a, b } = pair();
    a.desk((d) => addEntry(d, DAY, entry("fromA")));
    b.desk((d) => addEntry(d, DAY, entry("fromB")));
    a.set({ skin: "owl" }); b.set({ skin: "bot", manner: "coach" });
    await settle(a, b);
    expect(a.texts()).toEqual(["fromA", "fromB"]);
    expect(b.texts()).toEqual(["fromA", "fromB"]);
    expect(a.records.settings).toMatchObject({ skin: "owl", manner: "coach" });
    expect(b.records.settings).toMatchObject({ skin: "owl", manner: "coach" });
  });

  it("keep both changes made without the network, also in one entry", async () => {
    const { a, b } = pair();
    a.desk((d) => addEntry(d, DAY, entry("e1", "text")));
    await settle(a, b);
    a.desk((d) => changeEntry(addEntry(d, DAY, entry("a2")), DAY, "e1", { done: true }));
    b.desk((d) => changeEntry(addEntry(d, DAY, entry("b2")), DAY, "e1", { text: "new text" }));
    await settle(a, b);
    expect(a.texts()).toEqual(["a2", "b2", "new text"]);
    expect(b.records.desk.days[DAY].find((e) => e.id === "e1")).toMatchObject({ text: "new text", done: true });
  });

  it("move an entry to the next month without a copy left behind", async () => {
    const { a, b } = pair();
    a.desk((d) => addEntry(d, DAY, entry("e1")));
    await settle(a, b);
    a.desk((d) => moveEntry(d, DAY, "e1", NEXT)!);
    await settle(a, b);
    expect([b.texts(), b.texts(NEXT)]).toEqual([[], ["e1"]]);
  });

  it("another device writes between the reading and the sending: nothing is lost", async () => {
    const { a, b, cloud } = pair();
    await settle(a, b);
    a.desk((d) => addEntry(d, DAY, entry("fromA")));
    b.desk((d) => addEntry(d, DAY, entry("fromB")));
    cloud.before = () => b.sync();
    expect(await a.sync()).toBe("on");
    await settle(b, a);
    expect(a.texts()).toEqual(["fromA", "fromB"]);
    expect(b.texts()).toEqual(["fromA", "fromB"]);
  });

  it("a day fuller than fits is not cut in the cloud; the rest arrives when there is room", async () => {
    const { a, b, cloud } = pair();
    const fill = (device: Device, name: string) => { for (let i = 0; i < ENTRIES_A_DAY - 5; i++) device.desk((d) => addEntry(d, DAY, entry(`${name}${i}`))); };
    fill(a, "a"); fill(b, "b");
    await settle(a, b);
    await settle(a, b);
    const all = () => Object.keys(cloud.rowsById.get("days-2026-12")!.data).length;
    expect([a.texts().length, b.texts().length, all()]).toEqual([20, 20, 30]);
    for (const e of a.records.desk.days[DAY].slice(0, 12)) a.desk((d) => changeEntry(d, DAY, e.id, null));
    await settle(a, b);
    expect(all()).toBe(18);
    expect(a.texts()).toHaveLength(18);
    expect(b.texts()).toEqual(a.texts());
  });
});

describe("what never happens", () => {
  it("a table made anew is filled again, not read as «everything was deleted»", async () => {
    const { a, cloud } = pair();
    a.desk((d) => addEntry(d, DAY, entry("e1")));
    await settle(a);
    cloud.rowsById.clear();
    await settle(a);
    expect(a.texts()).toEqual(["e1"]);
    expect(cloud.rowsById.get("days-2026-12")!.data).toHaveProperty([`e.${DAY}.e1`]);
  });

  it("nothing is exchanged for a guest, another account, with the switch off or during a change of the account", async () => {
    const { a, cloud } = pair();
    a.set({ skin: "owl" });
    cloud.user = null;
    expect(await a.sync()).toBe("guest");
    cloud.user = "u2";
    expect(await a.sync()).toBe("waiting");
    cloud.user = "u1"; cloud.enabled = false;
    expect(await a.sync()).toBe("flagOff");
    cloud.enabled = true;
    a.user = "u1";
    const heads = cloud.heads.bind(cloud);
    cloud.heads = async () => { a.user = "u2"; return heads(); };
    expect(await a.sync()).toBe("waiting");
    expect(cloud.writes).toBe(0);
  });

  it("no room on the device: the base stays, so the next try does not send a removal", async () => {
    const { a, b, cloud } = pair();
    a.desk((d) => addEntry(d, DAY, entry("e1")));
    await settle(a);
    b.full = true;
    expect(await b.sync()).toBe("refused");
    expect(b.kept).toEqual({});
    b.full = false;
    await settle(b);
    expect(b.texts()).toEqual(["e1"]);
    expect(Object.keys(cloud.rowsById.get("days-2026-12")!.data)).toHaveLength(1);
  });

  it("the reason of a failed exchange", async () => {
    const { a, cloud } = pair();
    for (const [error, kind] of [[new CompanionCloudError("PGRST205", "x"), "noTable"], [new CompanionCloudError("42501", "x"), "refused"], [new CompanionCloudError("", "TypeError: Failed to fetch"), "offline"], [new TypeError("x"), "offline"]] as const) {
      expect(classify(error)).toBe(kind);
      cloud.fail = error;
      expect(await a.sync()).toBe(kind);
    }
  });
});

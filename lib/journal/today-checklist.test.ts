import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeLocks, type FakeLocks } from "@/lib/storage/fake-locks.test-helper";
import { AppStorage } from "@/lib/storage";
import { LocalStorageJournalRepository } from "./repository";
import { withPlanLock } from "./plan-persistence";
import { saveTodayChecklist } from "./today-checklist";
import { savedProfileTimezone } from "@/lib/saved-profile-zone";
import type { TradingPlan } from "./types";

// PLAN-SAFETY atomic state: the dashboard checklist write is one read-check-write under the plan lock.
const day = "2026-12-01";
const at = "2026-12-01T08:00:00Z";
const plan: TradingPlan = { date: day, bias: [], levels: [], events: [], checklist: [{ key: "bias_defined", done: false }], createdAt: at, updatedAt: at };
let locks: FakeLocks;
beforeEach(() => {
  localStorage.clear(); AppStorage.setUserId(null); liveZone = "UTC";
  locks = fakeLocks();
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: locks.request } });
});
afterEach(() => { AppStorage.setUserId(null); });

let liveZone: string | null = "UTC";
function setup(now = () => new Date(`${day}T12:00:00Z`), readTimezone: () => string | null = () => liveZone, shownZone = "UTC") {
  const repo = new LocalStorageJournalRepository();
  const saved = repo.saveTradingPlan(plan);
  const scope = AppStorage.getActiveSpaceId();
  const next = { ...saved, checklist: [{ key: "bias_defined", done: true }], updatedAt: "2026-12-01T12:00:00.000Z" };
  const writes: TradingPlan[] = [];
  const write = () => saveTodayChecklist({ scope, date: day, timezone: shownZone, readTimezone, shown: saved.checklist, next, now,
    read: (d) => repo.getTradingPlan(d), save: (p) => { writes.push(p); return repo.saveTradingPlan(p); } });
  return { repo, saved, scope, write, writes };
}
/** Holds the plan lock until `release` runs, as another tab or a slow writer would. */
async function holdLock(scope: string) {
  let release!: () => void;
  const held = new Promise<void>((ready) => { void withPlanLock(scope, () => new Promise<void>((r) => { release = r; ready(); })); });
  await held;
  return () => release();
}
const storedPlan = (repo: LocalStorageJournalRepository) => JSON.stringify(repo.getTradingPlan(day));

describe("dashboard «Today» checklist: atomic write under the plan lock", () => {
  it("writes when nothing changed while waiting", async () => {
    const { repo, scope, write } = setup();
    const release = await holdLock(scope);
    const pending = write();
    release();
    expect(await pending).toBe(true);
    expect(repo.getTradingPlan(day)?.checklist).toEqual([{ key: "bias_defined", done: true }]);
  });

  for (const [name, damage] of [
    ["a lesson with a broken toString", (p: TradingPlan) => ({ ...p, review: { rating: 3, followedPlan: "yes", emotions: [], lesson: { toString: null } } })],
    ["a damaged completion time", (p: TradingPlan) => ({ ...p, review: { rating: 3, followedPlan: "yes", emotions: [], completedAt: {} } })],
    ["an out-of-range limit (the result would be invalid)", (p: TradingPlan) => ({ ...p, limits: { maxTrades: 1.5 } })],
    ["a deleted plan", (p: TradingPlan) => ({ ...p, deletedAt: "2026-12-01T11:00:00Z" })],
  ] as const) {
    it(`a stored plan given ${name} while the click waits is not written (same checklist, revision, updatedAt)`, async () => {
      const { repo, scope, write, writes } = setup();
      const release = await holdLock(scope);
      const pending = write();
      // replace the stored record behind the repository (another tab, a sync), keeping the checklist the click saw
      const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
      raw.plans = raw.plans.map((p: TradingPlan) => (p.date === day ? damage(p) : p));
      localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
      const before = storedPlan(repo);
      release();
      expect(await pending).toBe(false);
      expect(writes).toEqual([]);
      expect(storedPlan(repo)).toBe(before);
    });
  }

  it("a checklist changed elsewhere while waiting is not overwritten", async () => {
    const { repo, scope, saved, write, writes } = setup();
    const release = await holdLock(scope);
    const pending = write();
    repo.saveTradingPlan({ ...saved, checklist: [{ key: "bias_defined", done: false }, { text: "Other tab", done: true }] });
    const before = storedPlan(repo);
    release();
    expect(await pending).toBe(false);
    expect(writes).toEqual([]);
    expect(storedPlan(repo)).toBe(before);
  });

  it("an account switch while waiting writes nothing into either account", async () => {
    const { repo, scope, write, writes } = setup();
    const before = storedPlan(repo);
    const release = await holdLock(scope);
    const pending = write();
    AppStorage.setUserId("00000000-0000-4000-8000-00000000000a");
    release();
    expect(await pending).toBe(false);
    expect(writes).toEqual([]);
    AppStorage.setUserId(null);
    expect(storedPlan(repo)).toBe(before);
  });

  it("a day change while waiting (midnight in the account zone) writes nothing", async () => {
    let clock = new Date(`${day}T23:59:00Z`);
    const { repo, scope, write, writes } = setup(() => clock);
    const before = storedPlan(repo);
    const release = await holdLock(scope);
    const pending = write();
    clock = new Date("2026-12-02T00:01:00Z");
    release();
    expect(await pending).toBe(false);
    expect(writes).toEqual([]);
    expect(storedPlan(repo)).toBe(before);
  });

  it("refuses without waiting when the shown day is already not today or the next plan is for another date", async () => {
    const { write, writes } = setup(() => new Date("2026-12-02T09:00:00Z"));
    expect(await write()).toBe(false);
    expect(writes).toEqual([]);
  });

  // FIX-01: the time zone is read from the saved profile inside the lock, never from the click's closure.
  for (const [name, clock, zone] of [
    ["Codex: 23:50 UTC on Dec 1, another tab switches to Asia/Tbilisi (Dec 2 there)", `${day}T23:50:00Z`, "Asia/Tbilisi"],
    ["the reverse direction: the shown day was made in a zone ahead, the profile moves back to the previous day", `${day}T00:30:00Z`, "America/New_York"],
    ["a zone change without a new calendar day", `${day}T12:00:00Z`, "Europe/London"],
    ["a profile whose time zone cannot be read", `${day}T12:00:00Z`, null],
  ] as const) {
    it(`${name}: nothing is written`, async () => {
      const { repo, scope, write, writes } = setup(() => new Date(clock));
      const before = storedPlan(repo);
      const release = await holdLock(scope);
      const pending = write();
      liveZone = zone;
      release();
      expect(await pending).toBe(false);
      expect(writes).toEqual([]);
      expect(storedPlan(repo)).toBe(before);
    });
  }

  it("a valid write keeps fresh changes made outside the checklist while it waited", async () => {
    const { repo, scope, saved, write } = setup();
    const release = await holdLock(scope);
    const pending = write();
    repo.saveTradingPlan({ ...saved, note: "Written in another tab" });
    release();
    expect(await pending).toBe(true);
    expect(repo.getTradingPlan(day)).toMatchObject({ note: "Written in another tab", checklist: [{ key: "bias_defined", done: true }] });
  });
});

// DATA INTEGRITY FIX-01: the real saved-profile reader inside the lock. A zone damaged while the click waits refuses the
// write; it is never normalized into «UTC» (the zone the click was shown in) as a permission to write.
// The shown zone is UTC and the device zone: migrateState turned damage into either of them, so both are proven.
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
for (const shown of [...new Set(["UTC", deviceZone])]) describe(`dashboard «Today» checklist: a damaged saved profile refuses the write (shown in ${shown})`, () => {
  const storeGame = (game: unknown) => localStorage.setItem("ayra_demo_v1", typeof game === "string" ? game : JSON.stringify(game));
  for (const [name, game] of [
    ["a numeric zone", { profile: { timezone: 0 } }], ["a boolean zone", { profile: { timezone: false } }],
    ["an array zone", { profile: { timezone: ["UTC"] } }], ["an object zone", { profile: { timezone: {} } }],
    ["a null zone", { profile: { timezone: null } }], ["an empty zone", { profile: { timezone: "" } }],
    ["an unknown zone", { profile: { timezone: "Not/AZone" } }], ["a damaged profile", { profile: "UTC" }],
    ["no saved game", undefined], ["broken JSON", "{\"profile\":{"],
  ] as const) {
    it(`${name} while the click waits: nothing is written`, async () => {
      storeGame({ profile: { timezone: shown } });
      const { repo, scope, write, writes } = setup(() => new Date(`${day}T12:00:00Z`), savedProfileTimezone, shown);
      const before = storedPlan(repo);
      const release = await holdLock(scope);
      const pending = write();
      if (game === undefined) localStorage.removeItem("ayra_demo_v1"); else storeGame(game);
      const gameBefore = localStorage.getItem("ayra_demo_v1");
      release();
      expect(await pending).toBe(false);
      expect(writes).toEqual([]);
      expect(storedPlan(repo)).toBe(before);
      expect(localStorage.getItem("ayra_demo_v1")).toBe(gameBefore);
    });
  }

  it("a valid saved zone writes", async () => {
    storeGame({ profile: { timezone: shown } });
    expect(await setup(() => new Date(`${day}T12:00:00Z`), savedProfileTimezone, shown).write()).toBe(true);
  });
});

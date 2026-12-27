// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { AppStorage } from "@/lib/storage";
import { COMPANION_KEY, companionStorage, parseCompanion } from "@/lib/storage/companion";
import { COMPANION_COLOR_IDS, COMPANION_SKINS, COMPANION_WEAR_IDS, DEFAULT_COMPANION, EMPTY_STATE, normalizeCompanion, normalizeReminder, wearUnlocked, type CompanionReminder, type CompanionSettings, type CompanionState } from "@/lib/companion/model";
import { candidates, markDone, markSaid, NUDGE_IDS, pickNudge, setMute, type NudgeFacts } from "@/lib/companion/nudges";
import { checkGate, gateGaps, parseNumber, sessionFor, skipReason, type GateContext, type GateInput } from "@/lib/companion/gate";
import { companionEn, companionRu } from "@/lib/companion/messages";
import type { Account, Strategy, Trade, TradingPlan } from "@/lib/journal/types";
import { emptyRiskBundle, type RiskBundle, type RiskRule } from "@/lib/journal/risk/types";
import { Companion } from "@/components/companion/Companion";
import { rowText } from "@/components/companion/GateTab";

const NOW = Date.parse("2026-12-23T12:00:00Z"), DAY = "2026-12-23";
const facts = (p: Partial<NudgeFacts> = {}): NudgeFacts => ({ now: NOW, day: DAY, minute: 12 * 60, weekday: 2, trading: true, rest: false, hasPlan: true, unreviewed: 0, questsOpen: 0, limitPct: null, session: null, news: null, ...p });
const met: CompanionState = { ...EMPTY_STATE, met: true };
const on = (p: Partial<CompanionSettings> = {}): CompanionSettings => ({ ...DEFAULT_COMPANION, ...p });
const reminder = (p: Partial<CompanionReminder> = {}): CompanionReminder => ({ id: "r1", text: "Review", at: "11:00", days: [], ...p });

describe("companion settings", () => {
  beforeEach(() => localStorage.clear());
  it("repairs a damaged record field by field and keeps nothing it does not know", () => {
    expect(normalizeCompanion(null)).toEqual(DEFAULT_COMPANION);
    const s = normalizeCompanion({ skin: "cat", color: "blue", size: 9, manner: "coach", name: "  A   very long name of a companion ", reminders: [reminder(), reminder(), { id: "x", text: "", at: "11:00" }, reminder({ id: "r2", at: "25:00" })], extra: 1 });
    expect(s).toMatchObject({ skin: "fox", color: "blue", size: "m", manner: "coach" });
    expect(s.name.length).toBeLessThanOrEqual(16);
    expect(s.reminders.map((r) => r.id)).toEqual(["r1"]);
    expect("extra" in s).toBe(false);
    expect(parseCompanion("{broken")).toEqual(DEFAULT_COMPANION);
    expect(normalizeReminder({ ...reminder(), days: [6, 0, 0, 9, 1, 2, 3, 4, 5] })?.days).toEqual([]);
  });
  it("saves to the active space only and merges one field at a time", () => {
    const owner = AppStorage.getActiveSpaceId();
    expect(companionStorage.updateSettings(owner, { skin: "owl" })).toBe(true);
    expect(companionStorage.updateSettings(owner, { color: "rose" })).toBe(true);
    expect(parseCompanion(AppStorage.getItem(COMPANION_KEY))).toMatchObject({ skin: "owl", color: "rose" });
    expect(companionStorage.updateSettings("another-account", { skin: "bot" })).toBe(false);
    expect(companionStorage.readSettings("another-account")).toBeNull();
  });
  it("opens the crown with the wardrobe's level", () => {
    expect(wearUnlocked("crown", 3)).toBe(false);
    expect(wearUnlocked("crown", 4)).toBe(true);
    expect(COMPANION_WEAR_IDS.filter((w) => wearUnlocked(w, 1))).toEqual(["none", "cap"]);
  });
});

describe("what the companion says first", () => {
  it("introduces itself once, then keeps quiet on an empty calm day", () => {
    const first = pickNudge(on(), EMPTY_STATE, facts())!;
    expect(first.id).toBe("hello");
    expect(pickNudge(on(), markSaid(EMPTY_STATE, first, facts()), facts())).toBeNull();
  });
  it("puts the loss limit first and names one thing at a time", () => {
    const f = facts({ limitPct: 82.9, hasPlan: false, unreviewed: 3, news: { id: "n", title: "CPI", at: NOW + 12 * 60_000 } });
    expect(pickNudge(on({ reminders: [reminder()] }), met, f)).toMatchObject({ id: "limit", params: { pct: 82 } });
    expect(candidates(on({ reminders: [reminder()] }), met, f).map((n) => n.id)).toEqual(["limit", "reminder", "news", "plan", "review"]);
  });
  it("repeats a reminder until it is done, at most three times, and only on its days", () => {
    const s = on({ reminders: [reminder({ days: [2] })] });
    let state = met, f = facts();
    for (let i = 0; i < 3; i++) {
      const n = pickNudge(s, state, f);
      expect(n?.key).toBe("reminder:r1");
      state = markSaid(state, n!, f);
      expect(pickNudge(s, state, f)).toBeNull();
      f = facts({ now: f.now + 31 * 60_000, minute: f.minute + 31 });
    }
    expect(pickNudge(s, state, f)).toBeNull();
    expect(pickNudge(s, met, facts({ weekday: 3 }))).toBeNull();
    expect(pickNudge(s, met, facts({ minute: 10 * 60 }))).toBeNull();
    expect(pickNudge(s, markDone(met, DAY, "r1"), facts())).toBeNull();
    expect(pickNudge(s, markDone(met, "2026-12-22", "r1"), facts())?.id).toBe("reminder");
  });
  it("keeps a gap between soft remarks by the chosen frequency", () => {
    const f = facts({ hasPlan: false });
    expect(pickNudge(on({ often: "rare" }), { ...met, last: NOW - 60 * 60_000 }, f)).toBeNull();
    expect(pickNudge(on({ often: "often" }), { ...met, last: NOW - 60 * 60_000 }, f)?.id).toBe("plan");
    expect(pickNudge(on(), { ...met, said: { [`${DAY}|plan`]: 2 } }, f)).toBeNull();
  });
  it("is silent when switched off, in focus mode and on a quiet day (own reminders stay)", () => {
    const s = on({ reminders: [reminder()] }), f = facts({ limitPct: 95 });
    expect(pickNudge({ ...s, on: false }, met, f)).toBeNull();
    expect(pickNudge({ ...s, talks: false }, met, f)).toBeNull();
    expect(pickNudge(s, met, f, true)).toBeNull();
    expect(pickNudge(s, setMute(met, DAY, true), f)?.id).toBe("reminder");
    expect(pickNudge(s, setMute(met, "2026-12-22", true), f)?.id).toBe("limit");
  });
  it("does not ask for a plan or quests on a day off", () => {
    expect(candidates(on(), met, facts({ trading: false, rest: true, hasPlan: false, questsOpen: 3, minute: 18 * 60 }))).toEqual([]);
    expect(candidates(on(), met, facts({ questsOpen: 3, minute: 18 * 60 })).map((n) => n.id)).toEqual(["quests"]);
  });
  it("mentions the session and the news only shortly before them", () => {
    const at = (min: number) => candidates(on(), met, facts({ session: { id: "london", at: NOW + min * 60_000 }, news: { id: "n", title: "CPI", at: NOW + min * 60_000 } })).map((n) => n.id);
    expect(at(9)).toEqual(["news", "session"]);
    expect(at(15)).toEqual(["news"]);
    expect(at(25)).toEqual([]);
    expect(at(0)).toEqual([]);
  });
  it("forgets yesterday's marks", () => {
    const n = pickNudge(on(), EMPTY_STATE, facts())!;
    const old: CompanionState = { ...EMPTY_STATE, said: { "2026-12-22|plan": 2 }, done: ["2026-12-22|r1"], later: { plan: NOW - 1 } };
    expect(markSaid(old, n, facts())).toMatchObject({ said: { [`${DAY}|hello`]: 1 }, done: ["2026-12-22|r1"], met: true }); // ticks stay for the days in a row
  });
});

const account = { id: "a1", name: "Main", type: "personal", currency: "USD", startBalance: 10_000, platform: "manual", createdAt: "2026-01-01T00:00:00Z" } as unknown as Account;
const strategy = { id: "s1", name: "Own", color: "violet", tags: [], version: 1, createdAt: "2026-01-01T00:00:00Z", rules: [{ id: "r1", group: "entry", text: "Sweep", weight: "required" }, { id: "r2", group: "entry", text: "Extra", weight: "optional" }], riskLimit: { type: "percent", value: 1 }, allowedSessions: ["london"] } as Strategy;
const plan = { date: DAY, bias: [{ instrument: "EURUSD", direction: "bullish" }], levels: [], events: [], checklist: [], limits: { maxTrades: 2 }, createdAt: "", updatedAt: "" } as TradingPlan;
const input = (p: Partial<GateInput> = {}): GateInput => ({ account, strategy, instrument: "eurusd", direction: "long", entry: 1.1, stop: 1.09, target: 1.13, riskPercent: 1, ticks: { r1: true }, calm: true, ...p });
const ctx = (p: Partial<GateContext> = {}): GateContext => ({ now: NOW, timezone: "UTC", trades: [], tradesToday: 0, bundle: null, plan, sessions: ["london"], news: null, newsStatus: "ready", ...p });
const gaps = (i: GateInput, c: GateContext) => gateGaps(checkGate(i, c)).map((r) => r.key);
const bundleWith = (rules: Partial<RiskRule>[]): RiskBundle => ({
  ...emptyRiskBundle(),
  systems: [{ id: "sys", name: "S", description: "", template: false, versions: [{ id: "v1", systemId: "sys", number: 1, name: "S", description: "", createdAt: "2026-01-01T00:00:00Z", rules: rules.map((r, i) => ({ id: `rule${i}`, category: "limits", name: "", description: "", enabled: true, mode: "automatic", reaction: "warn", ...r })) }] }] as unknown as RiskBundle["systems"],
  assignments: [{ id: "as", accountId: "a1", systemId: "sys", versionId: "v1", effectiveAt: "2026-01-02T00:00:00Z", sequence: 1, createdAt: "2026-01-02T00:00:00Z" }] as unknown as RiskBundle["assignments"],
});

describe("before the trade", () => {
  it("has no gaps only when every own rule holds", () => expect(gaps(input(), ctx())).toEqual([]));
  it("names each thing that does not match", () => {
    expect(gaps(input({ stop: undefined }), ctx())).toEqual(["stop"]);
    expect(gaps(input({ stop: 1.2 }), ctx())).toEqual(["stopSide"]);
    expect(gaps(input({ riskPercent: undefined }), ctx())).toEqual(["risk"]);
    expect(gaps(input({ riskPercent: 2 }), ctx())).toEqual(["strategyRisk"]);
    expect(gaps(input({ ticks: {} }), ctx())).toEqual(["rule:r1"]);
    expect(gaps(input({ calm: false }), ctx())).toEqual(["calm"]);
    expect(gaps(input({ direction: "short", stop: 1.11, target: 1.05 }), ctx())).toEqual(["bias"]);
    expect(gaps(input(), ctx({ sessions: ["asia"] }))).toEqual(["session"]);
    expect(gaps(input(), ctx({ tradesToday: 2 }))).toEqual(["planTrades"]);
    expect(gaps(input(), ctx({ news: { title: "CPI", minutes: -10 } }))).toEqual(["news"]);
    expect(gaps(input(), ctx({ news: { title: "CPI", minutes: 45 } }))).toEqual([]);
  });
  it("uses the assigned risk system through the journal's own engine", () => {
    const bundle = bundleWith([{ kind: "minRR", value: 4, unit: "ratio" }, { kind: "tradeRisk", value: 2, unit: "percent" }, { kind: "emotionalEntry", mode: "manual" }]);
    expect(gaps(input(), ctx({ bundle }))).toEqual(["system:rule0", "rule:rule2"]);
    expect(gaps(input({ target: 1.15, ticks: { r1: true, rule2: true } }), ctx({ bundle }))).toEqual([]);
  });
  it("counts the prop limit as if the stop is hit", () => {
    const prop = { ...account, type: "prop", propRules: { startedAt: "2026-12-01", initialBalance: 10_000, maxDailyLoss: { type: "percent", value: 4 } } } as unknown as Account;
    const lost = { id: "t", accountId: "a1", status: "closed", openedAt: "2026-12-23T08:00:00Z", closedAt: "2026-12-23T09:00:00Z", pnlMoney: -350, result: "loss", emotions: [], mistakes: [] } as unknown as Trade;
    const row = (c: GateContext) => checkGate(input({ account: prop }), c).find((r) => r.id === "prop");
    expect(row(ctx())).toMatchObject({ state: "ok", params: { pct: 25 } });
    expect(row(ctx({ trades: [lost] }))?.state).toBe("no");
  });
  it("picks the reason of a skipped trade and the session of the overlap", () => {
    expect(skipReason(checkGate(input({ ticks: {} }), ctx()))).toBe("setup_incomplete");
    expect(skipReason(checkGate(input({ ticks: {} }), ctx({ news: { title: "CPI", minutes: 5 } })))).toBe("news");
    expect(skipReason(checkGate(input({ riskPercent: 3 }), ctx()))).toBe("risk_limit");
    expect(skipReason(checkGate(input(), ctx()))).toBe("other");
    expect(sessionFor(["london", "newyork"], ["newyork"])).toBe("newyork");
    expect(sessionFor(["london", "newyork"])).toBe("overlap");
    expect(sessionFor([])).toBe("other");
  });
  it("reads numbers with a comma and refuses everything else", () => {
    expect([parseNumber("1,25"), parseNumber(" 4 200.5 "), parseNumber("1e5"), parseNumber("-1"), parseNumber(""), parseNumber("1.2.3")]).toEqual([1.25, 4200.5, undefined, undefined, undefined, undefined]);
  });
  it("has words for every row in both languages, without unfilled places", () => {
    const rows = [
      ...checkGate(input({ stop: undefined, target: undefined, riskPercent: undefined, calm: false, ticks: {} }), ctx({ plan: null, newsStatus: "unknown", sessions: [], tradesToday: 5, news: { title: "CPI", minutes: 5 } })),
      ...checkGate(input({ stop: 1.2, riskPercent: 3 }), ctx({ bundle: bundleWith([{ kind: "minRR", value: 4, unit: "ratio" }, { kind: "lossStop", value: 1, unit: "count" }]), tradesToday: 5, news: { title: "CPI", minutes: -5 } })), ...checkGate(input(), ctx()),
      ...checkGate(input({ instrument: "XAUUSD", entry: undefined }), ctx({ newsStatus: "loading" })),
    ];
    for (const row of rows) {
      const ru = rowText(companionRu, row, "ru"), en = rowText(companionEn, row, "en");
      expect(ru, row.key).not.toMatch(/^$|[{}]/);
      expect(en, row.key).not.toMatch(/^$|[{}]/);
      expect(en, row.key).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});

describe("texts", () => {
  const leaves = (v: unknown, path = ""): [string, string][] => (typeof v === "string" ? [[path, v]] : Object.entries(v as object).flatMap(([k, x]) => leaves(x, `${path}.${k}`)));
  it("has the same places in both languages and never blames, promises or signals", () => {
    const ru = leaves(companionRu), en = new Map(leaves(companionEn));
    expect(ru.length).toBe(en.size);
    for (const [path, text] of ru) {
      const other = en.get(path) ?? "";
      expect((other.match(/\{\w+\}/g) ?? []).sort(), path).toEqual((text.match(/\{\w+\}/g) ?? []).sort());
      expect(other, path).not.toMatch(/[А-Яа-яЁё]/);
      expect(text, path).not.toMatch(/[A-Za-z]/.test(text.replace(/\{\w+\}/g, "")) ? /./ : /(?!)/);
      expect(text.toLowerCase(), path).not.toMatch(/плохо|стыд|опять|провал|обязан|гарант|покупай|продавай|входи /);
    }
    for (const id of NUDGE_IDS) expect(companionRu.say[id]).toHaveLength(4);
  });
});

describe("the drawing", () => {
  it("draws every character in every colour and mood, decorative unless named", () => {
    for (const skin of COMPANION_SKINS) for (const color of COMPANION_COLOR_IDS) for (const mood of ["idle", "wait", "done", "think", "talk", "sleep", "alert"] as const) {
      const { container } = render(<Companion skin={skin} color={color} mood={mood} wear="crown" />);
      const svg = container.querySelector("svg")!;
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(container.innerHTML).not.toMatch(/NaN|undefined/);
      const used = [...container.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
      expect(used.length).toBeGreaterThan(2);
      for (const id of used) expect(container.querySelector(`[id="${id}"]`), id).toBeTruthy();
      cleanup();
    }
    const { getByRole } = render(<Companion skin="fox" label="Spark" />);
    expect(getByRole("img", { name: "Spark" })).toBeTruthy();
    cleanup();
  });
});

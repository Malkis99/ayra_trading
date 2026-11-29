import { describe, it, expect } from "vitest";
import type { Account, Trade } from "../types";
import { emptyRiskBundle, riskCategory, riskUnit, type RiskKind, type RiskRule } from "./types";
import { assignRisk, assignedRisk, parseRiskBundle, RiskError, saveRiskSystem } from "./model";
import { checkRiskRule } from "./engine";

const now = "2026-11-29T12:00:00Z";
const account: Account = { id: "usd", name: "Main", type: "personal", currency: "USD", platform: "manual", createdAt: now };
const trade = (id: string, extra: Partial<Trade> = {}): Trade => ({ id, accountId: "usd", instrument: "EURUSD", status: "open", result: "breakeven", direction: "long", openedAt: now, createdAt: now, updatedAt: now, emotions: [], mistakes: [], source: "manual", verification: "unverified", schemaVersion: 6, ...extra });
const rule = (kind: RiskKind, value = 1, extra: Partial<RiskRule> = {}): RiskRule => ({ id: kind, kind, category: riskCategory(kind), name: kind, description: "", enabled: true, mode: "automatic", reaction: "warn", value, unit: riskUnit(kind), ...extra });
const run = (r: RiskRule, current: Trade, trades: Trade[] = [], timezone = "UTC") => checkRiskRule(r, { account, trade: current, trades, timezone });

describe("risk builder immutable model", () => {
  it("pins assignments to versions; changes do not rewrite earlier assignments or rules", () => {
    let nextId = 0; const uuid = () => `uuid-${++nextId}`;
    const first = saveRiskSystem(emptyRiskBundle(), null, "System", "", [rule("tradeRisk", 100)], false, now, uuid);
    const id = first.systems[0].id, v1 = first.systems[0].versions[0].id;
    const assigned = assignRisk(first, "usd", v1, now, now, uuid);
    const revised = saveRiskSystem(assigned, id, "Revised", "", [rule("tradeRisk", 50)], true, "2026-11-30T12:00:00Z", uuid);
    expect(assignedRisk(revised, "usd", "2026-12-01T12:00:00Z")!.version.rules[0].value).toBe(100);
    expect(assignedRisk(revised, "usd", "2026-11-28T12:00:00Z")).toBeNull();
    expect(assignedRisk(revised, "other", now)).toBeNull();
    expect(revised.systems[0].versions).toHaveLength(2);
    expect(first.systems[0].versions).toHaveLength(1);
    expect(() => assignRisk(revised, "usd", v1, "2026-11-01T00:00:00Z", now, uuid)).toThrow(RiskError);
  });
  it("preserves unknown fields and refuses future schemas/corrupt data", () => {
    const input = { ...emptyRiskBundle(), future: { keep: true } };
    expect(parseRiskBundle(input).future).toEqual({ keep: true });
    expect(() => parseRiskBundle({ ...input, schemaVersion: 2 })).toThrow("newer");
    expect(() => parseRiskBundle({ ...input, revision: Infinity })).toThrow("invalid");
    expect(() => parseRiskBundle({ ...input, future: "x".repeat(300000) })).toThrow("tooLarge");
  });
  it.each([NaN, Infinity, -1])("rejects invalid financial limit %s", value => {
    expect(() => saveRiskSystem(emptyRiskBundle(), null, "X", "", [rule("tradeRisk", value)], false, now, () => "id")).toThrow("invalid");
  });
});

describe("risk engine: no invented compliance", () => {
  it("does not invent a monetary breach from binary addition, and rejects unsafe magnitudes",()=>{
    const current=trade("current",{riskAmount:.2});
    expect(run(rule("dailyRisk",.3),current,[trade("earlier",{riskAmount:.1,openedAt:"2026-11-29T11:00:00Z"})]).state).toBe("passed");
    expect(run(rule("dailyRisk",.29),current,[trade("earlier",{riskAmount:.1})]).state).toBe("violated");
    expect(run(rule("tradeRisk",1e30),trade("huge",{riskAmount:1e29})).state).toBe("insufficient");
  });
  it("uses saved percent or money, never a start/current balance; zero is valid", () => {
    expect(run(rule("tradeRisk", 1, {unit:"percent"}), trade("t", {riskPercent:.5}))).toMatchObject({state:"passed",actual:.5});
    expect(run(rule("tradeRisk", 100), trade("t", {riskAmount:101}))).toMatchObject({state:"violated",actual:101});
    expect(run(rule("tradeRisk", 0), trade("t", {riskAmount:0}))).toMatchObject({state:"passed",actual:0});
    expect(run(rule("tradeRisk", 1), trade("t", {riskPercent:1}))).toMatchObject({state:"insufficient",reason:"missingRisk"});
    expect(run(rule("tradeRisk", 1), trade("t", {riskAmount:Infinity})).state).toBe("insufficient");
  });
  it("legacy shared plan caps are not account-scoped Builder limits", () => {
    const result = checkRiskRule(rule("tradeRisk", 1, {unit:"percent"}), {account, trade:trade("t",{riskPercent:.75}),trades:[],timezone:"UTC",plan:{date:"2026-11-29",bias:[],levels:[],events:[],checklist:[],createdAt:now,updatedAt:now,limits:{maxRiskPerTrade:{type:"percent",value:.5}}}});
    expect(result).toMatchObject({state:"passed",limit:1});
    expect(result.evidence?.systemLimit).toBe(1);
  });
  it("counts the edited trade once, excludes other accounts/deletions and preserves input", () => {
    const current = trade("t"), rows=[current,trade("other",{accountId:"eur"}),trade("deleted",{deletedAt:now})];
    const before=structuredClone(rows);
    expect(run(rule("dailyTrades",1),current,rows)).toMatchObject({state:"passed",actual:1});
    expect(rows).toEqual(before);
    expect(run(rule("dailyTrades",1),current,[current,current])).toMatchObject({state:"insufficient",reason:"duplicate"});
  });
  it("uses local calendar dates across UTC midnight and DST, with calendar weeks", () => {
    const current=trade("current",{openedAt:"2026-11-02T05:30:00Z",riskAmount:10});
    const before=trade("prior",{openedAt:"2026-11-02T04:30:00Z",riskAmount:10});
    expect(run(rule("dailyTrades",1),current,[before],"America/New_York")).toMatchObject({state:"passed",actual:1});
    expect(run(rule("dailyTrades",1),current,[before],"UTC")).toMatchObject({state:"violated",actual:2});
    expect(run(rule("weeklyRisk",10),current,[before],"America/New_York")).toMatchObject({state:"passed",actual:10});
  });
  it("sums initial planned money risk, not realized PnL or incomparable percentages", () => {
    const current=trade("t",{riskAmount:40,pnlMoney:500});
    const old=trade("old",{riskAmount:70,pnlMoney:-100});
    expect(run(rule("dailyRisk",100),current,[old])).toMatchObject({state:"violated",actual:110});
    expect(run(rule("dailyRisk",100),current,[trade("missing",{riskPercent:1})])).toMatchObject({state:"insufficient"});
    expect(run(rule("dailyRisk",100,{unit:"percent"}),current,[])).toMatchObject({state:"insufficient",reason:"invalid"});
  });
  it("requires prices for planned RR; realized R is not substituted", () => {
    expect(run(rule("minRR",2),trade("t",{entryPrice:100,stopLoss:95,takeProfit:115}))).toMatchObject({state:"passed",actual:3});
    expect(run(rule("minRR",2),trade("t",{rMultiple:3}))).toMatchObject({state:"insufficient",reason:"missingPrices"});
  });
  it("requires recorded session; manual patterns stay pending; disabled/out-of-scope stay NA", () => {
    expect(run(rule("sessions",1,{sessions:["london"]}),trade("t"))).toMatchObject({state:"insufficient",reason:"missingSession"});
    expect(run(rule("sessions",1,{sessions:["london"]}),trade("t",{session:"newyork"})).state).toBe("violated");
    expect(run(rule("custom",1,{mode:"manual"}),trade("t")).state).toBe("pending");
    expect(run(rule("tradeRisk",1,{enabled:false}),trade("t")).state).toBe("na");
    expect(run(rule("instrumentRisk",1,{instrument:"XAUUSD"}),trade("t")).state).toBe("na");
    expect(run(rule("exposure",1),trade("t")).state).toBe("insufficient");
  });
  it("open records need complete closure dates; losses are not automatically stop losses", () => {
    expect(run(rule("openRisk",100),trade("t",{riskAmount:30}),[trade("old",{riskAmount:40,status:"closed"})]).state).toBe("insufficient");
    const loss=trade("loss",{openedAt:"2026-11-29T09:00:00Z",closedAt:"2026-11-29T11:50:00Z",status:"closed",pnlMoney:-20});
    expect(run(rule("pauseAfterSL",30),trade("t"),[loss])).toMatchObject({state:"insufficient"});
    expect(run(rule("pauseAfterSL",30),trade("t"),[{...loss,outcome:"sl"}])).toMatchObject({state:"violated",actual:10});
  });
  it("negative/zero net PnL defines a streak; fees are never deducted twice", () => {
    const loss=trade("loss",{openedAt:"2026-11-29T08:00:00Z",closedAt:"2026-11-29T09:00:00Z",status:"closed",pnlMoney:-10,fees:5});
    const zero=trade("zero",{openedAt:"2026-11-29T10:00:00Z",closedAt:"2026-11-29T11:00:00Z",status:"closed",pnlMoney:0,fees:5});
    expect(run(rule("lossStreak",1),trade("t"),[loss])).toMatchObject({state:"violated",actual:1});
    expect(run(rule("lossStreak",1),trade("t"),[loss,zero])).toMatchObject({state:"passed",actual:0});
    expect(run(rule("drawdown",10),trade("t"),[loss,zero])).toMatchObject({state:"passed",actual:10});
  });
  it("unknown dates/results do not become zero or success", () => {
    expect(run(rule("dailyTrades",3),trade("t"),[trade("bad",{openedAt:"invalid"})]).state).toBe("insufficient");
    expect(run(rule("lossStreak",3),trade("t"),[trade("bad",{status:"closed",closedAt:"2026-11-29T11:00:00Z",pnlMoney:undefined})]).state).toBe("insufficient");
    expect(run(rule("weekdays",1,{weekdays:[1]}),trade("t"),[],"invalid-zone").state).toBe("insufficient");
  });
});

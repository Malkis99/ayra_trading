import { describe,it,expect } from "vitest";
import { dashboardFinance, dashboardProfitFactor, financeBasis, formatFinance } from "./dashboard-finance";
import { dashboardTrades } from "./dashboard";
import { financeAccount as account,financeFixture } from "./__fixtures__/dashboard-finance";
describe("Dashboard 2.1 financial projection",()=>{
 it("retains complete money despite seven missing R and never fabricates R from a current balance",()=>{
  const rows=financeFixture(),before=structuredClone(rows);
  const money=dashboardFinance(rows,[account],"money"),risk=dashboardFinance(rows,[{...account,startBalance:999999}],"R");
  expect(money.result).toBeCloseTo(738.48,8);expect(money.known).toBe(18);expect(money.avgWin).toBe(99.5);expect(money.avgLoss).toBeCloseTo(-32.065,8);
  expect(risk.known).toBe(11);expect(risk.missing).toBe(7);expect(risk.partial).toBe(true);expect(risk.reason).toBe("missing-values");
  expect(risk.points.filter(point=>point.value===null)).toHaveLength(7);expect(rows).toEqual(before);
 });
 it("uses an invariant complete money PF across R/$/%, with an explicit common sample",()=>{
  const rows=financeFixture(),factors=["R","money","percent"].map(unit=>dashboardFinance(rows,[account],unit as "R").factor);
  expect(factors[0]).toEqual(factors[1]);expect(factors[1]).toEqual(factors[2]);expect(factors[0].basis).toBe("money");expect(factors[0].value).toBeCloseTo(995/256.52,8);
 });
 it("calculates simple return against one saved base, not risk percent or a multi-account average",()=>{
  expect(dashboardFinance(financeFixture(),[account],"percent").result).toBeCloseTo(7.3848,8);
  const missing=dashboardFinance(financeFixture(),[{...account,startBalance:undefined}],"percent");expect(missing.result).toBeNull();expect(missing.reason).toBe("percent-base");
  for(const base of [0,-1,Infinity,NaN]) expect(dashboardFinance(financeFixture(),[{...account,startBalance:base}],"percent").result).toBeNull();
 });
 it("does not sum different or unknown currencies; independent R and PF can remain available",()=>{
  const other={...account,id:"eur",currency:"EUR" as const},rows=financeFixture(true);rows[0]={...rows[0],accountId:"eur"};
  expect(dashboardFinance(rows,[account,other],"money").reason).toBe("mixed-currency");expect(dashboardFinance(rows,[account,other],"money").result).toBeNull();
  expect(dashboardFinance(rows,[account,other],"R").known).toBe(18);expect(dashboardProfitFactor(rows,[account,other]).basis).toBe("R");
  expect(dashboardFinance(rows,[account],"money").reason).toBe("missing-currency");
 });
 it("inherits the selection base/currency for calendar subsets and excludes open/deleted rows",()=>{
  const rows=financeFixture();const basis=financeBasis(rows,[account]);
  const pieces=rows.map(row=>dashboardFinance([row],[account],"percent","UTC",basis).result!);
  expect(pieces.reduce((a,b)=>a+b,0)).toBeCloseTo(7.3848,8);
  expect(dashboardFinance([...rows,{...rows[0],id:"open",status:"open"},{...rows[1],id:"deleted",deletedAt:"2026-11-01T00:00:00Z"}],[account],"money").total).toBe(18);
 });
 it("never subtracts fees again or confuses risk percent with account return",()=>{
  const rows=financeFixture().map(trade=>({...trade,fees:25,riskPercent:99,riskAmount:12345}));
  expect(dashboardFinance(rows,[account],"money").result).toBeCloseTo(738.48,8);
  expect(dashboardFinance(rows,[account],"percent").result).toBeCloseTo(7.3848,8);
  expect(dashboardFinance(rows,[account],"R").known).toBe(11);
 });
 it("keeps one denominator across same-currency accounts, rather than adding incompatible returns",()=>{
  const rows=financeFixture(true);rows[1]={...rows[1],accountId:"second"};
  const accounts=[account,{...account,id:"second",startBalance:50000}];
  expect(dashboardFinance(rows,accounts,"money").result).toBeCloseTo(738.48,8);
  expect(dashboardFinance(rows,accounts,"percent").reason).toBe("percent-base");
  const basis=financeBasis(rows,accounts);
  expect(dashboardFinance([rows[0]],accounts,"percent","UTC",basis).result).toBeNull();
 });
 it("uses the profile timezone at closing-date boundaries and an exact partial sample",()=>{
  const row={...financeFixture()[0],closedAt:"2026-09-30T23:30:00Z"};
  const filters={account:"all",period:"currentMonth",verified:false,instrument:""};
  expect(dashboardTrades([row],filters,new Date("2026-10-01T12:00:00Z"),"UTC")).toHaveLength(0);
  const selected=dashboardTrades([row],filters,new Date("2026-10-01T12:00:00Z"),"Asia/Tbilisi");
  expect(selected).toHaveLength(1);expect(dashboardFinance(selected,[account],"money","Asia/Tbilisi").points.at(-1)?.date).toBe("2026-10-01");
 });
 it("uses closing-period chronology, never future observations, with explicit gaps in partial curves",()=>{
  const rows=financeFixture();const selected=dashboardTrades(rows,{account:"all",period:"currentMonth",verified:false,instrument:""},new Date("2026-10-15T13:00:00Z"),"UTC");
  expect(selected).toHaveLength(15);expect(dashboardFinance(selected,[account],"R").missing).toBe(4);
  const gaps=dashboardFinance([rows[0],{...rows[1],rMultiple:undefined},rows[2]],[account],"R").points;
  expect(gaps[2].value).toBeNull();expect(gaps[3].gap).toBe(true);expect(gaps[3].value).toBe(3.25);
 });
 it("distinguishes no losses, zero-only, actual PF=0, missing values and unsafe arithmetic",()=>{
  const rows=financeFixture();expect(dashboardProfitFactor(rows.slice(0,10),[account]).state).toBe("no-losses");
  expect(dashboardProfitFactor([{...rows[0],pnlMoney:0}],[account]).state).toBe("zero-only");
  expect(dashboardProfitFactor(rows.slice(10),[account]).value).toBe(0);
  expect(dashboardFinance([{...rows[0],pnlMoney:Infinity}],[account],"money").result).toBeNull();
  expect(dashboardFinance([{...rows[0],pnlMoney:1e308},{...rows[1],pnlMoney:1e308}],[account],"money").reason).toBe("invalid-values");
  expect(formatFinance(NaN,"percent",null,"en")).toBe("—");
 });
});

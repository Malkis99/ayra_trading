import { beforeEach, expect, it } from "vitest";
import { auditProp as A,auditSecond as B,auditEuro as C,auditTrades,auditOtherTrades,auditPhaseAccount,AUDIT_NOW } from "./__fixtures__/dashboard-audit";
import { dashboardCapital } from "./dashboard-capital";
import { dashboardFinance, financeBasis,formatFinance } from "./dashboard-finance";
import { dashboardTrades,dashboardOutcomes,executionEvidence } from "./dashboard";
import { calculateCalendarMonth } from "./stats";
import { LocalStorageJournalRepository,migrateJournalData } from "./repository";
import { encodeEntry,decodeRow } from "./cloud/records";

const select=(rows=auditTrades(),account="all",period="all",instrument="",tz="UTC")=>dashboardTrades(rows,{account,period,instrument,verified:false},new Date(AUDIT_NOW),tz);
beforeEach(()=>localStorage.clear());
it("manually reconciles 50K prop: net 1000, 2%, PF 13/3, averages and partial R without double fees",()=>{
  const rows=select(),before=structuredClone(rows),money=dashboardFinance(rows,[A],"money"),percent=dashboardFinance(rows,[A],"percent"),risk=dashboardFinance(rows,[A],"R");
  expect(money.result).toBe(1000);expect(percent.result).toBeCloseTo(2,12);expect(percent.points.at(-1)?.value).toBe(percent.result);
  expect(money.factor.value).toBeCloseTo(13/3,12);expect(percent.factor).toEqual(money.factor);expect(risk.factor).toEqual(money.factor);
  expect(money.avgWin).toBeCloseTo(1300/3,10);expect(money.avgLoss).toBe(-150);expect(money.avgWin!/Math.abs(money.avgLoss!)).toBeCloseTo(26/9,10);
  expect(percent.avgWin).toBeCloseTo(1300/3/50000*100,10);expect(percent.avgLoss).toBeCloseTo(-.3,10);
  expect(risk.result).toBe(2);expect(risk.known).toBe(4);expect(risk.missing).toBe(2);expect(risk.points.filter(p=>p.value===null)).toHaveLength(2);
  expect(rows).toEqual(before);expect(rows.reduce((sum,row)=>sum+(row.fees??0),0)).toBe(35);
});
it("preserves the confirmed prop-rule base without a duplicate balance or any current-balance fallback",()=>{
  const account={...A,startBalance:undefined};
  expect(dashboardCapital(account,auditTrades())).toMatchObject({capital:50000,capitalSource:"prop"});
  expect(dashboardFinance(auditTrades(),[account],"percent").result).toBeCloseTo(2);
  for(const value of [0,-1,NaN,Infinity]) expect(dashboardCapital({...account,startBalance:value},auditTrades())).toMatchObject({capital:null,capitalIssue:"invalid"});
  expect(dashboardCapital({...A,startBalance:25000},auditTrades()).capitalIssue).toBe("conflict");
  expect(dashboardCapital({...account,propRules:null},auditTrades()).capitalIssue).toBe("missing");
  expect(dashboardCapital({...account,propRules:{...A.propRules!,startedAt:"2026-11-20T00:00:00Z"}},auditTrades()).capitalIssue).toBe("phase");
});
it("uses the archived base only for its own phase; mixed resets and gaps cannot produce a return",()=>{
  const account=auditPhaseAccount(),rows=auditTrades(),before=structuredClone(account);
  expect(dashboardFinance(rows.slice(0,4),[account],"percent")).toMatchObject({result:.8,basis:{capital:50000,capitalSource:"archive"}});
  expect(dashboardFinance(rows.slice(4),[account],"percent").result).toBeCloseTo(.6,12);
  expect(dashboardFinance(rows,[account],"percent")).toMatchObject({result:null,basis:{capitalIssue:"multiple-phases"}});
  const crossed={...rows[4],openedAt:"2026-11-14T23:00:00Z"};expect(dashboardCapital(account,[crossed]).capitalIssue).toBe("phase");
  const overlap={...account,propRules:{...account.propRules!,phaseHistory:[{...account.propRules!.phaseHistory![0],endedAt:"2026-12-01T00:00:00Z"}]}};expect(dashboardCapital(overlap,[rows[4]]).capitalIssue).toBe("phase");
  expect(dashboardFinance(rows,[account],"money").result).toBe(1000);expect(account).toEqual(before);
});
it("supports $/R independently, never sums account percentages or currencies, and validates non-ISO account units",()=>{
  const rows=[...auditTrades(),...auditOtherTrades()];
  const same=rows.filter(row=>row.accountId!==C.id);
  expect(dashboardFinance(same,[A,B],"money").result).toBe(500);expect(dashboardFinance(same,[A,B],"percent").basis.capitalIssue).toBe("multiple-accounts");
  expect(dashboardFinance(rows,[A,B,C],"money").reason).toBe("mixed-currency");expect(dashboardFinance(rows,[A,B,C],"percent").reason).toBe("mixed-currency");
  expect(dashboardFinance(rows,[A,B,C],"R").result).toBe(2);expect(dashboardFinance(rows,[A,B,C],"R").factor.value).toBeNull();
  const tokenUnit={...A,currency:"USDT" as const};expect(formatFinance(1000,"money","USDT","en")).toBe("+1,000.00 USDT");expect(dashboardFinance(auditTrades(),[tokenUnit],"percent").result).toBeCloseTo(2);
  expect(financeBasis([], [A],A.id).capital).toBe(50000);
});
it("applies A/B/All, 30d/7d/All and Search to every source; open, deleted and future records do not contribute",()=>{
  const rows=[...auditTrades(),...auditOtherTrades()],base=rows[0];
  const noisy=[...rows,{...base,id:"open",status:"open" as const,pnlMoney:99999},{...base,id:"deleted",deletedAt:AUDIT_NOW},{...base,id:"future",closedAt:"2026-12-01T12:00:00Z"}];
  expect(select(noisy,A.id)).toHaveLength(6);expect(select(noisy,A.id,"30d")).toHaveLength(6);
  for(const [account,period,instrument,cash,pct,count,score,win] of [[A.id,"all","",1000,2,6,60,.5],[B.id,"all","",-500,-2,1,50,0],[A.id,"7d","",-100,-.2,1,null,0],[A.id,"all","EUR",400,.8,4,47,.5],[A.id,"all","XAU",600,1.2,2,100,.5]] as const){
    const selected=select(noisy,account,period,instrument);expect(selected).toHaveLength(count);expect(dashboardFinance(selected,[A,B,C],"money").result).toBe(cash);expect(dashboardFinance(selected,[A,B,C],"percent").result).toBeCloseTo(pct,12);expect(executionEvidence(selected).avgScore).toBe(score);expect(dashboardOutcomes(selected).winRate).toBe(win);
  }
  expect(select(noisy,A.id,"all","NOTHERE")).toHaveLength(0);
});
it("reconciles daily/weekly/monthly calendar totals and closing timezones against the same inherited basis",()=>{
  const rows=select(),basis=financeBasis(rows,[A]),nov=calculateCalendarMonth(2026,10,rows,[A],{timeZone:"UTC"}),oct=calculateCalendarMonth(2026,9,rows,[A],{timeZone:"UTC"});
  expect(nov.totalTradesCount).toBe(5);expect(oct.totalTradesCount).toBe(1);
  for(const unit of ["money","R","percent"] as const){
    const pieces=nov.days.flatMap(day=>day.trades);const projected=dashboardFinance(pieces,[A],unit,"UTC",basis);
    expect(projected.result).toBeCloseTo(unit==="money" ? 500 : unit==="R" ? -.5:1,10);
    const known=nov.days.flatMap(day=>{const v=dashboardFinance(day.trades,[A],unit,"UTC",basis).result;return v===null ? []:[v];});expect(known.reduce((a,b)=>a+b,0)).toBeCloseTo(projected.result!,10);
  }
  expect(nov.days.find(day=>day.dateStr==="2026-11-02")?.tradesCount).toBe(2);expect(nov.days.find(day=>day.dateStr==="2026-11-03")?.tradesCount).toBe(0);
  const boundary={...rows[0],closedAt:"2026-10-31T23:30:00Z"};expect(calculateCalendarMonth(2026,10,[boundary],[A],{timeZone:"Asia/Tbilisi"}).totalTradesCount).toBe(1);expect(boundary.closedAt).toBe("2026-10-31T23:30:00Z");
});
it("separates outcomes, saved scores, applicable checks and missing values without manufacturing breakeven or scores",()=>{
  const rows=auditTrades();expect(dashboardOutcomes(rows)).toMatchObject({wins:3,losses:2,breakeven:1,unknown:0,winRate:.5});
  expect(executionEvidence(rows)).toMatchObject({rated:4,avgScore:60,passed:2,assessed:3,compliancePercent:67});
  expect(dashboardOutcomes([{...rows[0],result:undefined as never}])).toMatchObject({unknown:1,breakeven:0,winRate:null});
  for(const result of ["win","loss"] as const)expect(dashboardOutcomes([{...rows[0],result}]).winRate).toBe(result==="win" ? 1:0);
  expect(dashboardOutcomes([]).winRate).toBeNull();expect(executionEvidence([{...rows[0],processScore:Infinity},{...rows[1],processScore:-1}]).avgScore).toBeNull();
});
it("preserves base, prop history and unknown fields through local storage and cloud JSON roundtrips",()=>{
  const account={...auditPhaseAccount(),futureMetadata:{keep:true}},repo=new LocalStorageJournalRepository("audit-finance",null);repo.saveAccount(account);
  const saved=repo.getAccounts()[0];expect(saved).toMatchObject({...account,updatedAt:expect.any(String)});
  // The repository stamps saves with the current clock; encode with that same clock.
  const encoded=encodeEntry({table:"journal_accounts",id:saved.id,record:{...saved}},null);expect(encoded.ok).toBe(true);
  if(!encoded.ok)throw Error("Expected local test record");
  const decoded=decodeRow("journal_accounts",{...encoded.row,updated_at:saved.updatedAt!});expect(decoded.ok).toBe(true);if(!decoded.ok)throw Error("Expected test decode");
  const migrated=migrateJournalData({accounts:[decoded.entry.record],trades:auditTrades()});expect(migrated.accounts[0]).toMatchObject({...account,updatedAt:saved.updatedAt});
});
it("keeps all numeric projections, curves and calendar subgroups on the same filtered denominator",()=>{
  const rows=[...auditTrades(),...auditOtherTrades()];
  // Independent manual controls: account, period, search, $, R, %, November $, November R, November %, PF, avg win $, avg loss $.
  const cases=[
    [A.id,"30d","",1000,2,2,500,-.5,1,13/3,1300/3,-150],
    [A.id,"all","EUR",400,2,.8,-100,-.5,-.2,3,300,-200],
    [A.id,"all","XAU",600,null,1.2,600,null,1.2,7,700,-100],
    [A.id,"7d","",-100,null,-.2,-100,null,-.2,0,null,-100],
    [B.id,"all","",-500,-1,-2,-500,-1,-2,0,null,-500],
  ] as const;
  for(const [account,period,instrument,money,risk,percent,monthMoney,monthRisk,monthPercent,pf,avgWin,avgLoss] of cases){
    const selected=select(rows,account,period,instrument),basis=financeBasis(selected,[A,B,C]);
    const month=calculateCalendarMonth(2026,10,selected,[A,B,C],{timeZone:"UTC"}),monthRows=month.days.flatMap(day=>day.trades);
    for(const [unit,expected,monthExpected] of [["money",money,monthMoney],["R",risk,monthRisk],["percent",percent,monthPercent]] as const){
      const view=dashboardFinance(selected,[A,B,C],unit,"UTC",basis),calendar=dashboardFinance(monthRows,[A,B,C],unit,"UTC",basis);
      if(expected===null)expect(view.result).toBeNull();else{expect(view.result).toBeCloseTo(expected,10);expect(view.points.filter(p=>p.value!==null).at(-1)?.value).toBeCloseTo(expected,10);}
      if(monthExpected===null)expect(calendar.result).toBeNull();else expect(calendar.result).toBeCloseTo(monthExpected,10);
      expect(view.factor.value).toBeCloseTo(pf,10);
      if(unit!=="R"){
        const multiplier=unit==="money" ? 1:100/basis.capital!;
        if(avgWin===null)expect(view.avgWin).toBeNull();else expect(view.avgWin).toBeCloseTo(avgWin*multiplier,10);
        expect(view.avgLoss).toBeCloseTo(avgLoss*multiplier,10);
      }
    }
  }
});
it("never renders an infinite payoff for finite but incompatible numeric magnitudes",()=>{
 const row=auditTrades()[0],view=dashboardFinance([{...row,pnlMoney:1e308},{...row,id:"tiny-loss",pnlMoney:-1e-308}],[A],"money");
 expect(view.payoffRatio).toBeNull();expect(view.factor.value).toBeNull();expect(view.avgWin).toBe(1e308);expect(view.avgLoss).toBe(-1e-308);
});

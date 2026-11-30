import type { Account, Trade } from "./types";

export type CapitalIssue = "missing" | "invalid" | "conflict" | "phase" | "multiple-phases" | "multiple-accounts";
export interface DashboardCapital {
  capital: number | null;
  capitalIssue?: CapitalIssue;
  capitalSource?: "account" | "prop" | "archive";
  periodStart?: string;
  periodEnd?: string;
}
const positive=(value:unknown):value is number=>typeof value==="number" && Number.isFinite(value) && value>0;
const unavailable=(capitalIssue:CapitalIssue):DashboardCapital=>({capital:null,capitalIssue});
const present=(value:unknown)=>value!==null && value!==undefined;

/** Saved data only: no current balance, defaults, conversions or writes to historical records. */
export function dashboardCapital(account:Account|undefined, trades:Trade[]):DashboardCapital {
  if(!account) return unavailable("missing");
  const rules=account.type==="prop" ? account.propRules : null;
  const current=():DashboardCapital=>{
    if(present(account.startBalance)) {
      if(!positive(account.startBalance)) return unavailable("invalid");
      if(positive(rules?.initialBalance) && account.startBalance!==rules.initialBalance) return unavailable("conflict");
      return {capital:account.startBalance,capitalSource:"account"};
    }
    if(!present(rules?.initialBalance)) return unavailable("missing");
    if(!positive(rules?.initialBalance)) return unavailable("invalid");
    return {capital:rules.initialBalance,capitalSource:"prop"};
  };
  if(rules?.phaseHistory?.length) {
    const archived=rules.phaseHistory.map(phase=>({start:Date.parse(phase.startedAt),end:Date.parse(phase.endedAt),capital:phase.initialBalance,capitalSource:"archive" as const,periodStart:phase.startedAt,periodEnd:phase.endedAt}));
    const activeStart=Date.parse(rules.startedAt);
    if(!Number.isFinite(activeStart) || archived.some(phase=>!Number.isFinite(phase.start)||!Number.isFinite(phase.end)||phase.start>=phase.end||!positive(phase.capital))) return unavailable("phase");
    const phases=[...archived,{start:activeStart,end:Infinity,...current(),periodStart:rules.startedAt,periodEnd:undefined}];
    const matched=new Set<number>();
    for(const trade of trades) {
      const open=Date.parse(trade.openedAt),close=Date.parse(trade.closedAt||trade.openedAt||trade.createdAt);
      const candidates=phases.flatMap((phase,index)=>Number.isFinite(open)&&Number.isFinite(close)&&open>=phase.start&&close>=open&&close<phase.end ? [index]:[]);
      if(candidates.length!==1) return unavailable("phase");
      matched.add(candidates[0]);
    }
    if(matched.size>1) return unavailable("multiple-phases");
    const phase=phases[matched.size ? [...matched][0] : phases.length-1];
    return {capital:phase.capital,capitalSource:phase.capitalSource,periodStart:phase.periodStart,periodEnd:phase.periodEnd,...("capitalIssue" in phase ? {capitalIssue:phase.capitalIssue}: {})};
  }
  const result=current();
  // A prop-rule base alone proves a phase, not an arbitrary preceding lifetime.
  if(result.capitalSource==="prop" && trades.length) {
    const start=Date.parse(rules!.startedAt);
    if(!Number.isFinite(start) || trades.some(trade=>Date.parse(trade.openedAt)<start || !Number.isFinite(Date.parse(trade.openedAt)))) return unavailable("phase");
    return {...result,periodStart:rules!.startedAt};
  }
  return result;
}

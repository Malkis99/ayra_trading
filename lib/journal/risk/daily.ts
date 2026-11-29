import { dayKeyInZone } from "@/lib/day-key";
import { assignedRisk,parseRiskBundle,RiskError } from "./model";
import type { RiskBundle,RiskDay,RiskRule } from "./types";
export const dailyKind=(rule:RiskRule)=>rule.enabled&&rule.mode==="automatic"&&["tradeRisk","dailyRisk","dailyTrades","minRR"].includes(rule.kind);
export const stricterValue=(rule:RiskRule,value:number)=>rule.kind==="minRR"?Math.max(rule.value!,value):Math.min(rule.value!,value);
export function latestRiskDay(bundle:RiskBundle,accountId:string,date:string){
 return (bundle.days??[]).filter(day=>day.accountId===accountId&&day.date===date).sort((a,b)=>b.sequence-a.sequence)[0]??null;
}
/** A calendar view never falls forward to today's system when showing a past date. */
export function planRiskSelection(bundle:RiskBundle,accountId:string,date:string,timezone:string,now:string){
 const saved=latestRiskDay(bundle,accountId,date);
 if(saved){const assignment=bundle.assignments.find(row=>row.id===saved.assignmentId)!,version=bundle.systems.flatMap(row=>row.versions).find(row=>row.id===saved.versionId)!;return{assignment,version,saved};}
 const today=dayKeyInZone(new Date(now),timezone);
 const assignment=bundle.assignments.filter(row=>row.accountId===accountId&&dayKeyInZone(new Date(row.effectiveAt),timezone)<=date&&(date!==today||Date.parse(row.effectiveAt)<=Date.parse(now))).sort((a,b)=>Date.parse(b.effectiveAt)-Date.parse(a.effectiveAt)||b.sequence-a.sequence)[0];
 const selected=assignment?assignedRisk(bundle,accountId,assignment.effectiveAt):null;
 return selected?{...selected,saved:null}:null;
}
export function dayForEntry(bundle:RiskBundle,accountId:string,openedAt:string){
 const selected=assignedRisk(bundle,accountId,openedAt);if(!selected)return undefined;
 return (bundle.days??[]).filter(day=>day.accountId===accountId&&day.versionId===selected.version.id&&day.assignmentId===selected.assignment.id&&Date.parse(day.effectiveAt)<=Date.parse(openedAt)&&dayKeyInZone(new Date(openedAt),day.timezone)===day.date).sort((a,b)=>Date.parse(b.effectiveAt)-Date.parse(a.effectiveAt)||b.sequence-a.sequence)[0];
}
export function saveRiskDay(bundle:RiskBundle,input:Pick<RiskDay,"accountId"|"date"|"timezone"|"currency"|"assignmentId"|"versionId"|"overrides"|"copiedFrom">,now:string,uuid:()=>string):RiskBundle{
 const date=String(input.date),timezone=String(input.timezone);
 if(!Number.isFinite(Date.parse(now))||date<dayKeyInZone(new Date(now),timezone))throw new RiskError("historical");
 const record:RiskDay={...input,id:uuid(),effectiveAt:now,sequence:(bundle.days??[]).reduce((max,row)=>Math.max(max,row.sequence),0)+1} as RiskDay;
 const selected=planRiskSelection(bundle,record.accountId,date,timezone,now);
 // Rebinding to a newly assigned system is explicit and applies only to later entries.
 const current=assignedRisk(bundle,record.accountId,now);
 if(!selected||!((selected.assignment.id===record.assignmentId&&selected.version.id===record.versionId)||(current?.assignment.id===record.assignmentId&&current.version.id===record.versionId)))throw new RiskError("conflict");
 if(date===dayKeyInZone(new Date(now),timezone)&&current?.assignment.id!==record.assignmentId)throw new RiskError("conflict");
 const assignment=bundle.assignments.find(row=>row.id===record.assignmentId)!;
 record.effectiveAt=new Date(Math.max(Date.parse(now),Date.parse(assignment.effectiveAt))).toISOString();
 return parseRiskBundle({...bundle,days:[...(bundle.days??[]),record]});
}

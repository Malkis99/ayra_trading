import { parseRiskBundle, RiskError } from "./model";
import { canonicalRisk } from "./records";
import type { RiskBundle } from "./types";
/** Explicit additive import. Never deletes or silently replaces history, including unknown fields. */
export function mergeRiskImport(current:RiskBundle,raw:unknown,accountIds:string[],tradeIds:string[]):RiskBundle {
 const incoming=parseRiskBundle(raw);
 if(incoming.assignments.some(row=>!accountIds.includes(row.accountId))||(incoming.days??[]).some(row=>!accountIds.includes(row.accountId))||incoming.receipts.some(row=>!tradeIds.includes(row.tradeId)))throw new RiskError("missing");
 const merge=<T extends {id:string}>(left:T[],right:T[]):T[]=>{
  const result=structuredClone(left);
  for(const item of right){const old=result.find(row=>row.id===item.id);if(old&&canonicalRisk(old)!==canonicalRisk(item))throw new RiskError("conflict");if(!old)result.push(structuredClone(item));}return result;
 };
 const systems=structuredClone(current.systems);
 for(const system of incoming.systems){
  const index=systems.findIndex(row=>row.id===system.id);
  if(index<0)systems.push(system);else{
   const {versions:left,...header}=systems[index],{versions:right,...incomingHeader}=system;
   if(canonicalRisk(header)!==canonicalRisk(incomingHeader))throw new RiskError("conflict");
   systems[index]={...systems[index],versions:merge(left,right).sort((a,b)=>a.number-b.number)};
  }
 }
 const {revision:_revision,systems:_systems,assignments:_assignments,receipts:_receipts,days:_days,...metadata}=incoming;
 for(const [key,value]of Object.entries(metadata))if(key in current&&canonicalRisk(current[key])!==canonicalRisk(value))throw new RiskError("conflict");
 const days=merge(current.days??[],incoming.days??[]);
 return parseRiskBundle({...metadata,...current,systems,assignments:merge(current.assignments,incoming.assignments),receipts:merge(current.receipts,incoming.receipts),...(days.length?{days}: {})});
}
export function downloadRisk(data:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
 const link=document.createElement("a");link.href=url;link.download="ayra-personal-risk.json";link.click();URL.revokeObjectURL(url);
}

import type {JournalSnapshot,TradingPlan,WeekPlan} from './types';
import {isPlanRecord} from './plan-validation';
export type PlanBackup={app:'ayra';kind:'planBackup';version:1;exportedAt:string;plans:TradingPlan[];weekPlans:WeekPlan[]};
export function planBackup(snapshot:Pick<JournalSnapshot,'plans'|'weekPlans'>,now=new Date()):PlanBackup {
 return {app:'ayra',kind:'planBackup',version:1,exportedAt:now.toISOString(),plans:structuredClone(snapshot.plans),weekPlans:structuredClone(snapshot.weekPlans)};
}
export function parsePlanBackup(raw:unknown):PlanBackup {
 if(!raw||typeof raw!=='object')throw Error('Invalid backup');
 const b=raw as PlanBackup;
 if(b.app!=='ayra'||b.kind!=='planBackup'||b.version!==1||!Array.isArray(b.plans)||!Array.isArray(b.weekPlans)||!Number.isFinite(Date.parse(b.exportedAt)))throw Error('Unsupported backup');
 const inspect=(value:unknown):void=>{if(!value||typeof value!=='object')return;for(const [k,v]of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(k))throw Error('Unsafe key');inspect(v);}};
 inspect(b);
 for(const [kind,rows]of [['day',b.plans],['week',b.weekPlans]]as const){const keys=new Set<string>();for(const r of rows){if(!isPlanRecord(r,kind))throw Error('Invalid record');const key='date'in r?r.date:r.weekStartDate;if(keys.has(key))throw Error('Duplicate date');keys.add(key);}}
 return structuredClone(b);
}
export type PlanRestoreRow={kind:'day'|'week';key:string;status:'new'|'same'|'conflict'|'tombstone'};
const canonical=(v:unknown):string=>JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
export function previewPlanRestore(current:Pick<JournalSnapshot,'plans'|'weekPlans'>,backup:PlanBackup):PlanRestoreRow[] {
 return ([['day',backup.plans,current.plans],['week',backup.weekPlans,current.weekPlans]]as const).flatMap(([kind,rows,existing])=>rows.map(r=>{
  const key='date'in r?r.date:r.weekStartDate,old=existing.find(v=>('date'in v?v.date:v.weekStartDate)===key);
  return {kind,key,status:r.deletedAt||old?.deletedAt?'tombstone':!old?'new':canonical(old)===canonical(r)?'same':'conflict'};
 }));
}
/** Additive restore never replaces an existing key, revives a tombstone or invokes reward hooks. */
export function additionsForRestore(current:Pick<JournalSnapshot,'plans'|'weekPlans'>,backup:PlanBackup) {
 const preview=previewPlanRestore(current,parsePlanBackup(backup));
 return {plans:backup.plans.filter(p=>preview.some(row=>row.kind==='day'&&row.key===p.date&&row.status==='new')),
 weekPlans:backup.weekPlans.filter(p=>preview.some(row=>row.kind==='week'&&row.key===p.weekStartDate&&row.status==='new'))};
}

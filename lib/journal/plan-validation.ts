import type {TradingPlan,WeekPlan} from './types';
import type {PlanRecord} from './plan-persistence';
import {weekPlanValidation} from './week-plan';
export function validPlanDate(value:unknown):value is string {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const at=Date.parse(value+'T12:00:00Z');return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===value;
}
export function planValidation(record:PlanRecord):string[] {
 const errors:string[]=[];
 if('date'in record){
  if(!validPlanDate(record.date))errors.push('date');
  if(!Array.isArray(record.bias)||!Array.isArray(record.levels)||!Array.isArray(record.events)||!Array.isArray(record.checklist))errors.push('structure');
  const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
  if(Array.isArray(record.bias)&&record.bias.some(v=>!obj(v)||typeof v.instrument!=='string'||v.direction!==undefined&&!['bullish','bearish','neutral'].includes(String(v.direction))))errors.push('bias');
  if(Array.isArray(record.levels)&&record.levels.some(v=>!obj(v)||v.price!==undefined&&(typeof v.price!=='number'||!Number.isFinite(v.price)||v.price<=0)))errors.push('levels');
  if(Array.isArray(record.events)&&record.events.some(v=>!obj(v)||v.text!==undefined&&typeof v.text!=='string'||v.time!==undefined&&typeof v.time!=='string'))errors.push('events');
  if(Array.isArray(record.checklist)&&record.checklist.some(v=>!obj(v)||typeof v.done!=='boolean'||v.text!==undefined&&typeof v.text!=='string'||v.key!==undefined&&typeof v.key!=='string'))errors.push('checklist');
  if(record.review&&(!obj(record.review)||!Number.isInteger(record.review.rating)||record.review.rating<0||record.review.rating>5||!['yes','partly','no'].includes(record.review.followedPlan)||!Array.isArray(record.review.emotions)||record.review.emotions.some(v=>typeof v!=='string')))errors.push('review');
  const l=record.limits;
  if(l&&!obj(l))errors.push('limits');
  if(l){for(const key of ['maxRiskPerTrade','maxDailyLoss']as const){const cap=l[key];if(cap&&(!obj(cap)||!['r','percent'].includes(String(cap.type))||typeof cap.value!=='number'||!Number.isFinite(cap.value)||cap.value<0||cap.type==='percent'&&cap.value>100))errors.push(key);}
   if(l.maxTrades!==undefined&&(typeof l.maxTrades!=='number'||!Number.isInteger(l.maxTrades)||l.maxTrades<0))errors.push('maxTrades');}
 }else{if(!validPlanDate(record.weekStartDate)||new Date(record.weekStartDate+'T12:00Z').getUTCDay()!==1)errors.push('weekStartDate');if(!Array.isArray(record.goals)||record.goals.some(item=>typeof item!=='string'))errors.push('goals');errors.push(...weekPlanValidation(record as WeekPlan));}
 for(const key of ['createdAt','updatedAt']as const)if(typeof record[key]!=='string'||!Number.isFinite(Date.parse(record[key]!)))errors.push(key);
 return errors;
}
export function isPlanRecord(value:unknown,kind:'day'|'week'):value is TradingPlan|WeekPlan {
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const r=value as PlanRecord;
 if(kind==='day'&&!('date'in r)||kind==='week'&&!('weekStartDate'in r))return false;
 return planValidation(r).length===0;
}

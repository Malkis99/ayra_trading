import {DAY_STATUSES,type PlanLimits,type RiskLimit,type TradingPlan,type WeekPlan} from './types';
import type {PlanRecord} from './plan-persistence';
import {validWeekStart,weekPlanValidation} from './week-plan';
import {capProblem,countProblem,type LimitProblem} from './limit-problems';
import {parseCivilDateTime} from '@/lib/date-time-input';
export type {LimitProblem} from './limit-problems';
/** A plan date: a civil date of the picker's contract, 0001-01-01 … 9999-12-31 (lib/date-time-input.ts). */
export function validPlanDate(value:unknown):value is string {
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&parseCivilDateTime(value)!==null;
}
// Strict checks only: a damaged value is never converted (no String(), no truthiness), so arrays and objects cannot
// pass as strings and an object with a broken toString cannot throw. Same model as the week plan (week-plan.ts).
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const optionalText=(v:unknown)=>v===undefined||typeof v==='string';
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
/**
 * An ISO instant as the app writes it (toISOString; stored forms with seconds, fractions or a ±hh:mm offset are kept):
 * a real calendar day and time. A non-string, an empty string or a date alone is not a completion or answer time.
 */
const INSTANT=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const optionalInstant=(v:unknown)=>v===undefined||typeof v==='string'&&INSTANT.test(v)&&validPlanDate(v.slice(0,10))&&Number.isFinite(Date.parse(v));
const DIRECTIONS:readonly unknown[]=['bullish','bearish','neutral'];
const FOLLOWED:readonly unknown[]=['yes','partly','no'];
const STATUSES:readonly unknown[]=DAY_STATUSES;
/** A cap the limits form can render: exact unit and a finite number. Its range is checked separately. */
const capShape=(v:unknown):v is RiskLimit=>v===undefined||obj(v)&&(v.type==='r'||v.type==='percent')&&finite(v.value);
/** Limits the form can render. A wrong shape opens the record protected (code `limits`), never rewritten. */
const limitsShape=(l:unknown):l is PlanLimits|undefined=>l===undefined||obj(l)&&capShape(l.maxRiskPerTrade)&&capShape(l.maxDailyLoss)&&(l.maxTrades===undefined||finite(l.maxTrades));
/**
 * Which well-formed daily limit is out of range, per field, so the form can say what to fix. Empty for a valid plan
 * and for a malformed shape (that record is shown protected instead of being edited).
 */
export function dayLimitProblems(plan:TradingPlan):Partial<Record<'maxRiskPerTrade'|'maxDailyLoss'|'maxTrades',LimitProblem>> {
 const l:unknown=plan.limits;if(l===undefined||!limitsShape(l))return {};
 const out:Partial<Record<'maxRiskPerTrade'|'maxDailyLoss'|'maxTrades',LimitProblem>>={};
 const risk=capProblem(l.maxRiskPerTrade),loss=capProblem(l.maxDailyLoss),trades=countProblem(l.maxTrades);
 if(risk)out.maxRiskPerTrade=risk;if(loss)out.maxDailyLoss=loss;if(trades)out.maxTrades=trades;
 return out;
}
/**
 * Error codes. Shape codes (date, structure, bias, levels, events, checklist, review, day, limits; week: weekStartDate,
 * goals, weekSections) make the record unreadable: the editor shows the protected message and never saves it.
 * Range codes (maxRiskPerTrade, maxDailyLoss, maxTrades; week: weekLimits) keep it editable; it is not saved until fixed.
 */
export function planValidation(record:PlanRecord):string[] {
 const errors:string[]=[];
 if('date'in record){
  const r=record as unknown as Record<string,unknown>;
  if(!validPlanDate(record.date))errors.push('date');
  if(!Array.isArray(r.bias)||!Array.isArray(r.levels)||!Array.isArray(r.events)||!Array.isArray(r.checklist)
   ||!optionalText(r.note)||!optionalText(r.planRevision)||!optionalText(r.prepConfirmedAt)||!optionalText(r.firstSavedAt))errors.push('structure');
  if(Array.isArray(r.bias)&&r.bias.some(v=>!obj(v)||typeof v.instrument!=='string'||v.direction!==undefined&&!DIRECTIONS.includes(v.direction)||!optionalText(v.note)))errors.push('bias');
  if(Array.isArray(r.levels)&&r.levels.some(v=>!obj(v)||v.price!==undefined&&(!finite(v.price)||v.price<=0)||!optionalText(v.instrument)||!optionalText(v.label)))errors.push('levels');
  if(Array.isArray(r.events)&&r.events.some(v=>!obj(v)||!optionalText(v.text)||!optionalText(v.time)))errors.push('events');
  if(Array.isArray(r.checklist)&&r.checklist.some(v=>!obj(v)||typeof v.done!=='boolean'||!optionalText(v.text)||!optionalText(v.key)||!optionalText(v.id)||v.daily!==undefined&&v.daily!==true))errors.push('checklist');
  const review=r.review;
  if(review!==undefined&&(!obj(review)||!Number.isInteger(review.rating)||(review.rating as number)<0||(review.rating as number)>5||!FOLLOWED.includes(review.followedPlan)
   ||!Array.isArray(review.emotions)||review.emotions.some(v=>typeof v!=='string')||!optionalText(review.whatWorked)||!optionalText(review.whatToImprove)||!optionalText(review.lesson)
   ||!optionalInstant(review.followedPlanConfirmedAt)||!optionalInstant(review.completedAt)))errors.push('review');
  const day=r.day;
  if(day!==undefined&&(!obj(day)||!STATUSES.includes(day.status)||day.changedAt===undefined||!optionalInstant(day.changedAt)||!optionalText(day.focus)||!optionalInstant(day.openCheckedAt)
   ||day.setups!==undefined&&(!Array.isArray(day.setups)||day.setups.some(v=>typeof v!=='string'))))errors.push('day');
  if(!limitsShape(r.limits))errors.push('limits');
  else errors.push(...Object.keys(dayLimitProblems(record)));
 }else{if(!validWeekStart(record.weekStartDate))errors.push('weekStartDate');if(!Array.isArray(record.goals)||record.goals.some(item=>typeof item!=='string'))errors.push('goals');errors.push(...weekPlanValidation(record as WeekPlan));}
 for(const key of ['createdAt','updatedAt']as const)if(typeof record[key]!=='string'||!Number.isFinite(Date.parse(record[key]!)))errors.push(key);
 return errors;
}
const SHAPE_CODES={day:['structure','bias','levels','events','checklist','review','day','limits'],week:['weekStartDate','goals','weekSections']};
/**
 * The record cannot be shown or edited: every screen shows the protected message (or nothing of it) and never saves it.
 * Range problems (limits out of range) are not shape errors: the editor shows them field by field.
 */
export function planShapeBroken(record:PlanRecord):boolean {
 const shape=SHAPE_CODES['date'in record?'day':'week'];
 return planValidation(record).some(code=>shape.includes(code));
}
export function isPlanRecord(value:unknown,kind:'day'|'week'):value is TradingPlan|WeekPlan {
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const r=value as PlanRecord;
 if(kind==='day'&&!('date'in r)||kind==='week'&&!('weekStartDate'in r))return false;
 return planValidation(r).length===0;
}

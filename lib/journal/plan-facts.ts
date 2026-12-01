import type { Trade, TradingPlan, WeekPlan } from './types';
import { dayKeyInZone, addDaysToKey } from '@/lib/day-key';
import { executionEvidence } from './dashboard';

export const PLAN_FACTS_VERSION = '1.0' as const;
export type Evidence = 'confirmed' | 'self_reported' | 'unknown' | 'not_applicable';
export type FactContext = { owner: string; accounts: 'all' | string[]; from: string; to: string; timezone: string; asOf: string };
export type PlanFact<T> = {
  value: T | null; evidence: Evidence; reason: string | null; sourceIds: string[]; sourceVersions: Record<string,string>;
  scope: { owner: string; accounts: 'all' | string[]; plan: 'shared' }; period: { from: string; to: string }; timezone: string;
  methodology: typeof PLAN_FACTS_VERSION; coverage: { assessed: number; total: number };
};
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const validInstant = (value?: string) => value && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const named = (value?: string) => typeof value === 'string' && value.trim().length > 0;
export const instrumentIdentity = (value: string) => value.trim().toUpperCase();

/** Open-date facts describe recorded activity, not broker verification or the close-date financial projection. */
export function planTrades(trades: Trade[], context: FactContext): Trade[] {
  const now = validInstant(context.asOf);
  if (now === null) return [];
  return trades.filter(trade => {
    const at = validInstant(trade?.openedAt);
    if (!trade || trade.deletedAt || at === null || at > now || context.accounts !== 'all' && !context.accounts.includes(trade.accountId)) return false;
    const day = dayKeyInZone(new Date(at), context.timezone);
    return day >= context.from && day <= context.to;
  });
}
export function planDayFactsV1(plan: TradingPlan | null, trades: Trade[], context: FactContext) {
  const rows = planTrades(trades, context), live = plan && !plan.deletedAt ? plan : null;
  const sources = [...(live ? [{id:`plan:${live.date}`,version:`${live.updatedAt ?? ''}|${live.planRevision ?? ''}`}] : []), ...rows.map(t=>({id:`trade:${t.id}`,version:t.updatedAt ?? ''}))];
  const fact = <T,>(value: T | null, evidence: Evidence, reason: string | null = null, assessed = rows.length, total = rows.length): PlanFact<T> => ({
    value,evidence,reason,sourceIds:sources.map(s=>s.id),sourceVersions:Object.fromEntries(sources.map(s=>[s.id,s.version])),
    scope:{owner:context.owner,accounts:context.accounts,plan:'shared'},period:{from:context.from,to:context.to},timezone:context.timezone,
    methodology:PLAN_FACTS_VERSION,coverage:{assessed,total},
  });
  const first = rows.length ? Math.min(...rows.map(t=>Date.parse(t.openedAt))) : null;
  const rawSavedAt = validInstant(live?.firstSavedAt);
  const savedAt = rawSavedAt !== null && rawSavedAt <= Date.parse(context.asOf) ? rawSavedAt : null;
  const cap = live?.limits?.maxTrades, validCap = finite(cap) && Number.isInteger(cap) && cap >= 0;
  const structureValid = !!live && Array.isArray(live.bias) && Array.isArray(live.levels) && Array.isArray(live.events) && Array.isArray(live.checklist);
  const checklist = Array.isArray(live?.checklist) ? live.checklist.filter(item => item && typeof item.done === "boolean") : [];
  const bias = (Array.isArray(live?.bias) ? live.bias : []).filter(item=>item && named(item.instrument) && ['bullish','bearish','neutral'].includes(item.direction ?? ''));
  const actual = [...new Set(rows.map(t=>instrumentIdentity(t.instrument)).filter(Boolean))];
  const covered = actual.filter(symbol=>bias.some(item=>instrumentIdentity(item.instrument)===symbol));
  const checks = executionEvidence(rows);
  const review = live?.review;
  const completed = !!validInstant(review?.completedAt) && Date.parse(review!.completedAt!) <= Date.parse(context.asOf);
  const answerAt = validInstant(review?.followedPlanConfirmedAt);
  const explicitAnswer = answerAt !== null && answerAt <= Date.parse(context.asOf);
  const reviewFilled = review ? {
    rating: Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5,
    selfAssessment: explicitAnswer, emotions: Array.isArray(review.emotions) && review.emotions.length > 0,
    worked:named(review.whatWorked), improve:named(review.whatToImprove), lesson:named(review.lesson),
  } : null;
  return {
    exists:fact(!!live,'confirmed'),
    firstSavedAt:fact(live?.firstSavedAt ?? null,savedAt===null?'unknown':'confirmed',savedAt===null?'missing_first_save':null),
    savedBeforeFirstTrade:fact(first!==null && savedAt!==null?savedAt<=first:null,first===null?'not_applicable':savedAt===null?'unknown':'confirmed',first===null?'no_recorded_trades':savedAt===null?'missing_first_save':null),
    sections:fact(structureValid?{bias:bias.length,levels:live!.levels.filter(item=>item&&finite(item.price)&&item.price>0).length,events:live!.events.filter(item=>item&&named(item.text)).length}:null,structureValid?'self_reported':'unknown',live?'malformed_plan_sections':'no_plan'),
    preparationConfirmed:fact(validInstant(live?.prepConfirmedAt) !== null ? dayKeyInZone(new Date(live!.prepConfirmedAt!),context.timezone)===live!.date && Date.parse(live!.prepConfirmedAt!)<=Date.parse(context.asOf) : false,'self_reported'),
    checklist:fact(structureValid?{done:checklist.filter(item=>item.done===true).length,total:checklist.length}:null,structureValid?'self_reported':'unknown',live?'malformed_plan_sections':'no_plan'),
    trades:fact(rows.length,'confirmed'),
    maxTrades:fact(validCap?cap!:null,validCap?'self_reported':'unknown',validCap?null:'missing_or_invalid_limit'),
    latestCountComparison:fact(validCap ? rows.length>cap!?'exceeded':'within':null,validCap?'confirmed':'unknown',validCap?'compared_with_current_plan':'missing_or_invalid_limit'),
    historicalLimitCompliance:fact<never>(null,rows.length?'unknown':'not_applicable',rows.length?'no_pre_entry_plan_version':'no_recorded_trades'),
    riskCompliance:fact<never>(null,rows.length?'unknown':'not_applicable',rows.length?'no_comparable_pre_entry_risk_evidence':'no_recorded_trades'),
    biasCoverage:fact(actual.length&&live?{covered:covered.length,total:actual.length}:null,!actual.length?'not_applicable':live?'confirmed':'unknown',!actual.length?'no_recorded_trades':live?'instrument_coverage_only':'no_plan',covered.length,actual.length),
    ruleChecks:fact({passed:checks.passed,assessed:checks.assessed},checks.assessed?'self_reported':'unknown',checks.assessed?null:'no_assessed_rules',checks.assessed,rows.reduce((n,t)=>n+Object.keys(t.ruleChecks??{}).length,0)),
    processScore:fact(checks.avgScore,checks.rated?'self_reported':'unknown',checks.rated?null:'no_saved_scores',checks.rated,rows.length),
    reviewCompleted:fact(completed,'confirmed',completed?'complete_button_recorded':'not_completed'),
    reviewCompleteness:fact(reviewFilled,'self_reported',review?'fields_only_not_quality':'no_review'),
    selfAssessment:fact(explicitAnswer ? review!.followedPlan : null,explicitAnswer?'self_reported':'unknown',explicitAnswer?null:'no_explicit_self_assessment'),
    noTaggedViolations:fact(rows.filter(t=>!t.mistakes?.length&&!Object.values(t.ruleChecks??{}).includes('failed')).length,'self_reported','absence_of_tags_is_not_proof'),
  };
}

export function planPeriodFacts(plans: TradingPlan[], trades: Trade[], context: FactContext) {
  const rows = planTrades(trades,context), days = new Set(rows.map(t=>dayKeyInZone(new Date(t.openedAt),context.timezone)));
  const live = plans.filter(p=>p && !p.deletedAt && p.date>=context.from && p.date<=context.to && p.date<=dayKeyInZone(new Date(context.asOf),context.timezone));
  live.forEach(p=>days.add(p.date));
  const daily = [...days].sort().map(date=>({date,facts:planDayFactsV1(live.find(p=>p.date===date)??null,rows,{...context,from:date,to:date})}));
  return {context,methodology:PLAN_FACTS_VERSION,daily,recordedDays:daily.length,plannedDays:live.length,
    confirmedPreparationDays:daily.filter(d=>d.facts.preparationConfirmed.value).length,
    completedReviewDays:daily.filter(d=>d.facts.reviewCompleted.value).length,
    unknownHistoricalDays:daily.filter(d=>d.facts.historicalLimitCompliance.evidence==='unknown').length};
}
export function weekPlanFacts(week: WeekPlan, plans: TradingPlan[], trades: Trade[], context: FactContext) {
  return {...planPeriodFacts(plans,trades,{...context,from:week.weekStartDate,to:addDaysToKey(week.weekStartDate,6)}),
    goals:(week.goals??[]).filter(named).length,focusFilled:named(week.focus),summaryFilled:named(week.summary),goalAchievement:'unknown' as const};
}

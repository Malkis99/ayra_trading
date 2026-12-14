import { describe,it,expect } from 'vitest';
import {planDayFactsV1,planPeriodFacts,weekPlanFacts, type FactContext} from './plan-facts';
import {calculateJournalStats} from '@/lib/stats';
import type {Trade,TradingPlan} from './types';
const context:FactContext={owner:'account:A',accounts:'all',from:'2026-12-01',to:'2026-12-01',timezone:'America/New_York',asOf:'2026-12-02T03:00:00Z'};
const plan:TradingPlan={date:'2026-12-01',bias:[{instrument:'eurusd',direction:'neutral'}],levels:[],events:[],checklist:[],limits:{maxTrades:0},firstSavedAt:'2026-12-01T10:00:00Z',createdAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T10:00:00Z'};
const trade:Trade={id:'t',accountId:'a',instrument:'EURUSD',direction:'long',status:'closed',result:'loss',openedAt:'2026-12-02T02:00:00Z',createdAt:'2026-12-02T02:00:00Z',updatedAt:'2026-12-02T02:00:00Z',mistakes:[],emotions:[],source:'manual',verification:'unverified',schemaVersion:6};
describe('unified plan evidence',()=>{
 it('uses opened profile day, not UTC prefix, and excludes future/deleted/invalid records',()=>{
  const f=planDayFactsV1(plan,[trade,{...trade,id:'future',openedAt:'2026-12-02T04:00:00Z'},{...trade,id:'bad',openedAt:'bad'},{...trade,id:'gone',deletedAt:'2026-12-02T02:30:00Z'}],context);
  expect(f.trades.value).toBe(1);expect(f.trades.sourceIds).toContain('trade:t');expect(f.trades.sourceVersions['trade:t']).toBe(trade.updatedAt);expect(f.trades.scope.owner).toBe('account:A');expect(f.trades.timezone).toBe(context.timezone);
 });
 it('0 maxTrades is valid intent; no trading is not a failure',()=>{
  expect(planDayFactsV1(plan,[],context).latestCountComparison.value).toBe('within');expect(planDayFactsV1(plan,[],context).riskCompliance.evidence).toBe('not_applicable');
  expect(planDayFactsV1(plan,[trade],context).latestCountComparison.value).toBe('exceeded');
 });
 it('never claims historical risk compliance from SL, money, percent or profit',()=>{
  for(const result of ['win','loss','breakeven'] as const){const f=planDayFactsV1(plan,[{...trade,result,stopLoss:1,riskAmount:100,riskPercent:1,pnlMoney:0}],context);expect(f.riskCompliance.value).toBeNull();expect(f.historicalLimitCompliance.evidence).toBe('unknown');}
 });
 it('does not infer explicit yes from the Review default or equate completion with quality',()=>{
  const p={...plan,review:{rating:0,followedPlan:'yes' as const,emotions:[],completedAt:context.asOf}};
  const f=planDayFactsV1(p,[trade],context);expect(f.reviewCompleted.value).toBe(true);expect(f.selfAssessment.value).toBeNull();expect(f.reviewCompleteness.value?.rating).toBe(false);
  expect(planDayFactsV1({...p,review:{...p.review,followedPlanConfirmedAt:context.asOf}},[trade],context).selfAssessment.evidence).toBe('self_reported');
 });
 it('instrument coverage measures declared instruments, never direction quality',()=>{
  expect(planDayFactsV1(plan,[trade,{...trade,id:'x',instrument:'XAUUSD'}],context).biasCoverage.value).toEqual({covered:1,total:2});
 });
 it('unassessed rules and scores stay unknown; saved zero remains zero',()=>{
  expect(planDayFactsV1(plan,[trade],context).ruleChecks.evidence).toBe('unknown');
  const rated={...trade,processScore:0,ruleChecks:{r:'failed' as const,na:'na' as const}};
  const f=planDayFactsV1(plan,[rated],context);expect(f.processScore.value).toBe(0);expect(f.ruleChecks.value).toEqual({passed:0,assessed:1});
  expect(calculateJournalStats([trade],30,new Date(context.asOf)).planCompliancePercent).toBeNull();expect(calculateJournalStats([rated],30,new Date(context.asOf)).averageProcessScore).toBe(0);
 });
 it('account filtering does not invent account-specific limits',()=>{
  const f=planDayFactsV1(plan,[trade],{...context,accounts:['b']});expect(f.trades.value).toBe(0);expect(f.maxTrades.scope.plan).toBe('shared');
 });
 it.each(['2026-03-08T06:30:00Z','2026-03-08T07:30:00Z','2026-11-01T05:30:00Z','2026-11-01T06:30:00Z'])('handles DST instant %s by day key',at=>{
  const date=at.slice(0,10);expect(planDayFactsV1(null,[{...trade,openedAt:at}],{...context,from:date,to:date,asOf:at}).trades.value).toBe(1);
 });
 it('malformed legacy arrays never become successful preparation and do not crash read-only projections',()=>{
  const broken={...plan,bias:null,levels:null,events:null,checklist:null} as unknown as TradingPlan;
  const f=planDayFactsV1(broken,[trade],context);expect(f.sections.value).toBeNull();expect(f.sections.evidence).toBe('unknown');expect(f.checklist.value).toBeNull();
 });
 it('aggregates only recorded days, keeps weekly goals unverified and never mutates history',()=>{
  const before=JSON.stringify([plan,trade]);const period=planPeriodFacts([plan],[trade],context);expect(period).toMatchObject({plannedDays:1,recordedDays:1,unknownHistoricalDays:1});
  expect(weekPlanFacts({weekStartDate:'2026-11-30',goals:['goal'],createdAt:plan.createdAt,updatedAt:plan.updatedAt},[plan],[trade],context).goalAchievement).toBe('unknown');expect(JSON.stringify([plan,trade])).toBe(before);
 });
 it('a week that does not fit the supported range is invalid_context, never a RangeError (PLAN-SAFETY FIX-02)',()=>{
  const week=(weekStartDate:string)=>weekPlanFacts({weekStartDate,goals:[],createdAt:plan.createdAt,updatedAt:plan.updatedAt},[plan],[trade],context);
  // plan dates start at 0001-01-01 (the civil-date contract of the picker and the facts): 0000-01-03 is no week start
  for(const start of ['9999-12-27','9999-12-28','9999-12-31','2026-11-31','2026-12-01','0000-01-01','0000-01-03','nonsense'])expect(week(start).status).toBe('invalid_context');
  expect(week('9999-12-20').status).toBe('ready');expect(week('9999-12-20').context).toMatchObject({from:'9999-12-20',to:'9999-12-26'});
  expect(week('0001-01-01').status).toBe('ready');expect(week('2026-11-30').context).toMatchObject({from:'2026-11-30',to:'2026-12-06'});
 });
});

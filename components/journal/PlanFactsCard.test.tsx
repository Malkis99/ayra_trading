import React from 'react';
import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,render,screen,within} from '@testing-library/react';
import {PlanFactsCard} from './PlanFactsCard';
import {planPeriodFacts} from '@/lib/journal/plan-facts';
import {ru} from '@/lib/i18n/dictionaries/ru';
import {en} from '@/lib/i18n/dictionaries/en';
import type {TradingPlan} from '@/lib/journal/types';

afterEach(cleanup);
const plan:TradingPlan={date:'2026-12-01',bias:[],levels:[],events:[],checklist:[],limits:{maxTrades:0},createdAt:'2026-12-01T08:00:00Z',firstSavedAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T08:00:00Z'};
const context={owner:'guest',accounts:'all' as const,from:plan.date,to:plan.date,timezone:'UTC',asOf:'2026-12-01T12:00:00Z'};
describe('Plan-only facts presentation',()=>{
 it.each([ru,en])('keeps facts, unknown evidence and source versions intact',dict=>{
  const data=planPeriodFacts([plan],[],context),before=JSON.stringify(data);
  render(<PlanFactsCard data={data} dict={dict}/>);
  const metrics=screen.getByText(dict.journal.planIdentity.plannedDays).closest('dl')!;
  expect(within(metrics).getByText('1 / 1')).toBeTruthy();
  for(const label of [dict.journal.planIdentity.confirmedPreparation,dict.journal.planIdentity.reviewCompleted,dict.journal.planIdentity.unknownHistory]) {
   expect(screen.getByText(label).nextElementSibling?.textContent).toBe('0');
  }
  expect(screen.getByText(dict.journal.planIdentity.riskUnknown)).toBeTruthy();
  expect(screen.getByText(dict.journal.planIdentity.unknown)).toBeTruthy();
  expect(screen.getByText('0 / 0')).toBeTruthy();
  expect(screen.getByText('plan:2026-12-01')).toBeTruthy();
  expect(screen.getByText('plan:2026-12-01').nextElementSibling?.textContent).toBe(data.daily[0].facts.savedBeforeFirstTrade.sourceVersions['plan:2026-12-01']);
  const methodology=screen.getByText(dict.journal.planIdentity.methodology).closest('details')!;
  expect(methodology.open).toBe(false);
  expect(methodology.textContent).toContain(dict.journal.planIdentity.definition);
  expect(methodology.textContent).toContain(dict.journal.planIdentity.coverage);
  expect(JSON.stringify(data)).toBe(before);
 });
 it('keeps the empty period distinct from recorded days',()=>{
  render(<PlanFactsCard data={planPeriodFacts([],[],context)} dict={en}/>);
  expect(screen.getByText('0 / 0')).toBeTruthy();
  expect(screen.getByText(en.journal.planIdentity.empty)).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
 });
});

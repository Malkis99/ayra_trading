import React from 'react';
import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {PlanFactsCard} from './PlanFactsCard';
import {planPeriodFacts} from '@/lib/journal/plan-facts';
import {timeZoneOffsetsLabel} from '@/lib/timezones';
import {ru} from '@/lib/i18n/dictionaries/ru';
import {en} from '@/lib/i18n/dictionaries/en';
import type {TradingPlan} from '@/lib/journal/types';

// PERF-05: the plan's period showed the raw IANA id of the profile's zone ("Asia/Tbilisi") in the RU and EN interface.
// It now shows the zone's UTC offset on the period's days, with the localised name on hover; the stored id is unchanged.
afterEach(cleanup);
const plan=(date:string):TradingPlan=>({date,bias:[],levels:[],events:[],checklist:[],limits:{maxTrades:0},createdAt:`${date}T08:00:00Z`,firstSavedAt:`${date}T08:00:00Z`,updatedAt:`${date}T08:00:00Z`});
const facts=(timezone:string,from:string,to:string,dates:string[]=[to])=>planPeriodFacts(dates.map(plan),[],{owner:'guest',accounts:'all',from,to,timezone,asOf:`${to}T12:00:00Z`});

describe('timeZoneOffsetsLabel',()=>{
 it('one offset where the zone has no clock change; UTC stays UTC',()=>{
  expect(timeZoneOffsetsLabel('Asia/Tbilisi',['2026-01-15','2026-07-15'])).toBe('UTC+4');
  expect(timeZoneOffsetsLabel('Asia/Kolkata',['2026-07-15'])).toBe('UTC+5:30');
  expect(timeZoneOffsetsLabel('UTC',['2026-07-15'])).toBe('UTC');
 });
 it('both offsets when the days fall on both sides of a clock change (DST)',()=>{
  // New York: 2026-03-08 spring forward, 2026-11-01 fall back
  expect(timeZoneOffsetsLabel('America/New_York',['2026-03-07'])).toBe('UTC−5');
  expect(timeZoneOffsetsLabel('America/New_York',['2026-03-09'])).toBe('UTC−4');
  expect(timeZoneOffsetsLabel('America/New_York',['2026-03-07','2026-03-09'])).toBe('UTC−5 / UTC−4');
  expect(timeZoneOffsetsLabel('America/New_York',['2026-10-31','2026-11-02'])).toBe('UTC−5 / UTC−4');
  // London: 2026-03-29 and 2026-10-25
  expect(timeZoneOffsetsLabel('Europe/London',['2026-03-28','2026-03-30'])).toBe('UTC+0 / UTC+1');
 });
 it('without days: the offset of now',()=>{
  expect(timeZoneOffsetsLabel('Asia/Tbilisi',[])).toBe('UTC+4');
 });
});

describe('plan period zone (Plan, Dashboard, Profile)',()=>{
 for(const [lang,dict] of [['ru',ru],['en',en]] as const) for(const [zone,label] of [['UTC','UTC'],['Asia/Tbilisi','UTC+4'],['America/New_York','UTC−5']] as const) {
  it(`${lang} ${zone}: the offset, never the IANA id; the localised name on hover`,()=>{
   render(<PlanFactsCard data={facts(zone,'2026-12-01','2026-12-01')} dict={dict} lang={lang}/>);
   const shown=screen.getByTestId('plan-zone');
   expect(shown.textContent).toBe(label);
   expect(screen.getByTestId('plan-progress').textContent).not.toMatch(/Asia\/|America\/|Tbilisi|New_York/);
   if(lang==='ru'&&zone!=='UTC') expect(shown.getAttribute('title')).toMatch(/[А-Яа-я]/);
   if(lang==='en') expect(shown.getAttribute('title')??'').not.toMatch(/[А-Яа-я]/);
  });
 }
 it('a week across the New York clock change shows both offsets; "all time" uses the days with records',()=>{
  render(<PlanFactsCard data={facts('America/New_York','2026-10-26','2026-11-01')} dict={en} lang="en"/>);
  expect(screen.getByTestId('plan-zone').textContent).toBe('UTC−5 / UTC−4');
  cleanup();
  render(<PlanFactsCard data={facts('America/New_York','0001-01-01','2026-12-01',['2026-12-01'])} dict={en} lang="en"/>);
  expect(screen.getByTestId('plan-zone').textContent).toBe('UTC−5');
 });
});

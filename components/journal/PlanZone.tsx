import React from 'react';
import type {planPeriodFacts} from '@/lib/journal/plan-facts';
import {timeZoneLabel, timeZoneOffsetsLabel} from '@/lib/timezones';

/**
 * The time zone the plan days are counted in (the profile's), as its UTC offset on the period's days — "UTC+4", or
 * "UTC−5 / UTC−4" across a clock change — with the localised name on hover. Never the raw IANA id (only stored).
 */
export function PlanZone({data, lang}:{data:ReturnType<typeof planPeriodFacts>; lang:string}) {
  const {timezone, from, to} = data.context;
  // "0001-01-01" stands for "all time": only the days with records then
  const days = [...data.daily.map(d => d.date), ...(from >= '1970-01-01' ? [from] : []), to];
  return <span data-testid="plan-zone" title={timeZoneLabel(timezone, lang)}>{timeZoneOffsetsLabel(timezone, days)}</span>;
}

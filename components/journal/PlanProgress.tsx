'use client';
import React from 'react';
import {PlanFactsCard} from './PlanFactsCard';
import {PlanZone} from './PlanZone';
import {useJournal} from '@/lib/journal/context';
import {useGame} from '@/lib/game-context';
import {useApp} from '@/lib/context';
import {AppStorage} from '@/lib/storage';
import {addDaysToKey,dayKeyInZone} from '@/lib/day-key';
import {planPeriodFacts} from '@/lib/journal/plan-facts';

/** Shared read-only projection. No write, reward, timer or server producer is triggered by rendering. */
export function PlanProgress({from, to, accounts='all', days=30, variant='default'}: {from?:string;to?:string;accounts?:'all'|string[];days?:number;variant?:'default'|'plan'}) {
  const {plans=[],trades=[]}=useJournal(),{gameState}=useGame(),{dict,lang}=useApp();
  const t=dict.journal.planIdentity, timezone=gameState.profile?.timezone||'UTC',today=dayKeyInZone(new Date(),timezone);
  const data=planPeriodFacts(plans,trades,{owner:AppStorage.getActiveSpaceId(),accounts,from:from??addDaysToKey(today,-days+1),to:to??today,timezone,asOf:new Date().toISOString()});
  if(variant==='plan')return <PlanFactsCard data={data} dict={dict} lang={lang}/>;
  return <section className="min-w-0 rounded-2xl border border-line bg-s1 p-4 space-y-3" data-testid="plan-progress" aria-label={t.title}>
    <header><h3 className="text-sm font-semibold text-tx">{t.title}</h3><p className="text-xs text-mu">{data.context.from} — {data.context.to} · <PlanZone data={data} lang={lang}/> · {accounts==='all'?t.shared:t.filtered}</p></header>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
      <div><dt className="text-mu">{t.plannedDays}</dt><dd className="font-semibold tabular-nums">{data.plannedDays} / {data.recordedDays}</dd></div>
      <div><dt className="text-mu">{t.confirmedPreparation}</dt><dd className="font-semibold tabular-nums">{data.confirmedPreparationDays}</dd></div>
      <div><dt className="text-mu">{t.reviewCompleted}</dt><dd className="font-semibold tabular-nums">{data.completedReviewDays}</dd></div>
      <div><dt className="text-mu">{t.unknownHistory}</dt><dd className="font-semibold tabular-nums">{data.unknownHistoricalDays}</dd></div>
    </dl>
    <p className="text-xs text-mu">{t.definition}</p>
    <details><summary className="cursor-pointer text-xs text-vi focus-visible:ring-2 focus-visible:ring-vi rounded">{t.details}</summary>
      <p className="my-2 text-xs text-mu">{t.coverage} · {t.localSource} · v{data.methodology}</p>
      {!data.daily.length ? <p className="text-xs text-mu">{t.empty}</p> : <ul className="divide-y divide-line">{data.daily.map(({date,facts})=><li key={date} className="py-2 space-y-1 text-xs">
        <a className="text-vi underline" href={`/journal?tab=plan&date=${date}`}>{date}</a>
        <p>{dict.journal.planWorkspace.firstSave}: {facts.firstSavedAt.value ?? '—'} · {facts.savedBeforeFirstTrade.value === null ? t.unknown : facts.savedBeforeFirstTrade.value ? dict.journal.planWorkspace.yes : dict.journal.planWorkspace.no}</p>
        <p>{dict.journal.tradingPlan.biasTitle}: {facts.sections.value?.bias ?? '—'} · {dict.journal.tradingPlan.levelsTitle}: {facts.sections.value?.levels ?? '—'} · {dict.journal.tradingPlan.eventsTitle}: {facts.sections.value?.events ?? '—'}</p>
        <p>{t.trades}: {facts.trades.value} / {facts.maxTrades.value??'—'} · {t.currentLimit} · {t.checklist}: {facts.checklist.value?`${facts.checklist.value.done}/${facts.checklist.value.total}`:'—'}</p>
        <p>{t.assessedRules}: {facts.ruleChecks.value?.passed??0}/{facts.ruleChecks.value?.assessed??0} · {t.biasCoverage}: {facts.biasCoverage.value?`${facts.biasCoverage.value.covered}/${facts.biasCoverage.value.total}`:'—'}</p>
        <p>{t.selfAssessment}: {facts.selfAssessment.value?dict.journal.tradingPlan[facts.selfAssessment.value==='yes'?'followedYes':facts.selfAssessment.value==='partly'?'followedPartly':'followedNo']:t.unknown} · {t.reviewFields}: {facts.reviewCompleteness.value?`${Object.values(facts.reviewCompleteness.value).filter(Boolean).length}/6`:'—'}</p>
        <p className="text-mu">{t.riskUnknown}</p>
        <details><summary className="cursor-pointer text-mu">{t.provenance}</summary><p className="break-all text-mu">{facts.savedBeforeFirstTrade.sourceIds.join(', ')||'—'}</p><p className="break-all text-mu">{Object.entries(facts.savedBeforeFirstTrade.sourceVersions).map(([id,v])=>`${id}: ${v}`).join('; ')}</p></details>
      </li>)}</ul>}
    </details>
  </section>;
}

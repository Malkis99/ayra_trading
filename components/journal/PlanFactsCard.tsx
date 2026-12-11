import React from 'react';
import type {Dictionary} from '@/lib/i18n/types';
import type {planPeriodFacts} from '@/lib/journal/plan-facts';
import styles from './PlanPresentation.module.css';
import {formatPlanDate,formatPlanRange} from '@/lib/journal/plan-date-format';
import {PlanZone} from './PlanZone';

/** Plan-only presentation of the shared facts; no persistence or additional calculations. */
export function PlanFactsCard({data,dict,lang='en'}:{data:ReturnType<typeof planPeriodFacts>;dict:Dictionary;lang?:string}) {
 const t=dict.journal.planIdentity,p=dict.journal.tradingPlan,w=dict.journal.planWorkspace,c=dict.journal.planPresentation;
 const metrics=[
  [t.plannedDays,`${data.plannedDays} / ${data.recordedDays}`],
  [c.preparation,data.confirmedPreparationDays],
  [c.review,data.completedReviewDays],
  [c.unknownHistory,data.unknownHistoricalDays],
 ] as const;
 return <section className={styles.panel} data-testid="plan-progress" aria-label={t.title}>
  <header><h3 className={styles.title}>{c.factsTitle}</h3><div className={styles.metadata}>
   <span>{formatPlanRange(data.context.from,data.context.to,lang)}</span><PlanZone data={data} lang={lang}/>
   <span>{data.context.accounts==='all'?t.shared:t.filtered}</span>
  </div></header>
  <dl className={styles.metrics}>{metrics.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  <details className={styles.disclosure}><summary>{t.details}</summary>
   {!data.daily.length?<p className={styles.help}>{t.empty}</p>:<ul className={styles.days}>{data.daily.map(({date,facts})=><li key={date} className={styles.day}>
    <a href={`/journal?tab=plan&date=${date}`}>{formatPlanDate(date,lang)}</a>
    <dl className={styles.facts}>
     <div><dt>{w.firstSave}</dt><dd>{facts.firstSavedAt.value??'—'} · {facts.savedBeforeFirstTrade.value===null?t.unknown:facts.savedBeforeFirstTrade.value?w.yes:w.no}</dd></div>
     <div><dt>{p.biasTitle} · {p.levelsTitle} · {p.eventsTitle}</dt><dd>{facts.sections.value?.bias??'—'} · {facts.sections.value?.levels??'—'} · {facts.sections.value?.events??'—'}</dd></div>
     <div><dt>{t.trades}</dt><dd>{facts.trades.value} / {facts.maxTrades.value??'—'}</dd><dd className={styles.secondary}>{t.currentLimit}</dd></div>
     <div><dt>{t.checklist}</dt><dd>{facts.checklist.value?`${facts.checklist.value.done}/${facts.checklist.value.total}`:'—'}</dd></div>
     <div><dt>{t.assessedRules}</dt><dd>{facts.ruleChecks.value?.passed??0}/{facts.ruleChecks.value?.assessed??0}</dd></div>
     <div><dt>{t.biasCoverage}</dt><dd>{facts.biasCoverage.value?`${facts.biasCoverage.value.covered}/${facts.biasCoverage.value.total}`:'—'}</dd></div>
     <div><dt>{t.selfAssessment}</dt><dd>{facts.selfAssessment.value?p[facts.selfAssessment.value==='yes'?'followedYes':facts.selfAssessment.value==='partly'?'followedPartly':'followedNo']:t.unknown}</dd></div>
     <div><dt>{t.reviewFields}</dt><dd>{facts.reviewCompleteness.value?`${Object.values(facts.reviewCompleteness.value).filter(Boolean).length}/6`:'—'}</dd></div>
    </dl>
    <p className={styles.secondary}>{t.riskUnknown}</p>
    <details className={styles.sources}><summary>{t.provenance}</summary>
     <dl>{facts.savedBeforeFirstTrade.sourceIds.length?facts.savedBeforeFirstTrade.sourceIds.map(id=><div key={id}><dt>{id}</dt><dd>{facts.savedBeforeFirstTrade.sourceVersions[id]??'—'}</dd></div>):<div><dt>—</dt><dd>—</dd></div>}</dl>
    </details>
   </li>)}</ul>}
  </details>
  <details className={styles.disclosure}><summary>{t.methodology}</summary>
   <p className={styles.help}>{t.definition}</p><p className={styles.help}>{t.coverage}</p>
   <p className={styles.secondary}>{t.localSource} · v{data.methodology}</p>
  </details>
 </section>;
}

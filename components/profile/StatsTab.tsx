"use client";

import presentation from "./ProfilePresentation.module.css";
import React from "react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { useAuth } from "@/lib/auth/auth-context";
import { formatString } from "@/lib/i18n";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import { profileJournalEvidence, type ProfileJournalPeriod } from "@/lib/journal/profile-evidence";
import { useEvidenceSource } from "@/lib/journal/use-evidence-source";
import { StatisticsActivity } from "./StatisticsActivity";

import { ProfileProgress } from "./ProfileProgress";

const action = "inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-xs text-vi hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";
const section = "min-w-0 space-y-2 rounded-xl border border-line bg-s1/70 p-3";

export function StatsTab({ period = "30d", onPeriodChange }: { period?: ProfileJournalPeriod; onPeriodChange?: (period: ProfileJournalPeriod) => void }) {
  const { dict, lang } = useApp(), t = dict.profile.statisticsV2, j = dict.profile.journalEvidence;
  const { isLoaded } = useGame(), { isSpaceReady } = useAuth();
  const { snapshot, readiness, timezone } = useEvidenceSource();
  const asOf = new Date().toISOString();
  const { evidence, statistics: s } = profileJournalEvidence(snapshot, readiness, period, timezone, asOf);
  if (!isLoaded || !isSpaceReady) return <p role="status" className="p-3 text-sm text-mu">{j.loading}</p>;
  const coverage = (known: number) => formatString(j.coverage,{known,total:s?.closedCount??0});
  const cards = s ? [
    {id:"closed",label:j.closed,value:String(s.closedCount),hint:null},
    {id:"r",label:j.result,value:formatFinance(s.r.result,"R",null,lang),hint:s.closedCount>0 && s.r.known<s.closedCount ? coverage(s.r.known):null},
    {id:"winrate",label:j.winRate,value:s.outcomes.winRate===null?"—":`${Math.round(s.outcomes.winRate*100)}%`,hint:s.outcomes.unknown?coverage(s.closedCount-s.outcomes.unknown):null},
    {id:"opened",label:t.openings,value:String(s.openedCount),hint:null},
  ] : [];
  return <div className="min-w-0 space-y-3" data-testid="statistics-v2">
    <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><h1 className="text-sm font-semibold">{t.title}</h1><Link href="/journal?tab=reports" className={buttonClasses("secondary", "sm")}>{j.reports} →</Link>
      <div role="group" aria-label={j.period} className="flex w-full flex-wrap gap-1 rounded-lg bg-s2/40 p-1">{(["7d","30d","90d","all"] as const).map(value => <button key={value} type="button" aria-pressed={period===value} onClick={() => onPeriodChange?.(value)} className={`${action} flex-1 ${period===value?"bg-pri text-white":"text-mu"}`}>{dict.profile.statsTab.periodSelector[value==="all"?"all":value==="7d"?"d7":value==="90d"?"d90":"d30"]}</button>)}</div>
      <p className="py-1 text-xs text-mu">{j.allAccounts} · {t.calendar}</p>
    </header>
    <div className="space-y-3" data-testid="profile-journal" data-state={evidence.status} data-period={period}>
      {!s ? <p role="status" className="text-sm text-mu">{evidence.status==="loading"?j.loading:j.invalid}</p> : <>
        {!["local","cloud_confirmed"].includes(evidence.status) && <p role="status" className="text-xs text-mu">{j.incomplete}</p>}
        <section className={section} aria-labelledby="statistics-results-title"><h2 id="statistics-results-title" className="text-sm font-semibold">{t.results}</h2><dl className={`grid gap-2 ${cards.some(card => card.value.length > 12) ? presentation.wideMetrics : "grid-cols-2"}`} data-testid="profile-kpi-grid">{cards.map(card => <div key={card.id} className="min-w-0 rounded-xl border border-line/70 bg-s2/40 px-3 py-2.5" data-testid={`profile-metric-${card.id}`}><dt className="break-words text-[11px] text-mu">{card.label}</dt><dd className={`${presentation.metricValue} mt-1 text-lg font-semibold tabular-nums`}>{card.value}</dd>{card.hint && <p className="mt-1 text-[11px] text-mu">{card.hint}</p>}</div>)}</dl>{!s.closedCount&&!s.openedCount && <p className="text-xs text-mu">{j.empty}</p>}</section>
        <section className={section} aria-labelledby="statistics-process-title"><h2 id="statistics-process-title" className="text-sm font-semibold">{t.process}</h2>
          <dl className="grid grid-cols-2 gap-2 text-xs" data-testid="profile-plan-facts">{[[j.plans,evidence.selected!.plannedDays],[j.preparation,evidence.selected!.confirmedPreparationDays],[j.reviews,evidence.selected!.completedReviewDays]].map(([label,value])=><div key={label} className="min-w-0 rounded-lg bg-s2/30 p-2"><dt className="break-words text-mu">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>)}
            <div data-testid="profile-metric-process" className="min-w-0 rounded-lg bg-s2/30 p-2"><dt className="text-mu">{j.process}</dt><dd className="mt-1 text-lg font-semibold">{s.process.avgScore===null?"—":`${s.process.avgScore}/100`}</dd><p className="text-[11px] text-mu">{s.closedCount?coverage(s.process.rated):j.noScore}</p></div>
          </dl>
          <details className="text-xs text-mu"><summary className="min-h-11 cursor-pointer rounded text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.sources}</summary><div className="space-y-2 pt-1"><p>{t.openingsHint}</p><p>{t.processHint}</p><p>{t.history}</p><p>{j.rules}: {s.process.compliancePercent===null?"—":`${s.process.compliancePercent}%`} · {formatString(j.assessed,{n:s.process.assessed})}</p><p>{j.source}</p><Link href="/journal?tab=plan" className={action}>{dict.profile.overviewV3.openPlan} →</Link></div></details>
        </section>
      </>}
    </div>
    {readiness.profileReady && <StatisticsActivity key={`${readiness.owner}:${period}`} period={period} timezone={timezone} asOf={asOf}/>}
    <ProfileProgress key={readiness.owner}/>
  </div>;
}

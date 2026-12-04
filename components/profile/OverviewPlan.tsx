"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { useEvidenceSource } from "@/lib/journal/use-evidence-source";
import { profileOverviewPlan } from "@/lib/journal/profile-overview";

export function OverviewPlan({ now = new Date() }: { now?: Date }) {
  const { dict, lang } = useApp(), t = dict.profile.overviewV3;
  const { snapshot, readiness, timezone } = useEvidenceSource();
  const data = profileOverviewPlan(snapshot, readiness, timezone, now.toISOString());
  const localDate = (key: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
  const row = (label: string, value: React.ReactNode, id?: string) => <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs"><dt className="text-mu">{label}</dt><dd className="font-medium text-tx" data-testid={id}>{value}</dd></div>;
  const facts = data?.today, check = facts?.checklist.value, review = facts?.reviewCompleteness.value;
  return <section className="space-y-2 rounded-xl border border-line bg-s1/70 p-3" data-testid="overview-plan" data-state={data?.status ?? "loading"}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">{t.planTitle}</h2>
      <Link className="rounded text-xs font-semibold text-vi hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi" href={data ? `/journal?tab=plan&date=${data.date}` : "/journal?tab=plan"}>{t.openPlan} →</Link></header>
    {!data || !facts ? <p role="status" className="text-xs text-mu">{t.loading}</p> : <>
      {!["local", "cloud_confirmed"].includes(data.status) && <p role="status" className="text-xs text-mu">{dict.profile.journalEvidence.incomplete}</p>}
      <div className="grid min-w-0 gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))" }}>
        <div className="min-w-0 space-y-2" data-testid="overview-today">
          <h3 className="flex flex-wrap justify-between gap-1 text-xs font-semibold">{t.today}<span className="font-normal text-mu">{localDate(data.date)}</span></h3>
          {!facts.exists.value ? <p className="text-xs text-mu" data-testid="overview-day-plan">{t.noPlan}</p> : <dl className="space-y-1.5">
            {row(t.plan, facts.exists.value ? t.saved : t.noPlan, "overview-day-plan")}
            {row(t.preparation, facts.preparationConfirmed.value === true ? t.confirmed : t.unconfirmed, "overview-preparation")}
            {row(t.checklist, check ? formatString(t.checked, check) : facts.checklist.evidence === "not_applicable" ? t.noChecklist : t.unknown, "overview-checklist")}
            {row(t.review, facts.reviewCompleted.value === true ? t.completed : t.notCompleted, "overview-review")}
          </dl>}
          {facts.checklist.reason === "partial_checklist" && <p className="text-[11px] text-mu">{formatString(t.knownItems, { known: facts.checklist.coverage.assessed, total: facts.checklist.coverage.total })}</p>}
          {review && <p className="text-[11px] text-mu" data-testid="overview-review-fields">{formatString(t.fields, { done: facts.reviewCompleteness.coverage.assessed, total: facts.reviewCompleteness.coverage.total })}</p>}
        </div>
        <div className="min-w-0 space-y-2" data-testid="overview-week">
          <h3 className="flex flex-wrap justify-between gap-1 text-xs font-semibold">{t.week}<span className="font-normal text-mu">{localDate(data.monday)} – {localDate(data.date)}</span></h3>
          <p className="text-xs font-medium" data-testid="overview-week-plan">{!data.weekKnown ? t.unknown : data.weekExists ? t.saved : t.noPlan}</p>
          {data.weekDetails && <p className="text-xs text-mu">{formatString(t.weekGoals, { n: data.weekDetails.goals })} · {data.weekDetails.focusFilled ? t.weekFocus : t.noWeekFocus}{data.weekDetails.summaryFilled ? ` · ${t.weekSummary}` : ""}</p>}
          {data.weekly.recordedDays > 0 && <p className="text-xs leading-relaxed text-mu" data-testid="overview-week-actions">{formatString(t.weekActivity, { plans: data.weekly.plannedDays, preparation: data.weekly.confirmedPreparationDays, reviews: data.weekly.completedReviewDays })}</p>}
          {(data.weekDetails || data.weekly.recordedDays > 0) && <details className="text-[11px] text-mu"><summary className="cursor-pointer rounded text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{dict.profile.journalEvidence.details}</summary><p className="mt-1">{t.weekMethod}</p></details>}
        </div>
      </div>
    </>}
  </section>;
}

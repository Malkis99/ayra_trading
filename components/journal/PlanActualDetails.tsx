import React from "react";
import type { Dictionary } from "@/lib/i18n/types";
import type { journalEvidence } from "@/lib/journal/evidence-context";
import type { PlanFact } from "@/lib/journal/plan-facts";
import type { RiskLimit } from "@/lib/journal/types";
import { timeZoneLabel } from "@/lib/timezones";
import { ReportDisclosure } from "./ReportsUI";
import styles from "./Reports.module.css";

export type EvidenceDay = ReturnType<typeof journalEvidence>["daily"][number];
export function PlanActualDetails({ day, data, dict, lang, now }: {
  day: EvidenceDay; data: ReturnType<typeof journalEvidence>; dict: Dictionary; lang: string; now: Date;
}) {
  const t = dict.journal.planActual, f = day.facts;
  const number = (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
  const date = (v: string) => new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${v}T12:00:00Z`));
  const instant = (v: string) => new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: data.context!.timezone }).format(new Date(v));
  const comparison = (v: string | null | undefined) => v ? t[v === "within" ? "within" : "exceeded"] : t.unknown;
  const fact = (key: string, title: string, value: PlanFact<unknown>, display: React.ReactNode) => <div key={key} data-testid={`evidence-${key}`}>
    <dt>{title}</dt><dd>{value.value === null ? t[value.evidence === "not_applicable" ? "not_applicable" : "unknown"] : display}</dd>
    <dd className={styles.muted}>{t[value.evidence]} · {t.coverage}: {value.coverage.assessed}/{value.coverage.total} {t.units[value.coverage.unit]}</dd>
    {value.reason && <dd className={styles.muted}>{t.reasons[value.reason]}</dd>}
  </div>;
  const parameter = (v?: RiskLimit) => v && Number.isFinite(v.value) && v.value >= 0 && ["r", "percent"].includes(v.type)
    ? `${number(v.value)} ${v.type === "r" ? "R" : "%"}` : t.unknown;
  const allFacts = [...Object.values(f), day.accountFacts.latestCountComparison, ...(day.ownerFacts ? Object.values(day.ownerFacts) : [])];
  const sources = new Map(allFacts.flatMap(value => value.sourceIds.map(id => [id, value.sourceVersions[id]] as const)));
  return <ReportDisclosure variant="plain" closeOnOutside={false} label={t.details} data-testid="evidence-details" className={styles.evidenceDetails}>
    <p className={styles.muted}>{t.sourceExplanation}</p>
    <div className={styles.evidenceGroups}>
      <details className={styles.evidenceGroup} data-testid="evidence-group-plan"><summary>{t.planGroup}</summary><dl className={styles.evidenceFacts}>
        {fact("opens", t.selected, f.trades, f.trades.value)}
        {fact("accounts", t.accounts, day.accountFacts.trades, day.accountFacts.trades.value)}
        <div data-testid="evidence-owner"><dt>{t.owner}</dt><dd>{day.ownerFacts?.trades.value ?? t.unknown}</dd></div>
        {fact("cap", t.cap, f.maxTrades, f.maxTrades.value)}
        <div data-testid="evidence-current"><dt>{t.accountComparison}</dt><dd>{data.owner ? comparison(day.accountFacts.latestCountComparison.value) : t.unknown}</dd></div>
        <div data-testid="evidence-owner-comparison"><dt>{t.ownerComparison}</dt><dd>{comparison(day.ownerFacts?.latestCountComparison.value)}</dd></div>
      </dl><p className={styles.muted}>{t.comparisonHelp}</p></details>
      <details className={styles.evidenceGroup} data-testid="evidence-group-prep"><summary>{t.prepGroup}</summary><dl className={styles.evidenceFacts}>
        {fact("timing", t.first, f.savedBeforeFirstTrade, f.savedBeforeFirstTrade.value ? t.yes : t.no)}
        {fact("prep", t.prep, f.preparationConfirmed, f.preparationConfirmed.value ? t.yes : t.no)}
        {fact("checklist", t.checklist, f.checklist, f.checklist.value ? `${f.checklist.value.done}/${f.checklist.value.total}` : null)}
        {fact("sections", t.sections, f.sections, f.sections.value ? `${f.sections.value.bias} / ${f.sections.value.levels} / ${f.sections.value.events}` : null)}
        {fact("assessment", t.assessment, f.selfAssessment, f.selfAssessment.value ? t[f.selfAssessment.value] : null)}
        {fact("bias", t.bias, f.biasCoverage, f.biasCoverage.value ? `${f.biasCoverage.value.covered}/${f.biasCoverage.value.total}` : null)}
      </dl></details>
      <details className={styles.evidenceGroup} data-testid="evidence-group-risk"><summary>{t.riskGroup}</summary><dl className={styles.evidenceFacts}>
        <div><dt>{t.riskParameter}</dt><dd>{parameter(day.parameters?.maxRiskPerTrade)}</dd></div>
        <div><dt>{t.lossParameter}</dt><dd>{parameter(day.parameters?.maxDailyLoss)}</dd></div>
        {fact("historical", t.historical, f.historicalLimitCompliance, null)}
        {fact("risk", t.risk, f.riskCompliance, null)}
      </dl></details>
      <details className={styles.evidenceGroup} data-testid="evidence-group-review"><summary>{t.reviewGroup}</summary><dl className={styles.evidenceFacts}>
        {fact("review", t.review, f.reviewCompleted, t.yes)}
        {fact("fields", t.fields, f.reviewCompleteness, f.reviewCompleteness.value ? `${f.reviewCompleteness.coverage.assessed}/6` : null)}
        {fact("score", t.score, f.processScore, f.processScore.value === null ? null : number(f.processScore.value))}
        {fact("rules", t.rules, f.ruleChecks, f.ruleChecks.value ? `${f.ruleChecks.value.passed}/${f.ruleChecks.value.assessed}` : null)}
        {fact("tags", t.untagged, f.noTaggedViolations, f.noTaggedViolations.value)}
      </dl></details>
    </div>
    <div className={styles.toolbar}>
      <a className="text-vi focus-visible:ring-2 rounded" href={`/journal?tab=plan&date=${day.date}`}>{t.plan}</a>
      <a className="text-vi focus-visible:ring-2 rounded" href="/journal?tab=trades">{t.trades}</a>
    </div>
    <details className={styles.evidenceGroup} data-testid="evidence-calculation"><summary>{t.calculationGroup}</summary>
      <p className={styles.muted}>{t.methodology} 1.1 · {t.asOf} {instant(now.toISOString())} · {timeZoneLabel(data.context!.timezone, lang, now)}</p>
      <p className={styles.muted}>{t.period}: {data.context!.from === "0001-01-01" ? dict.journal.reports2.all : date(data.context!.from)} — {date(data.context!.to)}</p>
      <p className={styles.muted}>{t[data.status]}</p>
      <dl className={styles.evidenceFacts}>
        {fact("exists", t.recordedPlan, f.exists, f.exists.value ? t.yes : t.no)}
        {fact("first-save", t.firstSave, f.firstSavedAt, f.firstSavedAt.value ? instant(f.firstSavedAt.value) : null)}
      </dl>
      <h4>{t.versions}</h4>
      <dl className={styles.evidenceSources}>{[...sources].map(([id, version]) => <div key={id}><dt><code>{id}</code></dt><dd><code>{version || "—"}</code></dd></div>)}</dl>
      <p className={styles.muted}>{t.definition}</p>
    </details>
  </ReportDisclosure>;
}
"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BookOpenCheck, CheckCircle2, ChevronRight, CircleDashed, Info, RotateCcw } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatDate, formatString } from "@/lib/i18n";
import { Button, cn } from "@/components/ui";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { PUBLISHED_MATERIAL_VERSIONS } from "@/content/academy/published";
import { practiceHref } from "@/lib/academy/practice-catalog";
import {
  lastFullResult, lastOlderResult, markStudied, openDraft, topicStatus, unmarkStudied,
  type TopicProgress, type TopicStatus,
} from "@/lib/academy/progress";
import { topicById, topicHref, loc } from "@/lib/academy/registry";
import { useAcademyProgress } from "@/lib/academy/use-progress";
import type { ProgressRefusal, ProgressSnapshot, ProgressWrite } from "@/lib/storage/academy-progress";

type Errors = Record<ProgressRefusal, string>;
/** The reason a write was refused, in the reader's language. */
export const writeError = (write: ProgressWrite, errors: Errors) => (write.ok ? "" : errors[write.reason]);

const STATUS_TONE: Record<TopicStatus, string> = {
  notStarted: "text-mu bg-s2",
  inProgress: "text-vi bg-vi/10",
  studied: "text-success bg-success/10",
};

export function StatusBadge({ status }: { status: TopicStatus }) {
  const { dict } = useApp();
  const Icon = status === "studied" ? CheckCircle2 : CircleDashed;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-[11px] font-semibold", STATUS_TONE[status])} data-testid="academy-status" data-status={status}>
      <Icon size={12} aria-hidden="true" />{dict.academy.progress.status[status]}
    </span>
  );
}

/** The topic page's status next to its level; nothing until the space is known. */
export function TopicStatusBadge({ topicId }: { topicId: string }) {
  const { ready, snapshot } = useAcademyProgress();
  if (!ready || !snapshot?.available) return null;
  return <StatusBadge status={topicStatus(snapshot.reading.progress.topics[topicId])} />;
}

/** The person's own mark at the end of a material: the only way a material becomes «studied». */
export function StudyMark({ topicId }: { topicId: string }) {
  const { dict, lang } = useApp();
  const t = dict.academy.progress;
  const { ready, snapshot, update } = useAcademyProgress();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const version = PUBLISHED_MATERIAL_VERSIONS[topicId];
  if (!version) return null;
  if (!ready || !snapshot) return <div className="card p-3 text-[13px] text-mu" aria-busy="true">{t.loading}</div>;
  if (snapshot.support !== "ok") return <SupportNote snapshot={snapshot} card />;
  const studied = snapshot.reading.progress.topics[topicId]?.studied;
  // the mark shows only what was committed: while saving the button waits, a refusal leaves the mark as it was
  const run = async (change: Parameters<typeof update>[1]) => {
    setSaving(true);
    setError("");
    const write = await update(snapshot.epoch, change);
    setSaving(false);
    setError(writeError(write, t.errors));
  };
  return (
    <section className="card space-y-2 p-3 sm:p-4" aria-labelledby="academy-mark-title" data-testid="academy-study-mark" data-studied={!!studied}>
      <h2 id="academy-mark-title" className="flex items-center gap-2 text-sm font-semibold text-tx">
        <BookOpenCheck size={16} className="text-vi" aria-hidden="true" />{t.markTitle}
      </h2>
      {studied ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex items-center gap-1.5 text-[14px] font-semibold text-success" data-testid="academy-marked">
            <CheckCircle2 size={16} aria-hidden="true" />{formatString(t.marked, { date: formatDate(lang, new Date(studied.at), { day: "numeric", month: "long", year: "numeric" }) })}
          </p>
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => void run((p) => unmarkStudied(p, topicId))} data-testid="academy-unmark">{t.unmark}</Button>
          {studied.materialVersion !== version && (
            <p className="w-full text-[13px] text-mu" data-testid="academy-marked-older">{formatString(t.markedOlder, { old: studied.materialVersion, current: version })}</p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[13px] text-mu">{t.markHint}</p>
          <Button type="button" disabled={saving} aria-busy={saving} onClick={() => void run((p) => markStudied(p, topicId, version, new Date().toISOString()))} className="gap-2" data-testid="academy-mark">
            <CheckCircle2 size={16} aria-hidden="true" />{t.mark}
          </Button>
        </div>
      )}
      {saving && <p className="text-[13px] text-mu" role="status" data-testid="academy-saving">{t.saving}</p>}
      <ReadingNote snapshot={snapshot} />
      {error && <p className="text-[13px] text-danger" role="alert" data-testid="academy-progress-error">{error}</p>}
    </section>
  );
}

/** Why progress is not shown or not saved here: the browser lacks a needed feature, reading failed, or an erase did not finish. */
export function SupportNote({ snapshot, card }: { snapshot: ProgressSnapshot; card?: boolean }) {
  const t = useApp().dict.academy.progress;
  if (snapshot.support === "ok") return null;
  const { testId, text } =
    snapshot.support === "unsupported" ? { testId: "academy-progress-unsupported", text: t.unsupported }
    : snapshot.support === "erasing" ? { testId: "academy-progress-erasing", text: t.erasing }
    : { testId: "academy-progress-unavailable", text: t.unavailableRead };
  return (
    <p className={cn("text-[13px] text-mu", card && "card p-3")} role="status" data-testid={testId}>
      {text}
    </p>
  );
}

/** A stored record that was not read whole: what happens to it. */
export function ReadingNote({ snapshot }: { snapshot: ProgressSnapshot }) {
  const t = useApp().dict.academy.progress;
  const { reading } = snapshot;
  if (reading.status === "corrupt") return <p className="text-[13px] text-mu" role="status" data-testid="academy-progress-unreadable">{t.unreadable}</p>;
  if (reading.status === "ok" && reading.dropped > 0) return <p className="text-[13px] text-mu" role="status" data-testid="academy-progress-partly">{t.partlyUnreadable}</p>;
  return null;
}

/** What the practice of a topic stands at: unfinished, the latest result, or an earlier version's result. */
export function practiceState(entry: TopicProgress | undefined, set: { tasks: number; version: string }) {
  const draft = openDraft(entry, set.version);
  if (draft) return { kind: "draft" as const, answered: draft.checked.length, total: draft.ids.length };
  const last = lastFullResult(entry, set);
  if (last) return { kind: "result" as const, correct: last.correct, total: last.total };
  const older = lastOlderResult(entry, set);
  if (older) return { kind: "older" as const, correct: older.correct, total: older.total };
  return { kind: "none" as const };
}

export function PracticeStateText({ state }: { state: ReturnType<typeof practiceState> }) {
  const { dict } = useApp();
  const t = dict.academy.progress;
  if (state.kind === "none") return null;
  const text = state.kind === "draft"
    ? formatString(t.draft, { n: state.answered, total: state.total })
    : formatString(state.kind === "result" ? t.lastResult : t.olderResult, { correct: state.correct, total: state.total });
  return <span className={cn("tabular-nums", state.kind === "draft" ? "text-vi" : "text-mu")} data-testid="academy-practice-state" data-state={state.kind}>{text}</span>;
}

/** The practice line of a topic page: where the practice stands, read from this device. */
export function TopicPracticeState({ topicId }: { topicId: string }) {
  const { ready, snapshot } = useAcademyProgress();
  const set = PRACTICE_CATALOG.find((c) => c.topic === topicId);
  if (!set || !ready || !snapshot?.available) return null;
  const state = practiceState(snapshot.reading.progress.topics[topicId], set);
  if (state.kind === "none") return null;
  return <p className="text-xs"><PracticeStateText state={state} /></p>;
}

export function actionOf(state: ReturnType<typeof practiceState>, t: { continue: string; retry: string; start: string }) {
  return state.kind === "draft" ? t.continue : state.kind === "result" ? t.retry : t.start;
}

/** One row of a topic with practice: title, where it stands and the next step. */
export function TopicProgressRow({ topicId, entry, showStatus = true }: { topicId: string; entry: TopicProgress | undefined; showStatus?: boolean }) {
  const { dict, lang } = useApp();
  const t = dict.academy.progress;
  const topic = topicById(topicId)!;
  const set = PRACTICE_CATALOG.find((c) => c.topic === topicId);
  const state = set ? practiceState(entry, set) : { kind: "none" as const };
  const action = actionOf(state, t);
  return (
    <li className="flex min-h-[48px] flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2" data-testid="academy-progress-topic" data-topic-id={topicId}>
      <span className="min-w-0 flex-1">
        <Link href={topicHref(topic)} className="block text-sm text-tx hover:underline">{loc(topic.title, lang)}</Link>
        <span className="flex flex-wrap items-center gap-x-2 text-[11px]">
          {showStatus && <StatusBadge status={topicStatus(entry)} />}
          {set ? <PracticeStateText state={state} /> : <span className="text-mu">{t.noPractice}</span>}
        </span>
      </span>
      {set && (
        <Link href={practiceHref(topicHref(topic))} aria-label={formatString(t.actionLabel, { action, topic: loc(topic.title, lang) })}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-vi hover:bg-s2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
          data-testid="academy-progress-action">
          {state.kind === "result" && <RotateCcw size={13} aria-hidden="true" />}{action}<ChevronRight size={14} aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

export function DeviceNote() {
  const { dict } = useApp();
  return (
    <p className="flex gap-2 text-xs text-mu" data-testid="academy-device-note">
      <Info size={14} className="mt-px shrink-0" aria-hidden="true" />{dict.academy.progress.deviceNote}
    </p>
  );
}

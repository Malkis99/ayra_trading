"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Check, CheckCircle2, CircleAlert, RotateCcw, X, XCircle } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import type { Language } from "@/lib/i18n/types";
import { Button, cn } from "@/components/ui";
import type { Localized } from "@/content/academy/types";
import {
  MAX_DECIMALS, MAX_WHOLE_DIGITS, answered, check, formatNumber, givenNumber, precisionStep, summarize, takesMany,
  type Answer, type ChoiceTask, type NumericTask, type PracticeSet, type PracticeTask, type Verdict,
} from "@/lib/academy/practice";
import {
  draftOf, dropDraft, finishAttempt, newAttemptId, putDraft, restoreDraft, type DraftRef, type PracticeDraft, type Round,
} from "@/lib/academy/progress";
import type { ProgressUpdate } from "@/lib/academy/use-progress";
import type { ProgressSnapshot, ProgressWrite } from "@/lib/storage/academy-progress";
import { writeError } from "./ProgressParts";

interface Attempt {
  id: string;
  round: Round;
  ids: string[];
  index: number;
  answers: Record<string, Answer>;
  verdicts: Record<string, Verdict>;
  done: boolean;
}
const fresh = (ids: string[], round: Round): Attempt => ({ id: newAttemptId(), round, ids, index: 0, answers: {}, verdicts: {}, done: false });

export interface SessionStore {
  /** The space's progress when the session opened (the session is remounted on a space switch and on «load the saved state»). */
  snapshot: ProgressSnapshot;
  update: ProgressUpdate;
  /** Reads the stored progress again and starts this page over from it. */
  reload: () => void;
}

type Stop = "conflict" | "erased";

/**
 * One topic's practice (AC-3). AC-4a keeps the attempt on this device: an unfinished one is saved after every change and
 * restored on the next visit, a finished round goes into the topic's history. Nothing is sent or rewarded.
 *
 * Saves run one after another, each over the revision of the attempt this tab saved last (putDraft): when another tab moved
 * the same attempt on, finished, reset or erased it, the save is refused, saving stops here and the page offers to load
 * the saved state. The result is counted from the stored attempt and shown as saved only after it committed.
 */
export function PracticeSession({ set, sections, materialHref, store }: { set: PracticeSet; sections: Record<string, Localized>; materialHref: string; store: SessionStore }) {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const tp = dict.academy.progress;
  const { snapshot, update } = store;
  const canSave = snapshot.support === "ok";
  const [start] = useState(() => {
    const entry = snapshot.available ? snapshot.reading.progress.topics[set.topic] : undefined;
    const restored = restoreDraft(entry?.draft, set);
    const left = entry?.draft && !restored ? entry.draft : undefined;
    return { restored, left: left ? { id: left.id, rev: left.rev, older: left.setVersion !== set.version } : null };
  });
  const [attempt, setAttempt] = useState<Attempt>(() => (start.restored ? { ...start.restored, done: false } : fresh(set.tasks.map((x) => x.id), "all")));
  const [notice, setNotice] = useState<"resumed" | "stale" | "invalid" | null>(start.restored ? "resumed" : start.left ? (start.left.older ? "stale" : "invalid") : null);
  const [saveError, setSaveError] = useState("");
  const [stopped, setStopped] = useState<Stop | null>(null);
  const [resultSaved, setResultSaved] = useState<boolean | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState("");
  /** The stored state of the attempt this tab knows (null: nothing of it is stored). */
  const known = useRef<DraftRef>(start.restored ? { id: start.restored.id, rev: start.restored.rev } : null);
  /** A stored draft a new attempt may take over: one this page said cannot be continued, or one whose finish was not saved. */
  const replace = useRef<DraftRef>(start.left ? { id: start.left.id, rev: start.left.rev } : null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef<Omit<PracticeDraft, "rev"> | null>(null);
  const halted = useRef(false);
  const byId = new Map(set.tasks.map((x) => [x.id, x]));
  const tasks = attempt.ids.map((id) => byId.get(id)!);
  const task = tasks[attempt.index];
  const verdict = task ? attempt.verdicts[task.id] : undefined;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // focus follows the attempt: the new question, the review after a check, the result at the end
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (attempt.done) resultsRef.current?.focus();
    else if (verdict) feedbackRef.current?.focus();
    else headingRef.current?.focus();
  }, [attempt.done, attempt.index, attempt.round, verdict]);

  const enqueue = (op: () => Promise<void>) => {
    queue.current = queue.current.then(op, op);
  };
  const refused = (write: ProgressWrite) => {
    if (write.ok) return false;
    if (write.reason === "conflict" || write.reason === "erased") {
      halted.current = true;
      setStopped(write.reason);
    }
    setSaveError(writeError(write, tp.errors));
    return true;
  };
  const baseFor = (id: string): DraftRef => (known.current && known.current.id === id ? known.current : null);

  // the attempt is saved after every change (the latest state only, one save at a time); a finished round is counted once.
  // Opening the page is not a change: a restored attempt is not written again (another tab may be continuing it).
  const opened = useRef(attempt);
  useEffect(() => {
    if (attempt === opened.current) return;
    if (!canSave || halted.current) return;
    if (attempt.done) {
      const id = attempt.id;
      enqueue(async () => {
        const base = baseFor(id);
        if (halted.current || !base) {
          setResultSaved(false);
          return;
        }
        const write = await update(snapshot.epoch, (p) => finishAttempt(p, set, base, new Date().toISOString()));
        if (refused(write)) {
          setResultSaved(false);
          return;
        }
        known.current = null;
        setSaveError("");
        setResultSaved(true);
      });
      return;
    }
    const draft = draftOf(attempt, set.version, new Date().toISOString());
    if (!draft) return;
    const waiting = latest.current !== null;
    latest.current = draft;
    if (waiting) return; // a save is already queued: it takes this newest state
    enqueue(async () => {
      const next = latest.current;
      latest.current = null;
      if (!next || halted.current) return;
      const base = baseFor(next.id);
      const write = await update(snapshot.epoch, (p) => putDraft(p, set.topic, next, base, base ? null : replace.current));
      if (refused(write)) return;
      known.current = { id: next.id, rev: (base?.rev ?? 0) + 1 };
      replace.current = null;
      setSaveError("");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- written once per change of the attempt itself
  }, [attempt]);

  // «Start over» resets the page only after the stored attempt is really gone
  const restart = () => {
    if (!canSave) {
      setNotice(null);
      setAttempt(fresh(set.tasks.map((x) => x.id), "all"));
      return;
    }
    setRestarting(true);
    enqueue(async () => {
      const write = halted.current ? null : await update(snapshot.epoch, (p) => dropDraft(p, set.topic, known.current));
      setRestarting(false);
      if (!write) return;
      if (!write.ok) {
        if (write.reason === "conflict" || write.reason === "erased") {
          halted.current = true;
          setStopped(write.reason);
        }
        setRestartError(formatString(tp.restartFailed, { reason: writeError(write, tp.errors) }));
        return;
      }
      known.current = null;
      replace.current = null;
      setSaveError("");
      setRestartError("");
      setNotice(null);
      setResultSaved(null);
      setAttempt(fresh(set.tasks.map((x) => x.id), "all"));
    });
  };
  const setAnswer = (answer: Answer) => setAttempt((a) => ({ ...a, answers: { ...a.answers, [task.id]: answer } }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const answer = attempt.answers[task.id];
    if (verdict || !answered(task, answer)) return;
    setAttempt((a) => ({ ...a, verdicts: { ...a.verdicts, [task.id]: check(task, answer!) } }));
  };
  const next = () => setAttempt((a) => (a.index + 1 < a.ids.length ? { ...a, index: a.index + 1 } : { ...a, done: true }));
  const summary = summarize(tasks, attempt.verdicts);

  const again = (next: Attempt) => {
    // a finished attempt whose result was not saved is still stored: the new attempt may take its place
    if (known.current) replace.current = known.current;
    known.current = null;
    setNotice(null);
    setResultSaved(null);
    setAttempt(next);
  };
  const stopNote = stopped && (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-[13px] text-tx" role="alert" data-testid="academy-save-stopped" data-reason={stopped}>
      <span className="min-w-0 flex-1">{stopped === "erased" ? tp.errors.erased : tp.conflict}</span>
      <Button type="button" variant="secondary" size="sm" onClick={store.reload} data-testid="academy-reload">{tp.reload}</Button>
    </div>
  );
  if (attempt.done) {
    return (
      <>
        {stopNote}
        <Results tasks={tasks} attempt={attempt} sections={sections} materialHref={materialHref} headingRef={resultsRef}
          saved={canSave ? resultSaved : false} saveError={canSave ? saveError : snapshot.support === "erasing" ? tp.errors.unfinished : tp.errors.unsupported}
          onRetry={() => again(fresh(set.tasks.map((x) => x.id), "all"))}
          onRetryMistakes={() => again(fresh(summary.wrongIds, "mistakes"))} />
      </>
    );
  }

  const answer = attempt.answers[task.id];
  const last = attempt.index + 1 === attempt.ids.length;
  return (
    <div className="max-w-3xl space-y-3" data-testid="academy-practice-session" data-round={attempt.round}>
      {!canSave && <p className="rounded-lg border border-line px-3 py-2 text-[13px] text-mu" role="status" data-testid="academy-practice-unsupported">{snapshot.support === "unsupported" ? tp.practiceUnsupported : snapshot.support === "erasing" ? tp.practiceErasing : tp.unavailableRead}</p>}
      {stopNote}
      {notice === "resumed" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-vi/30 bg-vi/5 px-3 py-2 text-[13px] text-tx" role="status" data-testid="academy-resumed">
          <span className="min-w-0 flex-1">{tp.resumed}</span>
          <Button type="button" variant="ghost" size="sm" onClick={restart} disabled={restarting || !!stopped} aria-busy={restarting} className="gap-1.5" data-testid="academy-restart"><RotateCcw size={14} aria-hidden="true" />{tp.restart}</Button>
        </div>
      )}
      {restartError && <p className="rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-[13px] text-tx" role="alert" data-testid="academy-restart-error">{restartError}</p>}
      {notice === "stale" && <p className="rounded-lg border border-line px-3 py-2 text-[13px] text-mu" role="status" data-testid="academy-stale-draft">{formatString(tp.staleDraft, { version: set.version })}</p>}
      {notice === "invalid" && <p className="rounded-lg border border-line px-3 py-2 text-[13px] text-mu" role="status" data-testid="academy-invalid-draft">{tp.draftInvalid}</p>}
      {saveError && !stopped && <p className="rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-[13px] text-tx" role="alert" data-testid="academy-save-error">{formatString(tp.saveFailed, { reason: saveError })}</p>}
      <Progress n={attempt.index + 1} total={tasks.length} round={attempt.round} />
      <form onSubmit={submit} className="card space-y-3 p-3 sm:p-4" data-testid="academy-task" data-task-id={task.id} data-kind={task.kind} aria-labelledby={`${task.id}-prompt`}>
        <span className="inline-flex rounded-full border border-vi/40 px-2 py-px text-[11px] font-semibold text-vi">{t.kinds[task.kind]}</span>
        {task.context && <Context task={task} lang={lang} label={t.record} />}
        <h2 id={`${task.id}-prompt`} ref={headingRef} tabIndex={-1} className="font-serif text-lg font-bold leading-snug text-tx focus-visible:outline-none">{task.prompt[lang]}</h2>
        {task.kind === "numeric"
          ? <NumericInput task={task} answer={answer} verdict={verdict} onChange={(text) => setAnswer({ kind: "numeric", text })} />
          : <Choices task={task} answer={answer} verdict={verdict} onChange={(ids) => setAnswer({ kind: "choice", ids })} />}
        {!verdict && (
          <div className="flex justify-end">
            <Button type="submit" disabled={!answered(task, answer)} data-testid="academy-check">{t.check}</Button>
          </div>
        )}
      </form>
      {verdict && (
        <div ref={feedbackRef} tabIndex={-1} className="space-y-3 focus-visible:outline-none" data-testid="academy-feedback" data-correct={verdict.correct}>
          <Feedback task={task} answer={answer} verdict={verdict} sections={sections} materialHref={materialHref} />
          <div className="flex justify-end">
            <Button type="button" onClick={next} className="gap-2" data-testid="academy-next">{last ? t.finish : t.next}<ArrowRight size={16} aria-hidden="true" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Progress({ n, total, round }: { n: number; total: number; round: Round }) {
  const { dict } = useApp();
  const t = dict.academy.practice;
  const label = formatString(t.progress, { n, total });
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs text-mu">
        <span data-testid="academy-progress">{label}</span>
        {round === "mistakes" && <span className="font-semibold text-vi">{t.roundMistakes}</span>}
      </div>
      <div role="progressbar" aria-label={t.attempt} aria-valuemin={1} aria-valuemax={total} aria-valuenow={n} aria-valuetext={label}
        className="h-1.5 overflow-hidden rounded-full bg-s2">
        <div className="h-full rounded-full bg-vi transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(n / total) * 100}%` }} />
      </div>
    </div>
  );
}

function Context({ task, lang, label }: { task: PracticeTask; lang: Language; label: string }) {
  if (task.kind === "mistake") {
    return (
      <figure className="rounded-md border border-line bg-field px-3 py-2">
        <figcaption className="text-[11px] font-bold uppercase tracking-wider text-mu">{label}</figcaption>
        <ul className="mt-1 space-y-1 text-[14px] leading-relaxed text-tx/90">{task.context!.map((c, i) => <li key={i}>{c[lang]}</li>)}</ul>
      </figure>
    );
  }
  return <div className="space-y-1 rounded-md bg-s2/50 px-3 py-2 text-[14px] leading-relaxed text-tx/90">{task.context!.map((c, i) => <p key={i}>{c[lang]}</p>)}</div>;
}

function Choices({ task, answer, verdict, onChange }: { task: ChoiceTask; answer?: Answer; verdict?: Verdict; onChange: (ids: string[]) => void }) {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const name = useId();
  const many = takesMany(task);
  const chosen = answer?.kind === "choice" ? answer.ids : [];
  const toggle = (id: string) => onChange(many ? (chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]) : [id]);
  return (
    <fieldset disabled={!!verdict} className="space-y-2">
      <legend className="mb-1 text-xs text-mu">{many ? t.chooseAll : t.chooseOne}</legend>
      {task.choices.map((c) => {
        const picked = chosen.includes(c.id);
        const right = task.correct.includes(c.id);
        return (
          <label key={c.id} data-testid="academy-choice" data-choice={c.id}
            className={cn("flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-[14px] leading-relaxed transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-vi",
              !verdict && (picked ? "border-vi bg-pri/30 text-tx" : "border-line bg-s1 text-tx/90 hover:border-mu/60"),
              verdict && right && "border-success/60 bg-success/10 text-tx",
              verdict && !right && picked && "border-danger/60 bg-danger/10 text-tx",
              verdict && !right && !picked && "border-line bg-s1 text-tx/70",
              verdict && "cursor-default")}>
            <input type={many ? "checkbox" : "radio"} name={name} value={c.id} checked={picked} onChange={() => toggle(c.id)}
              className="mt-1 h-4 w-4 shrink-0 accent-vi" />
            <span className="min-w-0 flex-1">{c.text[lang]}</span>
            {verdict && right && <Check size={16} className="mt-1 shrink-0 text-success" aria-label={t.shouldPick} />}
            {verdict && !right && picked && <X size={16} className="mt-1 shrink-0 text-danger" aria-label={t.shouldSkip} />}
          </label>
        );
      })}
    </fieldset>
  );
}

function NumericInput({ task, answer, verdict, onChange }: { task: NumericTask; answer?: Answer; verdict?: Verdict; onChange: (text: string) => void }) {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const id = useId();
  const text = answer?.kind === "numeric" ? answer.text : "";
  const unit = t.units[task.unit];
  const precision = task.decimals === 0 ? t.wholeNumber : formatString(t.precision, { step: precisionStep(task.decimals, lang) });
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-mu">
        {/* one text node: the unit is part of the field's accessible name, and it reads the same on screen */}
        {unit ? `${t.numberLabel}, ${formatString(t.inUnit, { unit: t.unitNames[task.unit] })}` : t.numberLabel}
      </label>
      <div className="flex items-center gap-2">
        <input id={id} type="text" inputMode="decimal" autoComplete="off" spellCheck={false} value={text} onChange={(e) => onChange(e.target.value)}
          readOnly={!!verdict} aria-describedby={`${id}-hint`} data-testid="academy-number"
          className={cn("input w-40 tabular-nums", verdict && (verdict.correct ? "border-success/60" : "border-danger/60"))} />
        {unit && <span className="text-sm text-mu" aria-hidden="true" data-testid="academy-unit">{unit}</span>}
      </div>
      <p id={`${id}-hint`} className="text-[11px] text-mu" data-testid="academy-number-hint">
        {precision}. {unit ? formatString(t.numberHintUnit, { unit }) : t.numberHint}
      </p>
    </div>
  );
}

const withUnit = (number: string, unit: string) => (unit ? `${number} ${unit}` : number);
const choiceTexts = (task: ChoiceTask, ids: string[], lang: Language) => task.choices.filter((c) => ids.includes(c.id)).map((c) => c.text[lang]);

/** Right or wrong, why, the typical mistake behind a wrong number, the calculation and where the material teaches it. */
function Feedback({ task, answer, verdict, sections, materialHref }: { task: PracticeTask; answer?: Answer; verdict: Verdict; sections: Record<string, Localized>; materialHref: string }) {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const Icon = verdict.correct ? CheckCircle2 : XCircle;
  return (
    <div className={cn("space-y-3 rounded-lg border p-3 sm:p-4", verdict.correct ? "border-success/40 bg-success/5" : "border-danger/40 bg-danger/5")} role="status">
      <p className={cn("flex items-center gap-2 text-sm font-bold", verdict.correct ? "text-success" : "text-danger")}>
        <Icon size={18} aria-hidden="true" />{verdict.correct ? t.correct : t.incorrect}
      </p>
      {task.kind === "numeric" ? (
        <>
          {verdict.unreadable && <p className="text-[14px] text-tx">{t.unreadable}</p>}
          {verdict.outOfRange && <p className="text-[14px] text-tx" data-testid="academy-out-of-range">{formatString(t.outOfRange, { whole: MAX_WHOLE_DIGITS, decimals: MAX_DECIMALS })}</p>}
          {verdict.wrongUnit && <p className="text-[14px] text-tx" data-testid="academy-wrong-unit">{task.unit === "none" ? t.wrongUnitNone : formatString(t.wrongUnit, { unit: t.units[task.unit] })}</p>}
          {verdict.tooPrecise && <p className="text-[14px] text-tx" data-testid="academy-too-precise">{formatString(t.tooPrecise, { step: precisionStep(task.decimals, lang) })}</p>}
          {verdict.trap && (
            <p className="flex gap-2 rounded-md bg-danger/10 px-3 py-2 text-[14px] text-tx">
              <CircleAlert size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" /><span><span className="font-semibold">{t.trap}. </span>{verdict.trap[lang]}</span>
            </p>
          )}
          <p className="text-[14px] text-tx">
            <span className="text-mu">{t.rightAnswer}: </span>
            <strong className="tabular-nums" data-testid="academy-right-answer">{withUnit(formatNumber(task.answer, task.decimals, lang), t.units[task.unit])}</strong>
          </p>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-mu">{t.solution}</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[14px] tabular-nums leading-relaxed text-tx/90 marker:text-mu">{task.solution.map((s, i) => <li key={i}>{s[lang]}</li>)}</ol>
          </div>
          {task.assumptions && <p className="text-[13px] text-mu"><span className="font-semibold">{t.assumptions}: </span>{task.assumptions[lang]}</p>}
        </>
      ) : (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-mu">{t.choicesReview}</p>
          <ul className="mt-1 space-y-1.5">
            {task.choices.map((c) => {
              const right = task.correct.includes(c.id);
              const picked = answer?.kind === "choice" && answer.ids.includes(c.id);
              return (
                <li key={c.id} className="flex gap-2 text-[14px] leading-relaxed" data-testid="academy-choice-review" data-choice={c.id}>
                  {right ? <Check size={16} className="mt-1 shrink-0 text-success" aria-hidden="true" /> : <X size={16} className="mt-1 shrink-0 text-mu" aria-hidden="true" />}
                  <span className="min-w-0">
                    <span className="sr-only">{right ? t.shouldPick : t.shouldSkip}: </span>
                    <span className={cn("font-semibold", right ? "text-tx" : "text-tx/80")}>{c.text[lang]}</span>
                    {picked && <span className="ml-1 text-[11px] font-semibold text-vi">({t.yourChoice})</span>}
                    <span className="block text-tx/80">{c.feedback[lang]}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-mu">{t.why}</p>
        <p className="mt-0.5 text-[14px] leading-relaxed text-tx">{task.explanation[lang]}</p>
      </div>
      <MaterialLink task={task} sections={sections} materialHref={materialHref} />
    </div>
  );
}

function MaterialLink({ task, sections, materialHref }: { task: PracticeTask; sections: Record<string, Localized>; materialHref: string }) {
  const { dict, lang } = useApp();
  return (
    <Link href={`${materialHref}#${task.section}`} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-vi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi" data-testid="academy-read-material">
      <BookOpen size={14} aria-hidden="true" />{formatString(dict.academy.practice.readMaterial, { section: sections[task.section]?.[lang] ?? "" })}
    </Link>
  );
}

function Results({ tasks, attempt, sections, materialHref, headingRef, saved, saveError, onRetry, onRetryMistakes }: {
  tasks: PracticeTask[]; attempt: Attempt; sections: Record<string, Localized>; materialHref: string;
  headingRef: React.RefObject<HTMLHeadingElement>; saved: boolean | null; saveError: string; onRetry: () => void; onRetryMistakes: () => void;
}) {
  const { dict, lang } = useApp();
  const t = dict.academy.practice;
  const tp = dict.academy.progress;
  const summary = summarize(tasks, attempt.verdicts);
  const given = (task: PracticeTask) => {
    const a = attempt.answers[task.id];
    if (!a) return t.noAnswer;
    if (task.kind === "numeric") {
      return a.kind === "numeric" ? givenNumber(task, a.text, lang, t.units[task.unit]) : t.noAnswer;
    }
    return a.kind === "choice" ? choiceTexts(task, a.ids, lang).join("; ") : t.noAnswer;
  };
  const right = (task: PracticeTask) => task.kind === "numeric"
    ? withUnit(formatNumber(task.answer, task.decimals, lang), t.units[task.unit])
    : choiceTexts(task, task.correct, lang).join("; ");

  return (
    <div className="max-w-3xl space-y-3" data-testid="academy-practice-results">
      <section className="card space-y-2 p-3 sm:p-4" aria-labelledby="practice-results-title">
        <p className="text-[11px] font-bold uppercase tracking-wider text-vi">{attempt.round === "mistakes" ? t.roundMistakes : t.roundAll}</p>
        <h2 id="practice-results-title" ref={headingRef} tabIndex={-1} className="font-serif text-xl font-bold text-tx focus-visible:outline-none">{t.resultsTitle}</h2>
        <p className="text-2xl font-bold tabular-nums text-tx" data-testid="academy-score">{formatString(t.score, { correct: summary.correct, total: summary.total })}</p>
        <p className="text-[13px] text-mu">{t.scoreNote}</p>
        {saved === null && <p className="text-[13px] text-mu" role="status" data-testid="academy-result-saving">{tp.saving}</p>}
        {saved === true && <p className="text-[13px] text-success" data-testid="academy-result-saved">{tp.resultSaved}</p>}
        {saved === false && <p className="text-[13px] text-danger" role="alert" data-testid="academy-result-not-saved">{formatString(tp.resultNotSaved, { reason: saveError })}</p>}
        {summary.wrongIds.length === 0 && <p className="text-[14px] text-tx">{t.allCorrect}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {summary.wrongIds.length > 0 && (
            <Button type="button" onClick={onRetryMistakes} className="gap-2" data-testid="academy-retry-mistakes">
              <RotateCcw size={16} aria-hidden="true" />{formatString(t.retryMistakes, { count: summary.wrongIds.length })}
            </Button>
          )}
          <Button type="button" variant={summary.wrongIds.length ? "secondary" : "primary"} onClick={onRetry} className="gap-2" data-testid="academy-retry">
            <RotateCcw size={16} aria-hidden="true" />{t.retry}
          </Button>
        </div>
      </section>

      <section aria-labelledby="practice-review-title" className="space-y-2">
        <h2 id="practice-review-title" className="font-serif text-lg font-bold text-tx">{t.review}</h2>
        <ol className="space-y-2">
          {tasks.map((task, i) => {
            const ok = attempt.verdicts[task.id]?.correct;
            return (
              <li key={task.id} className="rounded-lg border border-line bg-s1" data-testid="academy-review-item" data-correct={!!ok}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi [&::-webkit-details-marker]:hidden">
                    {ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-label={t.correct} /> : <XCircle size={16} className="mt-0.5 shrink-0 text-danger" aria-label={t.incorrect} />}
                    <span className="min-w-0 flex-1 text-[14px] text-tx"><span className="tabular-nums text-mu">{i + 1}. </span>{task.prompt[lang]}</span>
                    <span className="shrink-0 text-xs font-semibold text-vi">{t.openReview}</span>
                  </summary>
                  <div className="space-y-2 border-t border-line/70 px-3 py-2.5 text-[14px] leading-relaxed">
                    <p><span className="text-mu">{t.yourAnswer}: </span><span className={cn("[overflow-wrap:anywhere]", ok ? "text-tx" : "text-danger")} data-testid="academy-given-answer">{given(task)}</span></p>
                    {!ok && <p><span className="text-mu">{t.rightAnswer}: </span><span className="text-tx">{right(task)}</span></p>}
                    <p className="text-tx/90">{task.explanation[lang]}</p>
                    <MaterialLink task={task} sections={sections} materialHref={materialHref} />
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px] font-semibold">
        <Link href={materialHref} className="text-vi hover:underline">{t.backToMaterial}</Link>
        <Link href="/academy?tab=practice" className="text-vi hover:underline">{t.backToCatalog}</Link>
      </div>
      <p className="text-xs text-mu">{dict.academy.material.disclaimer}</p>
    </div>
  );
}

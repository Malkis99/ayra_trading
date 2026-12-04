import type { Answer, PracticeSet, PracticeTask, Verdict } from "./practice";
import { answered, check, MAX_ANSWER_TEXT, summarize, takesMany as takesManyChoices } from "./practice";

/**
 * AC-4a Learning Progress, the data model (pure: no storage, no React). lib/storage/academy-progress.ts keeps it per
 * storage space on this device; docs/academy-ac4a-progress.md is the contract.
 *
 * - A material counts as studied only by the person's own mark, never by opening or scrolling it.
 * - A practice set counts as completed by a finished full round (every task checked), whatever the score.
 * - Nothing here gives XP, Coins or achievements, and nothing is sent anywhere.
 */

export const PROGRESS_VERSION = 1;
/** Completed rounds kept per topic; older ones are dropped first. */
export const MAX_RESULTS_PER_TOPIC = 10;
/**
 * Topics a record may hold (the map has 77). Reading keeps the first MAX_TOPICS and counts the rest as dropped; writing never
 * adds a topic past it (ProgressFull), so everything this app writes is read back whole.
 */
export const MAX_TOPICS = 200;
/** The serialized record never grows past this; the oldest results go first, then nothing new is written. */
export const MAX_PROGRESS_BYTES = 128 * 1024;

export type Round = "all" | "mistakes";

export interface StudiedMark {
  at: string;
  /** The material's version when it was marked. */
  materialVersion: string;
}

export interface PracticeResult {
  /** The attempt's id: one result per attempt, however many tabs save it. */
  id: string;
  setVersion: string;
  round: Round;
  finishedAt: string;
  total: number;
  correct: number;
  wrongIds: string[];
}

/**
 * An unfinished attempt: what was answered and checked. Verdicts are recomputed from the answers, never stored. `rev` grows
 * with every save of the attempt: a tab may only save over the revision it knows (see putDraft), so an older tab never
 * replaces a newer state.
 */
export interface PracticeDraft {
  id: string;
  rev: number;
  setVersion: string;
  round: Round;
  ids: string[];
  index: number;
  answers: Record<string, Answer>;
  checked: string[];
  updatedAt: string;
}

export interface TopicProgress {
  studied?: StudiedMark;
  /** Oldest first, at most MAX_RESULTS_PER_TOPIC. */
  results: PracticeResult[];
  draft?: PracticeDraft;
}

export interface AcademyProgress {
  version: typeof PROGRESS_VERSION;
  topics: Record<string, TopicProgress>;
}

export const emptyProgress = (): AcademyProgress => ({ version: PROGRESS_VERSION, topics: {} });

// ---- reading a stored record: strict, entry by entry ----

const TOPIC_ID = /^topic_[a-z0-9_]{1,60}$/;
const TASK_ID = /^pr-[a-z0-9-]{1,60}$/;
const ATTEMPT_ID = /^[A-Za-z0-9_-]{8,64}$/;
const VERSION = /^\d{1,3}\.\d{1,3}$/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v));
const isCount = (v: unknown, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max;
const isRound = (v: unknown): v is Round => v === "all" || v === "mistakes";
const taskIds = (v: unknown, max = 50): v is string[] =>
  Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && TASK_ID.test(x)) && new Set(v).size === v.length;

function readStudied(v: unknown): StudiedMark | undefined {
  if (!isObject(v) || !isTime(v.at) || typeof v.materialVersion !== "string" || !VERSION.test(v.materialVersion)) return undefined;
  return { at: v.at, materialVersion: v.materialVersion };
}

function readResult(v: unknown): PracticeResult | undefined {
  if (!isObject(v) || typeof v.id !== "string" || !ATTEMPT_ID.test(v.id) || typeof v.setVersion !== "string" || !VERSION.test(v.setVersion)) return undefined;
  if (!isRound(v.round) || !isTime(v.finishedAt) || !isCount(v.total, 50) || v.total === 0 || !isCount(v.correct, v.total) || !taskIds(v.wrongIds)) return undefined;
  if (v.wrongIds.length !== v.total - v.correct) return undefined;
  return { id: v.id, setVersion: v.setVersion, round: v.round, finishedAt: v.finishedAt, total: v.total, correct: v.correct, wrongIds: [...v.wrongIds] };
}

/**
 * A stored numeric answer keeps at most one character past MAX_ANSWER_TEXT: an over-long answer stays over-long (and is checked
 * as «number too long») without the record growing with whatever was pasted.
 */
export const MAX_STORED_ANSWER = MAX_ANSWER_TEXT + 1;

function readAnswerEntry(v: unknown): Answer | undefined {
  if (!isObject(v)) return undefined;
  if (v.kind === "numeric" && typeof v.text === "string" && v.text.length <= MAX_STORED_ANSWER) return { kind: "numeric", text: v.text };
  if (v.kind === "choice" && Array.isArray(v.ids) && v.ids.length <= 10 && v.ids.every((x) => typeof x === "string" && /^[a-z]$/.test(x))) {
    return { kind: "choice", ids: [...new Set(v.ids as string[])] };
  }
  return undefined;
}

function readDraft(v: unknown): PracticeDraft | undefined {
  if (!isObject(v) || typeof v.id !== "string" || !ATTEMPT_ID.test(v.id) || typeof v.setVersion !== "string" || !VERSION.test(v.setVersion)) return undefined;
  if (!isRound(v.round) || !taskIds(v.ids) || v.ids.length === 0 || !isCount(v.index, v.ids.length - 1) || !isTime(v.updatedAt)) return undefined;
  if (!Number.isSafeInteger(v.rev) || (v.rev as number) < 1) return undefined;
  if (!isObject(v.answers) || !taskIds(v.checked)) return undefined;
  const ids = v.ids;
  const answers: Record<string, Answer> = {};
  for (const [id, raw] of Object.entries(v.answers)) {
    const answer = readAnswerEntry(raw);
    if (!ids.includes(id) || !answer) return undefined;
    answers[id] = answer;
  }
  if (!v.checked.every((id) => id in answers)) return undefined;
  return { id: v.id, rev: v.rev as number, setVersion: v.setVersion, round: v.round, ids: [...ids], index: v.index, answers, checked: [...v.checked], updatedAt: v.updatedAt };
}

export type ProgressReading =
  | { status: "empty"; progress: AcademyProgress }
  | { status: "ok"; progress: AcademyProgress; /** entries that did not pass the checks and were left out */ dropped: number }
  /** Not JSON or not this app's shape: shown as empty; the raw text is kept aside before anything new is written. */
  | { status: "corrupt"; progress: AcademyProgress }
  /** Written by a newer version of the app (any JSON object whose `version` is a whole number above PROGRESS_VERSION, whatever
   * its other fields): shown as unavailable and never overwritten. */
  | { status: "future"; progress: AcademyProgress };

export function readProgress(raw: string | null): ProgressReading {
  if (raw === null) return { status: "empty", progress: emptyProgress() };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: "corrupt", progress: emptyProgress() };
  }
  // the version first: a newer app may store any shape, and its record must stay untouched even if it means nothing here
  if (isObject(data) && Number.isSafeInteger(data.version) && (data.version as number) > PROGRESS_VERSION) return { status: "future", progress: emptyProgress() };
  if (!isObject(data) || data.version !== PROGRESS_VERSION || !isObject(data.topics)) return { status: "corrupt", progress: emptyProgress() };
  const progress = emptyProgress();
  let dropped = 0;
  const entries = Object.entries(data.topics);
  for (const [topic, value] of entries.slice(0, MAX_TOPICS)) {
    if (!TOPIC_ID.test(topic) || !isObject(value)) { dropped++; continue; }
    const studied = value.studied === undefined ? undefined : readStudied(value.studied);
    if (value.studied !== undefined && !studied) dropped++;
    const rawResults = Array.isArray(value.results) ? value.results : [];
    if (!Array.isArray(value.results)) dropped++;
    const results: PracticeResult[] = [];
    for (const r of rawResults) {
      const result = readResult(r);
      if (result && !results.some((x) => x.id === result.id)) results.push(result);
      else dropped++;
    }
    const draft = value.draft === undefined ? undefined : readDraft(value.draft);
    if (value.draft !== undefined && !draft) dropped++;
    const entry: TopicProgress = { results: results.slice(-MAX_RESULTS_PER_TOPIC) };
    if (studied) entry.studied = studied;
    if (draft) entry.draft = draft;
    if (entry.studied || entry.results.length || entry.draft) progress.topics[topic] = entry;
  }
  dropped += Math.max(0, entries.length - MAX_TOPICS);
  return { status: "ok", progress, dropped };
}

/** The record as stored, trimmed to MAX_PROGRESS_BYTES by dropping the oldest results; null when even that does not fit. */
export function serializeProgress(progress: AcademyProgress): string | null {
  if (Object.keys(progress.topics).length > MAX_TOPICS) return null;
  let next = progress;
  let text = JSON.stringify(next);
  while (text.length > MAX_PROGRESS_BYTES) {
    // drop the oldest results whose text adds up to the overflow, in one pass, then measure again
    const all = Object.entries(next.topics)
      .flatMap(([topic, entry]) => entry.results.map((r) => ({ topic, id: r.id, at: r.finishedAt, size: JSON.stringify(r).length + 1 })))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    if (!all.length) return null;
    let over = text.length - MAX_PROGRESS_BYTES;
    const drop = new Set<string>();
    for (const r of all) {
      drop.add(`${r.topic} ${r.id}`);
      over -= r.size;
      if (over <= 0) break;
    }
    const topics: Record<string, TopicProgress> = {};
    for (const [topic, entry] of Object.entries(next.topics)) {
      const results = entry.results.filter((r) => !drop.has(`${topic} ${r.id}`));
      if (entry.studied || results.length || entry.draft) topics[topic] = { ...entry, results };
    }
    next = { ...next, topics };
    text = JSON.stringify(next);
  }
  return text;
}

// ---- changes ----

/** A change that would add a topic to a record already holding MAX_TOPICS: refused, the record stays as it is. */
export class ProgressFull extends Error {
  constructor() {
    super(`The progress record already holds ${MAX_TOPICS} topics`);
    this.name = "ProgressFull";
  }
}

const withTopic = (p: AcademyProgress, topic: string, change: (entry: TopicProgress) => TopicProgress): AcademyProgress => {
  if (!TOPIC_ID.test(topic)) throw new Error(`Not a topic id: ${topic}`);
  const entry = change(p.topics[topic] ?? { results: [] });
  const topics = { ...p.topics };
  if (entry.studied || entry.results.length || entry.draft) {
    if (!(topic in p.topics) && Object.keys(p.topics).length >= MAX_TOPICS) throw new ProgressFull();
    topics[topic] = entry;
  } else delete topics[topic];
  return { ...p, topics };
};

export const markStudied = (p: AcademyProgress, topic: string, materialVersion: string, at: string) =>
  withTopic(p, topic, (e) => ({ ...e, studied: { at, materialVersion } }));

export const unmarkStudied = (p: AcademyProgress, topic: string) =>
  withTopic(p, topic, ({ studied: _studied, ...e }) => e);

/** A save that would replace a state this tab has not seen (another tab moved on, or the attempt was finished or reset). */
export class ProgressConflict extends Error {
  constructor(message = "The stored attempt changed") {
    super(message);
    this.name = "ProgressConflict";
  }
}

/** The saved state of an attempt a tab builds on: its id and revision, or null for a new attempt not saved yet. */
export type DraftRef = { id: string; rev: number } | null;

const sameRef = (draft: PracticeDraft | undefined, ref: DraftRef) => (ref === null ? draft === undefined : !!draft && draft.id === ref.id && draft.rev === ref.rev);

/**
 * Saves the attempt over the state `base` the tab knows, with the next revision. Throws ProgressConflict when the stored draft
 * is not that state: another tab saved a newer position or answer, started another attempt, reset or finished this one.
 * `replace` names a stored draft a new attempt may take over (one of an older set version the tab was told about).
 */
export const putDraft = (p: AcademyProgress, topic: string, draft: Omit<PracticeDraft, "rev">, base: DraftRef, replace?: DraftRef): AcademyProgress =>
  withTopic(p, topic, (e) => {
    if (e.results.some((r) => r.id === draft.id)) throw new ProgressConflict("The attempt is already finished");
    if (!sameRef(e.draft, base) && !(base === null && replace && sameRef(e.draft, replace))) throw new ProgressConflict();
    const next: PracticeDraft = { ...draft, rev: (base?.rev ?? 0) + 1 };
    if (!readDraft(next)) throw new Error("Invalid practice draft");
    return { ...e, draft: next };
  });

/** «Start over»: removes the attempt the tab shows. Nothing stored is fine; another attempt or revision is a conflict. */
export const dropDraft = (p: AcademyProgress, topic: string, base: DraftRef): AcademyProgress =>
  withTopic(p, topic, ({ draft, ...e }) => {
    if (!draft) return e;
    if (!sameRef(draft, base)) throw new ProgressConflict();
    return e;
  });

/**
 * Finishes the attempt saved as `base`: its stored draft must be that revision and a complete, valid round of the set; the
 * result is counted from the stored answers (never from what a tab reports) and the draft is consumed. A second finish of
 * the same attempt finds no draft and is a conflict, however long ago the first result left the bounded history.
 */
export const finishAttempt = (p: AcademyProgress, set: PracticeSet, base: { id: string; rev: number }, finishedAt: string): AcademyProgress =>
  withTopic(p, set.topic, ({ draft, ...e }) => {
    if (!draft || !sameRef(draft, base)) throw new ProgressConflict();
    const valid = validDraftFor(draft, set);
    if (!valid || draft.checked.length !== draft.ids.length) throw new ProgressConflict("The stored attempt is not a complete round of this set");
    const summary = summarize(valid.tasks, valid.verdicts);
    const result: PracticeResult = { id: draft.id, setVersion: draft.setVersion, round: draft.round, finishedAt, total: summary.total, correct: summary.correct, wrongIds: summary.wrongIds };
    if (!readResult(result)) throw new Error("Invalid practice result");
    return { ...e, results: [...e.results, result].slice(-MAX_RESULTS_PER_TOPIC) };
  });

/**
 * Whether a stored draft is an honest state of this set's attempt, and its re-checked verdicts. A full round is every task
 * of the current version in the set's order; a mistakes round is some of them in that order. Every task before the current
 * one is checked, nothing after it is answered or checked, every checked task has an answer of its kind with choices of
 * that task. Anything else (a one-task «full» round, a reordered or foreign task, a skipped check) cannot be continued.
 */
export function validDraftFor(draft: PracticeDraft, set: PracticeSet): { tasks: PracticeTask[]; verdicts: Record<string, Verdict> } | null {
  if (draft.setVersion !== set.version) return null;
  const order = set.tasks.map((t) => t.id);
  if (draft.round === "all" ? draft.ids.join(" ") !== order.join(" ") : !inOrder(draft.ids, order)) return null;
  const byId = new Map(set.tasks.map((t) => [t.id, t]));
  const tasks = draft.ids.map((id) => byId.get(id)!);
  const checked = new Set(draft.checked);
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    const answer = draft.answers[task.id];
    if (i < draft.index && !checked.has(task.id)) return null;
    if (i > draft.index && (answer || checked.has(task.id))) return null;
    if (answer && !fits(task, answer)) return null;
    if (checked.has(task.id) && !answered(task, answer)) return null;
  }
  const verdicts: Record<string, Verdict> = {};
  for (const id of draft.checked) verdicts[id] = check(byId.get(id)!, draft.answers[id]);
  return { tasks, verdicts };
}

/** Distinct ids of `order`, at least one, in that order. */
function inOrder(ids: string[], order: string[]): boolean {
  let at = -1;
  for (const id of ids) {
    const i = order.indexOf(id);
    if (i <= at) return false;
    at = i;
  }
  return ids.length > 0;
}

/** An answer of the task's kind; a choice answer names only that task's choices (one, unless it takes many). */
function fits(task: PracticeTask, answer: Answer): boolean {
  if (task.kind === "numeric") return answer.kind === "numeric";
  if (answer.kind !== "choice") return false;
  const ids = new Set(task.choices.map((c) => c.id));
  return answer.ids.every((id) => ids.has(id)) && (takesManyChoices(task) || answer.ids.length <= 1);
}

// ---- an attempt and its draft ----

export interface RestoredAttempt {
  id: string;
  rev: number;
  round: Round;
  ids: string[];
  index: number;
  answers: Record<string, Answer>;
  verdicts: Record<string, Verdict>;
}

/**
 * The draft back as an attempt of this set, or null when it cannot be continued honestly (validDraftFor): another set
 * version, a task no longer in the set, or a state no real attempt can reach. Verdicts are checked again from the saved answers.
 */
export function restoreDraft(draft: PracticeDraft | undefined, set: PracticeSet): RestoredAttempt | null {
  const valid = draft && validDraftFor(draft, set);
  if (!draft || !valid) return null;
  return { id: draft.id, rev: draft.rev, round: draft.round, ids: [...draft.ids], index: draft.index, answers: { ...draft.answers }, verdicts: valid.verdicts };
}

/** A draft is kept only once something was answered: opening a practice page records nothing. */
export const draftOf = (
  attempt: { id: string; round: Round; ids: string[]; index: number; answers: Record<string, Answer>; verdicts: Record<string, Verdict> },
  setVersion: string,
  updatedAt: string,
): Omit<PracticeDraft, "rev"> | null => {
  // an over-long numeric answer is kept over-long (one character past the limit), never cut down to a different number
  const answers = Object.fromEntries(Object.entries(attempt.answers).map(([id, a]) => [id, a.kind === "numeric" ? { ...a, text: a.text.slice(0, MAX_STORED_ANSWER) } : a]));
  if (!Object.keys(answers).length) return null;
  return { id: attempt.id, setVersion, round: attempt.round, ids: attempt.ids, index: attempt.index, answers, checked: Object.keys(attempt.verdicts).filter((id) => id in answers), updatedAt };
};

export function newAttemptId(): string {
  const c = typeof crypto !== "undefined" ? crypto : undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

// ---- what the interface shows ----

/** The concept's words for a topic; «Понимание проверено» and «Нужно повторить» wait for the owner's rules (contract, open questions). */
export type TopicStatus = "notStarted" | "inProgress" | "studied";

export function topicStatus(entry: TopicProgress | undefined): TopicStatus {
  if (entry?.studied) return "studied";
  return entry && (entry.draft || entry.results.length) ? "inProgress" : "notStarted";
}

/** A set as the light catalog knows it: how many tasks its current version has. */
export interface SetInfo {
  tasks: number;
  version: string;
}

/**
 * The latest finished full round of the set's current version: the result the interface calls «last result». A stored
 * «full» round that does not have exactly the set's number of tasks is not one (a damaged or foreign record) and is ignored.
 */
export const lastFullResult = (entry: TopicProgress | undefined, set: SetInfo) =>
  entry?.results.filter((r) => r.round === "all" && r.setVersion === set.version && r.total === set.tasks).at(-1);

/** The latest finished full round of an earlier version, shown only as such. */
export const lastOlderResult = (entry: TopicProgress | undefined, set: SetInfo) =>
  entry?.results.filter((r) => r.round === "all" && r.setVersion !== set.version).at(-1);

/** The draft of this set's current version, if one can be continued. */
export const openDraft = (entry: TopicProgress | undefined, setVersion: string) =>
  entry?.draft && entry.draft.setVersion === setVersion ? entry.draft : undefined;

export interface Catalog {
  /** Published materials and their versions. */
  materials: Readonly<Record<string, string>>;
  /** Practice sets with their size and version. */
  practice: readonly { topic: string; tasks: number; version: string }[];
}

export interface Tally {
  done: number;
  total: number;
}

export interface Overview {
  materials: Tally;
  practice: Tally;
  /** Over the last full round of every completed set of its current version. */
  answers: { correct: number; wrong: number };
  inProgress: string[];
}

/** Counts only topics of the catalog: a record of a topic the app no longer publishes stays stored but is not counted. */
export function overview(progress: AcademyProgress, catalog: Catalog, topics?: (topicId: string) => boolean): Overview {
  const include = topics ?? (() => true);
  const materialIds = Object.keys(catalog.materials).filter(include);
  const sets = catalog.practice.filter((s) => include(s.topic));
  const answers = { correct: 0, wrong: 0 };
  let completed = 0;
  for (const s of sets) {
    const last = lastFullResult(progress.topics[s.topic], s);
    if (!last) continue;
    completed++;
    answers.correct += last.correct;
    answers.wrong += last.total - last.correct;
  }
  const inProgress = sets.filter((s) => openDraft(progress.topics[s.topic], s.version)).map((s) => s.topic);
  return {
    materials: { done: materialIds.filter((id) => progress.topics[id]?.studied).length, total: materialIds.length },
    practice: { done: completed, total: sets.length },
    answers,
    inProgress,
  };
}

/** A whole percent of a tally, rounded down so that 100% means everything; null when there is nothing to count. */
export const percentOf = ({ done, total }: Tally) => (total > 0 ? Math.floor((done / total) * 100) : null);

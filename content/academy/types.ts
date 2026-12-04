/**
 * AYRA Academy, the official knowledge base (owner decision В2, 2026-12-03): typed files in the repository, RU and EN,
 * reviewed like code and checked by lib/academy/*.test.ts. The map (directions, sections, topics, links) lives in
 * directions.ts / topics.ts; each published material is its own file in materials/, so one topic is edited without touching
 * the rest. A topic without a material file is shown as «in preparation».
 */
export type Localized = { ru: string; en: string };

export type DirectionId = "basics" | "technical" | "fundamental" | "psychology" | "risk" | "discipline";
export const DIRECTION_IDS: readonly DirectionId[] = ["basics", "technical", "fundamental", "psychology", "risk", "discipline"];

/** Б / С / П: basic, intermediate, advanced. */
export type TopicLevel = 1 | 2 | 3;
export const TOPIC_LEVELS: readonly TopicLevel[] = [1, 2, 3];

export interface Section {
  id: string;
  title: Localized;
}

export interface Direction {
  id: DirectionId;
  /** URL segment: /academy/<slug> */
  slug: string;
  title: Localized;
  /** One short line on the direction card */
  tagline: Localized;
  sections: Section[];
}

export interface Topic {
  /** Stable id. The seven ids from before AC-1 (topic_journal…) keep their meaning: Awakening stores them. */
  id: string;
  /** URL segment inside its direction: /academy/<direction slug>/<slug> */
  slug: string;
  direction: DirectionId;
  section: string;
  level: TopicLevel;
  title: Localized;
  /** One line; only where Home or Awakening already showed a description. */
  summary?: Localized;
  /** Extra search terms in either language (abbreviations, tickers, indicator names, words the title leaves out). */
  keywords?: string[];
  /** Recommended earlier topics; a hint, never a lock. */
  prerequisites?: string[];
  /** Neighbouring topics, possibly in other directions; shown both ways. */
  related?: string[];
  /**
   * Owner decision В10: in the 16–17 mode the explanation stays, practice with leverage and risky operations does not.
   * AC-3 practice covers none of these topics yet; the topic page already tells a 16–17 account what will be limited.
   */
  minorPractice?: "restricted";
  /** A tool of the app the topic leads to. */
  tool?: "backtest";
}

/**
 * The kind of a statement (concept, section 04). A fact is checkable against a primary source; a method is a defined procedure
 * that promises no result; an interpretation is a common explanation that does not always hold; an approach is one school of
 * trading among others, never presented as proven.
 */
export type ClaimKind = "fact" | "method" | "interpretation" | "approach";

/** Text may mark a term with **double asterisks**; nothing else is parsed. */
export type Block =
  | { kind: "p"; text: Localized }
  | { kind: "definition"; term: Localized; text: Localized }
  | { kind: "claim"; claim: ClaimKind; text: Localized; sources?: string[] }
  | { kind: "list"; items: Localized[]; ordered?: boolean }
  | { kind: "formula"; text: Localized; note?: Localized }
  | { kind: "example"; title: Localized; steps: Localized[]; result: Localized }
  | { kind: "table"; head: Localized[]; rows: Localized[][]; caption?: Localized }
  | { kind: "figure"; figure: string; caption: Localized }
  | { kind: "callout"; tone: "note" | "warning"; text: Localized }
  | { kind: "details"; summary: Localized; blocks: Block[] };

export interface MaterialSection {
  /** Anchor inside the page: /academy/<direction>/<topic>#<id> */
  id: string;
  title: Localized;
  blocks: Block[];
}

export interface Source {
  id: string;
  /** Title and publisher as published (often English only) */
  title: string;
  publisher: string;
  url: string;
  /** The day the source was opened and the statement checked against it (YYYY-MM-DD) */
  checkedAt: string;
}

export interface Material {
  topic: string;
  /** Semantic: a change of meaning raises the major number (later: «needs review» for learners who passed the check). */
  version: string;
  /** Editorial review: facts, sources, formulas, translation and figures (YYYY-MM-DD). */
  reviewedAt: string;
  /** What the learner will be able to do. */
  outcomes: Localized[];
  sections: MaterialSection[];
  mistakes: { mistake: Localized; instead: Localized }[];
  takeaways: Localized[];
  sources: Source[];
}

/**
 * AC-3 practice. A task checks understanding of one published material: applying it, spotting a mistake, knowing a method's
 * limits. single and scenario take one answer; multiple and mistake take every right one; numeric takes a number.
 */
export type TaskKind = "single" | "multiple" | "numeric" | "scenario" | "mistake";

export interface TaskChoice {
  /** Stable within the task: a, b, c… */
  id: string;
  text: Localized;
  /** Why this choice is right or wrong; shown after the check. */
  feedback: Localized;
}

interface TaskBase {
  /** Stable id: pr-<topic>-NN. Never reused for another question. */
  id: string;
  kind: TaskKind;
  /** Situation, data or a trader's record the question refers to (one line each). */
  context?: Localized[];
  prompt: Localized;
  /** Section of the topic's material that teaches this: /academy/<direction>/<topic>#<section>. */
  section: string;
  /** The reasoning behind the right answer. */
  explanation: Localized;
}

export interface ChoiceTask extends TaskBase {
  kind: "single" | "multiple" | "scenario" | "mistake";
  choices: TaskChoice[];
  /** Ids of every right choice; the answer counts only when the chosen set equals it. */
  correct: string[];
}

/** What a numeric answer is measured in; it decides the suffixes an answer may carry (lib/academy/practice.ts). */
export type AnswerUnit = "none" | "usd" | "percent" | "r" | "lot" | "pips" | "thousands";

export interface NumericTask extends TaskBase {
  kind: "numeric";
  /** The right answer at the stated precision; an answer counts only when it equals this exactly. */
  answer: number;
  /** The precision the answer is asked for: 0 = a whole number, 2 = hundredths. More decimals are not accepted. */
  decimals: number;
  unit: AnswerUnit;
  /** The calculation step by step. */
  solution: Localized[];
  /** What the model leaves out (costs, slippage…), when it matters. */
  assumptions?: Localized;
  /** Answers that come from a typical mistake, with what went wrong. */
  traps?: { value: number; feedback: Localized }[];
}

export type PracticeTask = ChoiceTask | NumericTask;

export interface PracticeSet {
  topic: string;
  /** Raised like a material's version when a task's meaning changes. */
  version: string;
  reviewedAt: string;
  tasks: PracticeTask[];
}

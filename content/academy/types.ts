/**
 * AYRA Academy, the official knowledge base (owner decision В2, 2026-12-03): typed files in the repository, RU and EN,
 * reviewed like code and checked by lib/academy/registry.test.ts. AC-1 holds the map only (directions, sections, topics and
 * their links); no topic has a published material yet, and the interface says so instead of pretending.
 */
export type Localized = { ru: string; en: string };

export type DirectionId = "basics" | "technical" | "fundamental" | "psychology" | "risk" | "discipline";
export const DIRECTION_IDS: readonly DirectionId[] = ["basics", "technical", "fundamental", "psychology", "risk", "discipline"];

/** Б / С / П: basic, intermediate, advanced. */
export type TopicLevel = 1 | 2 | 3;
export const TOPIC_LEVELS: readonly TopicLevel[] = [1, 2, 3];

/** Where a topic's material stands. AC-1 publishes none; a later PR adds the published variant with version and review date. */
export type TopicMaterial = { state: "planned" };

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
  /** Search terms that are the same in both languages (abbreviations, tickers, names of indicators). */
  keywords?: string[];
  /** Recommended earlier topics; a hint, never a lock. */
  prerequisites?: string[];
  /** Neighbouring topics, possibly in other directions; shown both ways. */
  related?: string[];
  /**
   * Owner decision В10: in the 16–17 mode the explanation stays, practice with leverage and risky operations does not.
   * Practice itself arrives later (AC-3); the topic page already tells a 16–17 account what will be limited.
   */
  minorPractice?: "restricted";
  /** A tool of the app the topic leads to. */
  tool?: "backtest";
  material: TopicMaterial;
}

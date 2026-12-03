import { DIRECTIONS } from "@/content/academy/directions";
import { TOPICS } from "@/content/academy/topics";
import { PUBLISHED_TOPIC_IDS } from "@/content/academy/published";
import type { Direction, DirectionId, Localized, Topic, TopicLevel } from "@/content/academy/types";
import type { Language } from "@/lib/i18n/types";

export type { Block, ClaimKind, Direction, DirectionId, Material, Topic, TopicLevel } from "@/content/academy/types";

/** The official knowledge base as the app reads it: lookups, the link graph, search and filters (pure, no storage). */

export const directions: readonly Direction[] = DIRECTIONS;
export const topics: readonly Topic[] = TOPICS;

const byId = new Map(TOPICS.map((t) => [t.id, t]));
const directionById = new Map(DIRECTIONS.map((d) => [d.id, d]));
const directionBySlug = new Map(DIRECTIONS.map((d) => [d.slug, d]));

export const loc = (text: Localized, lang: Language) => text[lang];

export const topicById = (id: string): Topic | undefined => byId.get(id);

const published = new Set(PUBLISHED_TOPIC_IDS);
/** Whether a topic has a published material (the material itself: lib/academy/materials.ts, server side). */
export const isPublished = (topicId: string) => published.has(topicId);
export const publishedCount = (list: readonly Topic[]) => list.filter((t) => published.has(t.id)).length;

/** The previous and next topic of the same direction, in map order: reading on without going back to the list. */
export function neighboursOf(t: Topic): { prev?: Topic; next?: Topic } {
  const list = TOPICS.filter((o) => o.direction === t.direction);
  const i = list.findIndex((o) => o.id === t.id);
  return { prev: list[i - 1], next: list[i + 1] };
}
export const directionOf = (id: DirectionId): Direction => directionById.get(id)!;
export const directionBySlugParam = (slug: string): Direction | undefined => directionBySlug.get(slug);
export const topicBySlugs = (directionSlug: string, topicSlug: string): Topic | undefined => {
  const d = directionBySlug.get(directionSlug);
  return d ? TOPICS.find((t) => t.direction === d.id && t.slug === topicSlug) : undefined;
};

export const topicHref = (t: Topic) => `/academy/${directionOf(t.direction).slug}/${t.slug}`;
export const directionHref = (d: Direction) => `/academy/${d.slug}`;
/** The one place Backtesting lives (navigation decision 2026-11-20). */
export const BACKTEST_HREF = "/academy?tab=backtests";

export const topicsOf = (direction: DirectionId): Topic[] => TOPICS.filter((t) => t.direction === direction);
export const topicsOfSection = (direction: DirectionId, section: string): Topic[] =>
  TOPICS.filter((t) => t.direction === direction && t.section === section);

export function levelCounts(list: readonly Topic[]): Record<TopicLevel, number> {
  const counts: Record<TopicLevel, number> = { 1: 0, 2: 0, 3: 0 };
  for (const t of list) counts[t.level] += 1;
  return counts;
}

export const prerequisitesOf = (t: Topic): Topic[] => (t.prerequisites ?? []).map((id) => byId.get(id)!).filter(Boolean);
/** Topics that recommend this one first: «what this opens». */
export const dependentsOf = (t: Topic): Topic[] => TOPICS.filter((o) => o.prerequisites?.includes(t.id));
/** Related links work both ways: a link written on either topic shows on both. */
export function relatedOf(t: Topic): Topic[] {
  const ids = new Set(t.related ?? []);
  for (const o of TOPICS) if (o.related?.includes(t.id)) ids.add(o.id);
  ids.delete(t.id);
  return TOPICS.filter((o) => ids.has(o.id));
}

/**
 * The seven topic ids from before AC-1, in their original order: Awakening stores them and Home's «Topic of the day»
 * rotates through them by day number, so the order is part of the contract.
 */
export const LEGACY_TOPIC_IDS = [
  "topic_journal", "topic_market_structure", "topic_price_action", "topic_risk_mgmt", "topic_basics", "topic_psychology", "topic_discipline",
] as const;

/** Lower case, ё→е, punctuation to spaces: «Риск/прибыль» finds «риск прибыль», «RSI» finds «rsi». */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}%&]+/gu, " ").trim();
}

/**
 * Russian words change their endings («просадка», «просадки», «просадку»): a long word also matches without its last one or
 * two letters. Short words and abbreviations (CPI, ATR) match as typed.
 */
function stems(word: string): string[] {
  if (word.length >= 6) return [word, word.slice(0, -1), word.slice(0, -2)];
  if (word.length >= 5) return [word, word.slice(0, -1)];
  return [word];
}

export interface TopicFilter {
  query?: string;
  direction?: DirectionId | null;
  level?: TopicLevel | null;
}

/**
 * Every word of the query must appear in the topic's title (both languages, so a Russian speaker finds «RSI» and an English
 * speaker «CPI»), its keywords, its section or its direction. Results keep the map's order.
 */
export function searchTopics(filter: TopicFilter): Topic[] {
  const words = normalize(filter.query ?? "").split(" ").filter(Boolean);
  return TOPICS.filter((t) => {
    if (filter.direction && t.direction !== filter.direction) return false;
    if (filter.level && t.level !== filter.level) return false;
    if (!words.length) return true;
    const d = directionOf(t.direction);
    const section = d.sections.find((s) => s.id === t.section)!;
    const hay = normalize([t.title.ru, t.title.en, ...(t.keywords ?? []), section.title.ru, section.title.en, d.title.ru, d.title.en].join(" "));
    return words.every((w) => stems(w).some((s) => hay.includes(s)));
  });
}

/** Problems in the map; empty when it is consistent. Kept here so the tests and any future content tooling share one rule set. */
export function validateRegistry(): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const t of TOPICS) {
    if (seen.has(t.id)) problems.push(`duplicate id ${t.id}`);
    seen.add(t.id);
    if (!/^topic_[a-z0-9_]+$/.test(t.id)) problems.push(`bad id ${t.id}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug)) problems.push(`bad slug ${t.slug}`);
    const d = directionById.get(t.direction);
    if (!d) problems.push(`${t.id}: unknown direction ${t.direction}`);
    else if (!d.sections.some((s) => s.id === t.section)) problems.push(`${t.id}: unknown section ${t.section}`);
    for (const lang of ["ru", "en"] as const) {
      if (!t.title[lang].trim()) problems.push(`${t.id}: empty ${lang} title`);
      if (t.summary && !t.summary[lang].trim()) problems.push(`${t.id}: empty ${lang} summary`);
    }
    for (const id of [...(t.prerequisites ?? []), ...(t.related ?? [])]) {
      if (!byId.has(id)) problems.push(`${t.id}: links to unknown ${id}`);
      if (id === t.id) problems.push(`${t.id}: links to itself`);
    }
  }
  for (const d of DIRECTIONS) {
    const slugs = topicsOf(d.id).map((t) => t.slug);
    if (new Set(slugs).size !== slugs.length) problems.push(`${d.id}: duplicate topic slug`);
    for (const s of d.sections) if (!topicsOfSection(d.id, s.id).length) problems.push(`${d.id}/${s.id}: empty section`);
  }
  // prerequisites form no cycle (depth-first search with colours)
  const state = new Map<string, 1 | 2>();
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { problems.push(`prerequisite cycle ${[...path, id].join(" → ")}`); return; }
    state.set(id, 1);
    for (const p of byId.get(id)?.prerequisites ?? []) visit(p, [...path, id]);
    state.set(id, 2);
  };
  for (const t of TOPICS) visit(t.id, []);
  for (const id of LEGACY_TOPIC_IDS) if (!byId.has(id)) problems.push(`legacy id ${id} lost`);
  for (const id of PUBLISHED_TOPIC_IDS) if (!byId.has(id)) problems.push(`published material for unknown topic ${id}`);
  return problems;
}

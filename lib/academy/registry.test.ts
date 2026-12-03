import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/dictionaries/en";
import { ru } from "@/lib/i18n/dictionaries/ru";
import {
  BACKTEST_HREF, dependentsOf, directionBySlugParam, directions, LEGACY_TOPIC_IDS, levelCounts, normalize, prerequisitesOf, relatedOf, searchTopics,
  topicById, topicBySlugs, topicHref, topics, topicsOf, validateRegistry,
} from "./registry";
import ac1Paths from "./ac1-topic-paths.json";
import movedTopics from "@/content/academy/moved-topics.json";

describe("Academy registry (AC-1)", () => {
  it("is consistent: unique ids and slugs, known sections, links that exist, no prerequisite cycle, RU and EN", () => {
    expect(validateRegistry()).toEqual([]);
  });

  it("has the six approved directions in the owner's order, each with topics of more than one level", () => {
    expect(directions.map((d) => d.title.ru)).toEqual([
      "Основы трейдинга", "Технический анализ", "Фундаментальный анализ", "Психология трейдера", "Управление рисками", "Торговая дисциплина",
    ]);
    for (const d of directions) {
      const counts = levelCounts(topicsOf(d.id));
      expect(counts[1], d.id).toBeGreaterThan(0);
      expect(counts[2] + counts[3], d.id).toBeGreaterThan(0);
    }
    expect(topics).toHaveLength(78);
  });


  it("keeps every AC-1 address working: the same topic opens there, or a moved topic redirects to its new address", () => {
    const resolve = (path: string) => {
      const [, , direction, slug] = path.split("/");
      return topicBySlugs(direction, slug);
    };
    const moved = new Map(movedTopics.map((m) => [m.from, m]));
    expect(ac1Paths).toHaveLength(77);
    for (const { id, path } of ac1Paths) {
      expect(topicById(id), id).toBeDefined();
      const redirect = moved.get(path);
      if (redirect) {
        // the old address must not be taken by another topic, and the new one must be this topic's current page
        expect(resolve(path), path).toBeUndefined();
        expect(redirect.id).toBe(id);
        expect(redirect.to).toBe(topicHref(topicById(id)!));
      } else {
        expect(resolve(path)?.id, path).toBe(id);
      }
    }
    expect(moved.get("/academy/basics/trade-journal")?.to).toBe("/academy/discipline/trade-journal");
    // next.config.mjs turns the same list into permanent redirects
    const config = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");
    expect(config).toContain("content/academy/moved-topics.json");
    expect(config).toContain("movedTopics.map(({ from, to }) => ({ source: from, destination: to, permanent: true }))");
  });

  it("keeps the seven pre-AC-1 ids, in their old order, with a summary for Home's «Topic of the day»", () => {
    expect([...LEGACY_TOPIC_IDS]).toEqual(["topic_journal", "topic_market_structure", "topic_price_action", "topic_risk_mgmt", "topic_basics", "topic_psychology", "topic_discipline"]);
    for (const id of LEGACY_TOPIC_IDS) {
      const t = topicById(id)!;
      expect(t.summary?.ru, id).toBeTruthy();
      expect(t.summary?.en, id).toBeTruthy();
      expect(t.minorPractice, id).toBeUndefined(); // Home shows them to everyone, 16–17 included
    }
  });

  it("resolves every topic id Awakening can recommend", () => {
    const rules = readFileSync(join(__dirname, "..", "awakening-rules.ts"), "utf8");
    const ids = new Set(rules.match(/topic_[a-z_]+/g));
    expect(ids.size).toBeGreaterThan(0);
    for (const id of ids) expect(topicById(id), id).toBeDefined();
  });

  it("builds addresses that resolve back to the same topic", () => {
    for (const t of topics) {
      const [, , dir, slug] = topicHref(t).split("/");
      expect(directionBySlugParam(dir)?.id).toBe(t.direction);
      expect(topicBySlugs(dir, slug)?.id).toBe(t.id);
    }
    expect(topicBySlugs("risk", "nope")).toBeUndefined();
    expect(topicBySlugs("nope", "position-size")).toBeUndefined();
    expect(topicHref(topicById("topic_position_size")!)).toBe("/academy/risk/position-size");
  });

  it("follows the link graph: prerequisites, what a topic leads on to, related topics both ways", () => {
    const size = topicById("topic_position_size")!;
    expect(prerequisitesOf(size).map((t) => t.id)).toEqual(["topic_risk_mgmt", "topic_pip_value"]);
    expect(dependentsOf(size).map((t) => t.id)).toEqual(expect.arrayContaining(["topic_stop_placement", "topic_correlation"]));
    // written only on «Pip value», shown on «Position size» too
    expect(relatedOf(size).map((t) => t.id)).toContain("topic_pip_value");
    expect(relatedOf(topicById("topic_pip_value")!).map((t) => t.id)).toContain("topic_position_size");
  });

  it("marks leverage and prop practice as restricted in the 16–17 mode (owner decision В10)", () => {
    const restricted = topics.filter((t) => t.minorPractice === "restricted").map((t) => t.id).sort();
    expect(restricted).toEqual(["topic_account_types", "topic_futures_cfd", "topic_leverage_risk", "topic_margin_leverage", "topic_prop_rules"]);
  });

  it("leads the backtest topics to the one Backtest address", () => {
    expect(BACKTEST_HREF).toBe("/academy?tab=backtests");
    expect(topics.filter((t) => t.tool === "backtest").map((t) => t.id).sort()).toEqual(["topic_backtest_rules", "topic_method_testing"]);
  });
});

describe("Academy search and filters", () => {
  const ids = (list: { id: string }[]) => list.map((t) => t.id);

  it("normalizes case, ё and punctuation", () => {
    expect(normalize("Риск/Прибыль, ЁЖ!")).toBe("риск прибыль еж");
  });

  it("finds a topic by a word of its title in either language, by a keyword and by its section", () => {
    expect(ids(searchTopics({ query: "размер позиции" }))).toContain("topic_position_size");
    expect(ids(searchTopics({ query: "position size" }))).toContain("topic_position_size");
    expect(ids(searchTopics({ query: "cpi" }))).toEqual(["topic_macro_indicators"]);
    expect(ids(searchTopics({ query: "фомо" }))).toEqual([]);
    expect(ids(searchTopics({ query: "FOMO" }))).toEqual(["topic_psychology"]);
    expect(searchTopics({ query: "центральные банки" }).every((t) => t.section === "central-banks")).toBe(true);
  });

  it("finds Russian words in another case: «просадка» finds «лимиты просадки», «позиций» finds «позиции»", () => {
    expect(ids(searchTopics({ query: "просадка" }))).toEqual(["topic_drawdown", "topic_prop_rules"]);
    expect(ids(searchTopics({ query: "позиций" }))).toEqual(expect.arrayContaining(["topic_position_size", "topic_correlation"]));
    expect(ids(searchTopics({ query: "cpi" }))).toEqual(["topic_macro_indicators"]);
  });

  it("needs every word of the query and combines it with direction and level", () => {
    expect(ids(searchTopics({ query: "стоп риск" }))).not.toContain("topic_order_types");
    const all = searchTopics({});
    expect(all).toHaveLength(topics.length);
    const risk = searchTopics({ direction: "risk" });
    expect(risk.every((t) => t.direction === "risk")).toBe(true);
    const advancedRisk = searchTopics({ direction: "risk", level: 3 });
    expect(ids(advancedRisk).sort()).toEqual(["topic_correlation", "topic_risk_of_ruin"]);
    expect(searchTopics({ query: "   " })).toHaveLength(topics.length);
  });
});

describe("Academy wording", () => {
  it("never calls anything a course in the Academy interface (owner decision 2026-12-03)", () => {
    const text = JSON.stringify([ru.academy, en.academy, ru.publicHome.topicLink, en.publicHome.topicLink, directions, topics]);
    expect(text).not.toMatch(/курс|course/i);
  });

  it("names the four approved sections in RU and EN", () => {
    expect(Object.values(ru.academy.tabs)).toEqual(["Знания", "Практика", "Прогресс", "Бэктест"]);
    expect(Object.values(en.academy.tabs)).toEqual(["Knowledge", "Practice", "Progress", "Backtest"]);
  });
});

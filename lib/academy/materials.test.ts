import { describe, expect, it } from "vitest";
import { MATERIALS } from "@/content/academy/materials";
import type { Block, Localized, Material } from "@/content/academy/types";
import { FIGURE_LABELS } from "@/content/academy/figure-labels";
import { FIGURE_IDS } from "./figures";
import { PUBLISHED_TOPIC_IDS } from "@/content/academy/published";
import { isPublished, topicById, topics } from "./registry";
import { materialOf } from "./materials";

// AC-2 editorial checks: what a reviewer would otherwise have to verify by hand in every material.

const isLocalized = (v: unknown): v is Localized =>
  !!v && typeof v === "object" && Object.keys(v as object).sort().join() === "en,ru";

function texts(value: unknown, out: Localized[] = []): Localized[] {
  if (isLocalized(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => texts(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => texts(v, out));
  return out;
}
function blocks(m: Material): Block[] {
  const all: Block[] = [];
  const walk = (list: Block[]) => list.forEach((b) => { all.push(b); if (b.kind === "details") walk(b.blocks); });
  m.sections.forEach((s) => walk(s.blocks));
  return all;
}
const CYRILLIC = /[А-Яа-яЁё]/;

describe("Academy materials (AC-2)", () => {
  it("publishes exactly the twelve approved topics, two per direction", () => {
    expect(MATERIALS.map((m) => m.topic).sort()).toEqual([
      "topic_biases", "topic_discipline", "topic_drawdown", "topic_journal", "topic_liquidity_behavior", "topic_macro_indicators",
      "topic_market_participants", "topic_market_structure", "topic_order_types", "topic_policy_rate", "topic_psychology", "topic_risk_mgmt",
    ]);
    const perDirection = new Map<string, number>();
    for (const m of MATERIALS) {
      const d = topicById(m.topic)!.direction;
      perDirection.set(d, (perDirection.get(d) ?? 0) + 1);
    }
    expect([...perDirection.values()]).toEqual([2, 2, 2, 2, 2, 2]);
    expect(topics.filter((t) => isPublished(t.id))).toHaveLength(12);
    // the light list the lists use is exactly the set of material files
    expect([...PUBLISHED_TOPIC_IDS].sort()).toEqual(MATERIALS.map((m) => m.topic).sort());
    for (const id of PUBLISHED_TOPIC_IDS) expect(materialOf(id)?.topic).toBe(id);
  });

  for (const m of MATERIALS) describe(m.topic, () => {
    it("has the full structure: outcomes, sections with anchors, mistakes with the right way, takeaways, review data", () => {
      expect(m.version).toMatch(/^\d+\.\d+$/);
      expect(m.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(m.outcomes.length).toBeGreaterThanOrEqual(3);
      expect(m.sections.length).toBeGreaterThanOrEqual(4);
      expect(m.mistakes.length).toBeGreaterThanOrEqual(4);
      expect(m.takeaways.length).toBeGreaterThanOrEqual(3);
      const ids = m.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      for (const s of m.sections) expect(s.blocks.length, s.id).toBeGreaterThan(0);
    });

    it("says everything in both languages: Russian in RU, no Cyrillic in EN", () => {
      for (const t of texts(m)) {
        expect(t.ru.trim() === "" && t.en.trim() === "" || (t.ru.trim() !== "" && t.en.trim() !== ""), JSON.stringify(t)).toBe(true);
        expect(t.en, t.en).not.toMatch(CYRILLIC);
        // anything that reads as English prose must be translated (tickers, numbers and short labels may stay as they are)
        if (/[a-z]{4,}/.test(t.en)) expect(t.ru, t.en).toMatch(CYRILLIC);
      }
    });

    it("backs every fact with a listed primary source checked on a date", () => {
      const listed = new Set(m.sources.map((s) => s.id));
      for (const b of blocks(m)) if (b.kind === "claim") {
        if (b.claim === "fact") expect(b.sources?.length, b.text.en).toBeGreaterThan(0);
        for (const id of b.sources ?? []) expect(listed.has(id), `${id} not listed`).toBe(true);
      }
      for (const s of m.sources) {
        expect(s.url).toMatch(/^https:\/\//);
        expect(s.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(s.checkedAt <= m.reviewedAt).toBe(true);
      }
    });

    it("draws only known figures", () => {
      for (const b of blocks(m)) if (b.kind === "figure") expect(FIGURE_IDS).toContain(b.figure);
    });

    it("promises no profit and never presents a trading school as a fact", () => {
      const all = texts(m).flatMap((t) => [t.ru, t.en]).join("\n");
      expect(all).not.toMatch(/гарантированн\S* (прибыл|доход)|без риска|guaranteed (profit|return)|risk-free|100% (прибыл|profit)/i);
      for (const b of blocks(m)) if (b.kind === "claim" && b.claim === "fact")
        expect(b.text.en, "a school in a fact").not.toMatch(/\b(ICT|SMC|Smart Money|Price Action)\b/);
    });
  });

  it("labels every figure in both languages", () => {
    for (const t of texts(FIGURE_LABELS)) {
      expect(t.ru.trim(), t.en).not.toBe("");
      expect(t.en, t.en).not.toMatch(CYRILLIC);
    }
    expect(texts(FIGURE_LABELS).length).toBeGreaterThan(40);
  });

  it("defines risk per trade as the planned loss and says a stop does not guarantee its exact size", () => {
    const risk = MATERIALS.find((m) => m.topic === "topic_risk_mgmt")!;
    const definition = blocks(risk).find((b): b is Extract<Block, { kind: "definition" }> => b.kind === "definition")!;
    expect(definition.text.ru).toContain("Фактический убыток может оказаться больше — из-за проскальзывания, гэпа или условий исполнения.");
    expect(definition.text.en).toContain("The actual loss can be larger — because of slippage, a gap or execution conditions.");
    const fact = blocks(risk).find((b): b is Extract<Block, { kind: "claim" }> => b.kind === "claim" && b.claim === "fact")!;
    expect(fact.sources).toEqual(["secStopOrders"]);
    expect(fact.text.en).toContain("does not guarantee its exact size");
  });

  it("puts ICT/SMC only in an approach and states that no school is proven", () => {
    const liquidity = MATERIALS.find((m) => m.topic === "topic_liquidity_behavior")!;
    const approach = blocks(liquidity).filter((b): b is Extract<Block, { kind: "claim" }> => b.kind === "claim" && b.claim === "approach");
    expect(approach.map((b) => b.text.en).join()).toMatch(/ICT and Smart Money Concepts/);
    expect(JSON.stringify(liquidity)).toContain("No trading school — ICT, SMC, classic Price Action — is a scientifically proven way to make a profit.");
  });
});

import { describe, expect, it } from "vitest";
import { MATERIALS } from "@/content/academy/materials";
import type { Block, Localized, Material } from "@/content/academy/types";
import { FIGURE_LABELS } from "@/content/academy/figure-labels";
import { FIGURE_IDS } from "./figures";
import { PUBLISHED_TOPIC_IDS } from "@/content/academy/published";
import { isPublished, topicById, topics } from "./registry";
import { materialOf } from "./materials";
import { SOURCES } from "@/content/academy/materials/sources";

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

  it("puts ICT/SMC only in an approach and states that no school guarantees a profit or is proven as a whole", () => {
    const liquidity = MATERIALS.find((m) => m.topic === "topic_liquidity_behavior")!;
    const approach = blocks(liquidity).filter((b): b is Extract<Block, { kind: "claim" }> => b.kind === "claim" && b.claim === "approach");
    expect(approach.map((b) => b.text.en).join()).toMatch(/ICT and Smart Money Concepts/);
    const all = JSON.stringify(liquidity);
    expect(all).toContain("No trading school — ICT, SMC, classic Price Action — guarantees a profit.");
    expect(all).toContain("that does not show a whole school is profitable after costs");
    expect(all).toContain("Ни одна торговая школа — ICT, SMC, классический Price Action — не гарантирует прибыли.");
  });
});

// Regressions for the independent review of AC-2 (Codex, 2026-12-03): each finding stays fixed.
const material = (topic: string) => MATERIALS.find((m) => m.topic === topic)!;
const textsOf = (topic: string) => texts(material(topic)).flatMap((t) => [t.ru, t.en]).join("\n");
const facts = (topic: string) => blocks(material(topic)).filter((b): b is Extract<Block, { kind: "claim" }> => b.kind === "claim" && b.claim === "fact");

describe("AC-2 review findings stay fixed", () => {
  it("M1: the spread is counted once — no universal «add it to the stop distance» rule", () => {
    const all = MATERIALS.map((m) => texts(m).flatMap((t) => [t.ru, t.en]).join("\n")).join("\n");
    expect(all).not.toMatch(/Добавляйте его к расстоянию до стопа|Add it to the stop distance/);
    const orders = textsOf("topic_order_types");
    expect(orders).toContain("the spread is **already included**");
    expect(orders).toContain("add the entry spread to the distance **once**");
    expect(orders).toContain("1.1001 − 1.0991 = 10 pips");
    expect(orders).toContain("1,1001 − 1,0991 = 10 пунктов");
    expect(orders).toContain("Adding the spread to the 10 pips again is a mistake: it gives 11.");
    expect(textsOf("topic_risk_mgmt")).toContain("the spread is already in them — do not subtract it again");
  });

  it("M2: the stock market is not presented as one order book with one price", () => {
    const all = textsOf("topic_market_participants");
    expect(all).not.toMatch(/единый стакан|single order book|Одна публичная котировка|One public quote for everyone|Биржа даёт единую цену|An exchange gives one price/i);
    const venues = facts("topic_market_participants").find((b) => b.sources?.includes("secMarketStructure2014"))!;
    expect(venues.text.en).toContain("11 exchanges, more than 40 alternative trading systems and more than 250 broker-dealers");
  });

  it("M3: the Fed's target range, the effective rate and the tool rates are told apart, each with its own source", () => {
    const all = textsOf("topic_policy_rate");
    expect(all).not.toContain("the price at which banks borrow from or deposit with the central bank");
    const bySource = (id: string) => facts("topic_policy_rate").find((b) => b.sources?.includes(id as never))?.text.en ?? "";
    expect(bySource("nyfedEffr")).toContain("volume-weighted median of overnight federal funds transactions");
    expect(bySource("fedIorbFaq")).toContain("help move the federal funds rate into the target range");
    expect(bySource("fedDiscountWindow")).toContain("primary credit rate has been set at the top of the target range");
    expect(bySource("ecbFramework2024")).toContain("steers its policy stance through the deposit facility rate");
  });

  it("M4: research findings are not stretched into proven trading advice", () => {
    for (const topic of ["topic_psychology", "topic_biases", "topic_journal", "topic_discipline"]) {
      const all = textsOf(topic);
      expect(all, topic).not.toMatch(/willpower does not|работает лучше силы воли|works better than willpower|защищает от этой ошибки|protects against this error|лучшее действие — пауза|one of the most expensive/);
    }
    // a fact cites only what its source found; the trading application is a method or an interpretation
    expect(facts("topic_psychology").map((b) => b.text.en).join()).not.toMatch(/afraid to enter|signal/);
    expect(facts("topic_journal").map((b) => b.text.en).join()).not.toMatch(/journal|Writing it down/);
    expect(textsOf("topic_journal")).toContain("Baron and Hershey's study did not test journaling");
    expect(textsOf("topic_psychology")).toContain("the meta-analysis did not study trading");
  });

  it("M5: a profitable on-plan trade is not called an «earned result»", () => {
    const all = textsOf("topic_journal");
    expect(all).not.toMatch(/Заслуженный|Earned result/);
    expect(all).toContain("One trade does not prove the plan is good");
    expect(all).toContain("even a plan with negative expectancy sometimes makes a profit");
  });

  it("M6: no empty glossary source, and compound claims are split into facts their sources back", () => {
    expect(Object.keys(SOURCES)).not.toContain("secBidAsk");
    expect(JSON.stringify(MATERIALS)).not.toContain("secBidAsk");
    const liquidity = facts("topic_liquidity_behavior");
    expect(liquidity.find((b) => b.sources?.includes("secStopOrders"))!.text.en).toBe("A stop order becomes a market order when the stop price is reached.");
    expect(liquidity.find((b) => b.sources?.includes("osler2002"))!.text.en).toContain("price cascades");
    expect(liquidity.find((b) => b.sources?.includes("osler2001"))!.text.en).toContain("round numbers");
    // tightness is not depth; a terminal's volume is not backed by the BIS turnover release
    expect(textsOf("topic_liquidity_behavior")).toContain("A narrow spread does not guarantee depth");
    expect(liquidity.map((b) => b.text.en).join()).not.toMatch(/terminal|many orders/);
  });

  it("N1: rounding keeps the planned risk within the budget, and the example says 1R is the chosen size's risk", () => {
    const all = textsOf("topic_risk_mgmt");
    expect(all).not.toMatch(/остаётся тем же|stays the same/);
    expect(all).toContain("0.33 lot × 30 × 10 = $99 (0.99% of the account)");
    expect(all).toContain("1R = $99 (the risk of the chosen size), the $115.50 loss ≈ −1.17R");
    expect(all).toContain("Model: a win is +R, a loss is −1R");
  });

  it("N3: skipped signals are not said to be the ones that would have recovered the system", () => {
    expect(textsOf("topic_psychology")).not.toMatch(/могли её восстановить|could recover it/);
  });
});

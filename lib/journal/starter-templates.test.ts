import { describe, it, expect } from "vitest";
import { STARTER_TEMPLATES, createStrategyFromTemplate, type StarterTemplate } from "./starter-templates";
import type { RuleGroup, RuleWeight, TradeSession } from "./types";

const RULE_GROUPS: RuleGroup[] = ["entry", "exit", "risk", "management"];
const RULE_WEIGHTS: RuleWeight[] = ["required", "optional"];
const SESSIONS: TradeSession[] = ["asia", "london", "newyork", "overlap", "other"];
const CYRILLIC = /[\u0400-\u04FF]/;

describe("STARTER_TEMPLATES data", () => {
  it("exports a non-empty list with unique non-empty ids", () => {
    expect(STARTER_TEMPLATES.length).toBeGreaterThan(0);
    const ids = STARTER_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual(["tpl_structure", "tpl_breakout", "tpl_pullback"]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.trim().length).toBeGreaterThan(0);
  });

  it("fills every required text field in both languages and uses hex colors", () => {
    for (const t of STARTER_TEMPLATES) {
      for (const value of [t.id, t.nameRu, t.nameEn, t.descriptionRu, t.descriptionEn]) {
        expect(typeof value).toBe("string");
        expect(value.trim().length, `${t.id} field`).toBeGreaterThan(0);
      }
      expect(t.descriptionRu.length, `${t.id} descriptionRu`).toBeLessThanOrEqual(500);
      expect(t.descriptionEn.length, `${t.id} descriptionEn`).toBeLessThanOrEqual(500);
      expect(t.color, t.id).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("uses non-empty unique tags and at most 12 per template", () => {
    for (const t of STARTER_TEMPLATES) {
      expect(t.tags.length, t.id).toBeGreaterThan(0);
      expect(t.tags.length, t.id).toBeLessThanOrEqual(12);
      expect(new Set(t.tags).size, t.id).toBe(t.tags.length);
      for (const tag of t.tags) {
        expect(typeof tag).toBe("string");
        expect(tag.trim().length, t.id).toBeGreaterThan(0);
      }
    }
  });

  it("has valid riskLimit and allowedSessions when provided", () => {
    for (const t of STARTER_TEMPLATES) {
      if (t.riskLimit !== undefined) {
        expect(["r", "percent"], t.id).toContain(t.riskLimit.type);
        expect(Number.isFinite(t.riskLimit.value), t.id).toBe(true);
        expect(t.riskLimit.value, t.id).toBeGreaterThan(0);
      }
      if (t.allowedSessions !== undefined) {
        expect(t.allowedSessions.length, t.id).toBeGreaterThan(0);
        expect(new Set(t.allowedSessions).size, t.id).toBe(t.allowedSessions.length);
        for (const session of t.allowedSessions) expect(SESSIONS, t.id).toContain(session);
      }
    }
  });

  it("has non-empty valid rules in both languages with matching structure", () => {
    for (const t of STARTER_TEMPLATES) {
      expect(t.rulesRu.length, t.id).toBeGreaterThan(0);
      expect(t.rulesEn.length, t.id).toBeGreaterThan(0);
      expect(t.rulesEn.length, t.id).toBe(t.rulesRu.length);
      for (const [index, rule] of t.rulesRu.entries()) {
        expect(RULE_GROUPS, `${t.id} rulesRu[${index}]`).toContain(rule.group);
        expect(RULE_WEIGHTS, `${t.id} rulesRu[${index}]`).toContain(rule.weight);
        expect(rule.text.trim().length, `${t.id} rulesRu[${index}]`).toBeGreaterThan(0);
        expect(rule.text.length, `${t.id} rulesRu[${index}]`).toBeLessThanOrEqual(120);
      }
      for (const [index, rule] of t.rulesEn.entries()) {
        expect(RULE_GROUPS, `${t.id} rulesEn[${index}]`).toContain(rule.group);
        expect(RULE_WEIGHTS, `${t.id} rulesEn[${index}]`).toContain(rule.weight);
        expect(rule.text.trim().length, `${t.id} rulesEn[${index}]`).toBeGreaterThan(0);
        expect(rule.text.length, `${t.id} rulesEn[${index}]`).toBeLessThanOrEqual(120);
        expect(rule.group, `${t.id} rulesEn[${index}]`).toBe(t.rulesRu[index].group);
        expect(rule.weight, `${t.id} rulesEn[${index}]`).toBe(t.rulesRu[index].weight);
      }
    }
  });

  it("has no Cyrillic in English names, descriptions, rules and tags", () => {
    for (const t of STARTER_TEMPLATES) {
      expect(t.nameEn, t.id).not.toMatch(CYRILLIC);
      expect(t.descriptionEn, t.id).not.toMatch(CYRILLIC);
      for (const tag of t.tags) expect(tag, t.id).not.toMatch(CYRILLIC);
      for (const rule of t.rulesEn) expect(rule.text, t.id).not.toMatch(CYRILLIC);
    }
  });
});

const baseTemplate: StarterTemplate = {
  id: "tpl_test",
  nameRu: "Тест",
  nameEn: "Test",
  color: "#123456",
  descriptionRu: "Описание",
  descriptionEn: "Description",
  tags: ["A", "B"],
  rulesRu: [
    { group: "entry", text: "Вход", weight: "required" },
    { group: "risk", text: "Риск", weight: "optional" },
  ],
  rulesEn: [
    { group: "entry", text: "Entry", weight: "required" },
    { group: "risk", text: "Risk", weight: "optional" },
  ],
};

describe("createStrategyFromTemplate", () => {
  it("uses Russian texts by default for every starter template", () => {
    for (const t of STARTER_TEMPLATES) {
      const s = createStrategyFromTemplate(t);
      expect(s.name).toBe(t.nameRu);
      expect(s.description).toBe(t.descriptionRu);
      expect(s.rules.map((r) => r.text)).toEqual(t.rulesRu.map((r) => r.text));
      expect(s.rules.map((r) => r.group)).toEqual(t.rulesRu.map((r) => r.group));
      expect(s.rules.map((r) => r.weight)).toEqual(t.rulesRu.map((r) => r.weight));
    }
  });

  it("uses English texts for lang 'en' and accepts explicit 'ru'", () => {
    for (const t of STARTER_TEMPLATES) {
      const en = createStrategyFromTemplate(t, "en");
      expect(en.name).toBe(t.nameEn);
      expect(en.description).toBe(t.descriptionEn);
      expect(en.rules.map((r) => r.text)).toEqual(t.rulesEn.map((r) => r.text));
      expect(en.rules.map((r) => r.group)).toEqual(t.rulesEn.map((r) => r.group));
      expect(en.rules.map((r) => r.weight)).toEqual(t.rulesEn.map((r) => r.weight));

      const ru = createStrategyFromTemplate(t, "ru");
      expect(ru.name).toBe(t.nameRu);
      expect(ru.description).toBe(t.descriptionRu);
      expect(ru.rules.map((r) => r.text)).toEqual(t.rulesRu.map((r) => r.text));
    }
  });

  it("generates a new strategy with unique rule ids and the template fields", () => {
    const t = STARTER_TEMPLATES[0];
    const before = JSON.parse(JSON.stringify(t));
    const s = createStrategyFromTemplate(t);

    expect(s.id).toMatch(/^strat_/);
    expect(s.id).not.toBe(t.id);
    expect(s.color).toBe(t.color);
    expect(s.tags).toEqual(t.tags);
    expect(s.riskLimit).toEqual(t.riskLimit);
    expect(s.allowedSessions).toEqual(t.allowedSessions);
    expect(s.version).toBe(1);
    expect(s.archivedAt).toBeNull();
    expect(new Date(s.createdAt).toISOString()).toBe(s.createdAt);

    expect(s.rules).toHaveLength(t.rulesRu.length);
    const ruleIds = s.rules.map((r) => r.id);
    for (const id of ruleIds) expect(id).toMatch(/^rule_/);
    expect(new Set(ruleIds).size).toBe(ruleIds.length);

    expect(JSON.parse(JSON.stringify(t))).toEqual(before);
  });

  it("returns copies so mutating the strategy does not change the template", () => {
    const t = STARTER_TEMPLATES[0];
    const s = createStrategyFromTemplate(t);

    expect(s.tags).not.toBe(t.tags);
    expect(s.rules).not.toBe(t.rulesRu);
    expect(s.riskLimit).not.toBe(t.riskLimit);
    expect(s.allowedSessions).not.toBe(t.allowedSessions);

    s.tags.push("NEW");
    s.allowedSessions?.push("other");
    if (s.riskLimit) s.riskLimit.value = 99;
    s.rules[0].text = "changed";

    expect(t.tags).toEqual(["SMC", "Sweep", "MSS", "FVG"]);
    expect(t.allowedSessions).toEqual(["london", "newyork"]);
    expect(t.riskLimit).toEqual({ type: "r", value: 1.0 });
    expect(t.rulesRu[0].text).toBe(
      "Снятие ликвидности с ключевого максимума/минимума (Sweep)"
    );
  });

  it("sets optional fields to null when the template does not define them", () => {
    const s = createStrategyFromTemplate(baseTemplate, "en");
    expect(s.riskLimit).toBeNull();
    expect(s.allowedSessions).toBeNull();
    expect(s.name).toBe("Test");
    expect(s.description).toBe("Description");
    expect(s.rules.map((r) => r.text)).toEqual(["Entry", "Risk"]);
    expect(s.rules).toHaveLength(2);
    expect(s.rules[0].id).not.toBe(s.rules[1].id);
  });
});

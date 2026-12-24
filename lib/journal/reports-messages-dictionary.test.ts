import { describe, it, expect } from "vitest";
import { reportsRu, reportsEn } from "./reports-messages";

const ruKeys = Object.keys(reportsRu).sort();
const enKeys = Object.keys(reportsEn).sort();
const placeholders = (text: string): string[] => text.match(/\{[A-Za-z_][A-Za-z0-9_]*\}/g) ?? [];
const CYRILLIC = /[\u0400-\u04FF]/;

describe("reports messages dictionaries", () => {
  it("has the same set of keys in Russian and English", () => {
    expect(ruKeys.length).toBeGreaterThan(0);
    expect(enKeys).toEqual(ruKeys);
  });

  it("has no empty or whitespace-only strings in either language", () => {
    for (const key of ruKeys) {
      const ru: unknown = reportsRu[key as keyof typeof reportsRu];
      const en: unknown = reportsEn[key as keyof typeof reportsEn];
      expect(typeof ru, `reportsRu.${key}`).toBe("string");
      expect(typeof en, `reportsEn.${key}`).toBe("string");
      expect((ru as string).trim().length, `reportsRu.${key}`).toBeGreaterThan(0);
      expect((en as string).trim().length, `reportsEn.${key}`).toBeGreaterThan(0);
    }
  });

  it("uses identical {placeholder} substitutions for every key", () => {
    for (const key of ruKeys) {
      const ru = reportsRu[key as keyof typeof reportsRu];
      const en = reportsEn[key as keyof typeof reportsEn];
      expect(placeholders(ru).sort(), `reportsRu.${key}`).toEqual(placeholders(en).sort());
    }
  });

  it("contains no Cyrillic characters in English texts", () => {
    for (const key of enKeys) {
      const value = reportsEn[key as keyof typeof reportsEn];
      expect(value, `reportsEn.${key}`).not.toMatch(CYRILLIC);
    }
  });
});

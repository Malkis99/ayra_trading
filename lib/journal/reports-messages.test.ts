import { describe, it, expect } from "vitest";
import { reportsRu, reportsEn } from "./reports-messages";

// Abbreviations that may legally be followed by a lowercase word.
const ALLOWED_ABBREVIATIONS = ["Макс."];

function lowercaseAfterSentenceEnd(text: string): string[] {
  const found: string[] = [];
  const re = /[.!?…]\s+([а-яё])/gu;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    const before = text.slice(0, index + 1);
    if (ALLOWED_ABBREVIATIONS.some((abbr) => before.endsWith(abbr))) continue;
    found.push(match[0]);
  }
  return found;
}

describe("reportsRu texts", () => {
  it("detects a lowercase letter after a sentence end", () => {
    expect(lowercaseAfterSentenceEnd("по открытию. денежный результат")).toEqual([". д"]);
    expect(lowercaseAfterSentenceEnd("по открытию. Денежный результат")).toEqual([]);
  });

  it("every sentence in reportsRu starts with a capital letter", () => {
    const offenders: string[] = [];
    for (const [key, value] of Object.entries(reportsRu)) {
      if (lowercaseAfterSentenceEnd(value).length > 0) offenders.push(key);
    }
    expect(offenders).toEqual([]);
  });

  it("methodText starts the sentence about net result with a capital letter", () => {
    expect(reportsRu.methodText).toContain("по открытию. Денежный результат уже чистый:");
    expect(reportsRu.methodText).not.toContain(". денежный");
  });

  it("ddHelp uses the genitive case after 'накопленного закрытого'", () => {
    expect(reportsRu.ddHelp).toContain("накопленного закрытого денежного результата.");
    expect(reportsRu.ddHelp).not.toContain("денежный результат.");
  });

  it("keeps the same keys in both languages", () => {
    expect(Object.keys(reportsEn).sort()).toEqual(Object.keys(reportsRu).sort());
  });
});

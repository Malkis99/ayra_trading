import { describe, expect, it } from "vitest";
import { validEditorNumber } from "./editor-number";

describe("validEditorNumber edge cases", () => {
  it("accepts a leading decimal point", () => {
    expect(validEditorNumber(".5")).toBe(true);
  });

  it("accepts a leading comma before digits and a dot", () => {
    expect(validEditorNumber(",1.2")).toBe(true);
  });

  it("accepts a leading dot before a comma-separated group", () => {
    expect(validEditorNumber(".1,2")).toBe(true);
  });

  it("handles both separators in either order", () => {
    expect(validEditorNumber("1,234,567.89")).toBe(true);
    expect(validEditorNumber("1.234.567,89")).toBe(true);
  });

  it("rejects a lone sign", () => {
    expect(validEditorNumber("-")).toBe(false);
    expect(validEditorNumber("+")).toBe(false);
  });

  it("rejects a lone comma", () => {
    expect(validEditorNumber(",")).toBe(false);
  });

  it("accepts digits separated by a narrow no-break space", () => {
    expect(validEditorNumber("1\u202F000")).toBe(true);
  });

  it("accepts a decimal comma with an exponent", () => {
    expect(validEditorNumber("1,5e3")).toBe(true);
  });

  it("accepts the largest finite number", () => {
    expect(validEditorNumber(Number.MAX_VALUE.toString())).toBe(true);
  });

  it("rejects overflow 1.8e308", () => {
    expect(validEditorNumber("1.8e308")).toBe(false);
  });
});

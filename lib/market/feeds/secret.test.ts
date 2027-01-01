import { describe, expect, it } from "vitest";
import { sameSecret } from "./secret";

describe("sameSecret", () => {
  it("accepts the exact secret", () => {
    expect(sameSecret("abc123", "abc123")).toBe(true);
    expect(sameSecret("s3cr3t-with-more-characters", "s3cr3t-with-more-characters")).toBe(true);
  });

  it("rejects a same-length secret with one differing character", () => {
    expect(sameSecret("abc124", "abc123")).toBe(false);
    expect(sameSecret("Xbc123", "abc123")).toBe(false);
  });

  it("rejects secrets of a different length, both shorter and longer", () => {
    expect(sameSecret("abc12", "abc123")).toBe(false);
    expect(sameSecret("abc1234", "abc123")).toBe(false);
    expect(sameSecret("", "abc123")).toBe(false);
    expect(sameSecret("abc123", "abc12")).toBe(false);
  });

  it("rejects any empty input", () => {
    expect(sameSecret("", "")).toBe(false);
    expect(sameSecret("abc123", "")).toBe(false);
    expect(sameSecret("", "abc123")).toBe(false);
  });

  it("compares Unicode secrets by their UTF-8 bytes", () => {
    expect(sameSecret("пароль-🔐", "пароль-🔐")).toBe(true);
    expect(sameSecret("пароль-🔐", "пароль-🔑")).toBe(false);
    // Identical after Unicode normalization, but different code points: must not match.
    expect(sameSecret("\u00e9", "e\u0301")).toBe(false);
  });
});

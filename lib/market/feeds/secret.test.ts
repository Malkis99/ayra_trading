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

  it("hashes UTF-8, so characters sharing one low byte stay different", () => {
    // U+043F and U+013F both end in 0x3F: a latin1/ascii/binary encoding of the input would make them equal.
    expect(sameSecret("\u043f", "\u013f")).toBe(false);
    expect(sameSecret("\u013f", "\u043f")).toBe(false);
    // The same rule on a full Cyrillic word of equal length: one letter differs, the secret must not match.
    expect(sameSecret("\u043f\u0430\u0440\u043e\u043b\u044c", "\u043f\u043e\u0440\u043e\u043b\u044c")).toBe(false);
    expect(sameSecret("\u043f\u0430\u0440\u043e\u043b\u044c", "\u043f\u0430\u0440\u043e\u043b\u044c")).toBe(true);
  });

  it("hashes UTF-8, not UTF-16 code units: unpaired surrogates both become U+FFFD", () => {
    // Node's UTF-8 encoder turns an unpaired surrogate into U+FFFD, so these three inputs hash the same.
    // Under a UTF-16 (utf16le/ucs2) encoding each code unit stays separate and this would return false.
    expect(sameSecret("\uD800", "\uD801")).toBe(true);
    expect(sameSecret("\uD800", "\uFFFD")).toBe(true);
    // A valid surrogate pair (real astral character) still differs from its unpaired half.
    expect(sameSecret("\uD83D\uDD10", "\uD83D")).toBe(false);
  });
});

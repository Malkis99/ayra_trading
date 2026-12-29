import { describe, expect, it } from "vitest";
import { editorInstant, editorTime } from "./editor-time";

describe("J2.1.1 offset half-hour civil times", () => {
  it("round-trips Asia/Kathmandu (+05:45) without losing precision", () => {
    const iso = "2026-11-20T23:59:58.123Z";
    expect(editorInstant(editorTime(iso, "Asia/Kathmandu"), iso, "Asia/Kathmandu")).toEqual({ iso });
    expect(editorTime(iso, "Asia/Kathmandu")).toBe("2026-11-21T05:44");
  });

  it("rejects the skipped minute in Australia/Lord_Howe on 2026-10-04", () => {
    expect(editorInstant("2026-10-04T02:15", undefined, "Australia/Lord_Howe")).toEqual({ error: "nonexistentTime" });
  });

  it("flags the repeated minute in Australia/Lord_Howe on 2026-04-05 as ambiguous without original", () => {
    expect(editorInstant("2026-04-05T01:45", undefined, "Australia/Lord_Howe")).toEqual({ error: "ambiguousTime" });
  });

  it("preserves original seconds and milliseconds on unchanged repeat time", () => {
    const original = "2026-04-04T14:45:12.345Z";
    const civil = editorTime(original, "Australia/Lord_Howe");
    expect(civil).toBe("2026-04-05T01:45");
    expect(editorInstant(civil, original, "Australia/Lord_Howe")).toEqual({ iso: original });
  });
});

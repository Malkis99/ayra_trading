import { describe, expect, it } from "vitest";
import { PRACTICE_SETS } from "@/content/academy/practice";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { PUBLISHED_MATERIAL_VERSIONS, PUBLISHED_TOPIC_IDS } from "@/content/academy/published";
import { MATERIALS } from "@/content/academy/materials";
import type { PracticeSet } from "@/content/academy/types";
import {
  addResult, clearDraft, draftOf, emptyProgress, lastFullResult, lastOlderResult, markStudied, MAX_PROGRESS_BYTES, MAX_RESULTS_PER_TOPIC,
  openDraft, overview, percentOf, PROGRESS_VERSION, readProgress, restoreDraft, saveDraft, serializeProgress, topicStatus, unmarkStudied,
  type AcademyProgress, type PracticeDraft, type PracticeResult,
} from "./progress";

// AC-4a Learning Progress, the pure model: what is stored, how a stored record is read back, what is counted.

const RISK = PRACTICE_SETS.find((s) => s.topic === "topic_risk_mgmt")!; // version 1.2, 6 tasks; the first one is numeric (0,34 lot)
const T = "2026-12-05T10:00:00.000Z";
const CATALOG = { materials: PUBLISHED_MATERIAL_VERSIONS, practice: PRACTICE_CATALOG };
const result = (over: Partial<PracticeResult> = {}): PracticeResult => ({
  id: "attempt-0001", setVersion: RISK.version, round: "all", finishedAt: T, total: 6, correct: 5, wrongIds: [RISK.tasks[2].id], ...over,
});
const draft = (over: Partial<PracticeDraft> = {}): PracticeDraft => ({
  id: "attempt-0002", setVersion: RISK.version, round: "all", ids: RISK.tasks.map((t) => t.id), index: 1,
  answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,34" } }, checked: [RISK.tasks[0].id], updatedAt: T, ...over,
});
const roundTrip = (p: AcademyProgress) => readProgress(serializeProgress(p));

describe("the light catalogs the progress counts against", () => {
  it("practice catalog versions and sizes match the practice files", () => {
    for (const c of PRACTICE_CATALOG) {
      const set = PRACTICE_SETS.find((s) => s.topic === c.topic)!;
      expect({ tasks: c.tasks, version: c.version }, c.topic).toEqual({ tasks: set.tasks.length, version: set.version });
    }
  });
  it("published material versions match the material files, one per published topic", () => {
    expect(Object.keys(PUBLISHED_MATERIAL_VERSIONS).sort()).toEqual([...PUBLISHED_TOPIC_IDS].sort());
    for (const m of MATERIALS) expect(PUBLISHED_MATERIAL_VERSIONS[m.topic], m.topic).toBe(m.version);
  });
});

describe("reading a stored record", () => {
  it("nothing stored is empty, and the empty record round-trips", () => {
    expect(readProgress(null)).toEqual({ status: "empty", progress: { version: 1, topics: {} } });
    expect(roundTrip(emptyProgress())).toEqual({ status: "ok", progress: emptyProgress(), dropped: 0 });
  });

  it("keeps a full record exactly", () => {
    let p = markStudied(emptyProgress(), "topic_risk_mgmt", "1.2", T);
    p = addResult(p, "topic_risk_mgmt", result());
    p = saveDraft(p, "topic_risk_mgmt", draft());
    expect(roundTrip(p)).toEqual({ status: "ok", progress: p, dropped: 0 });
  });

  it("text that is not JSON, or not this app's shape, is corrupt and shown as empty", () => {
    for (const raw of ["{", "null", "[]", "42", '"x"', '{"version":1}', '{"version":"1","topics":{}}', '{"version":0,"topics":{}}', '{"topics":{}}']) {
      expect(readProgress(raw), raw).toEqual({ status: "corrupt", progress: emptyProgress() });
    }
  });

  it("a record of a newer version is not read (and is never overwritten, see the store)", () => {
    expect(readProgress(JSON.stringify({ version: PROGRESS_VERSION + 1, topics: { topic_risk_mgmt: { anything: true } } })).status).toBe("future");
  });

  it("drops only the entries that fail the checks and counts them", () => {
    const raw = JSON.stringify({
      version: 1,
      topics: {
        topic_risk_mgmt: {
          studied: { at: T, materialVersion: "1.2" },
          results: [
            result(),
            result({ id: "attempt-0003", correct: 7 }), // more right than tasks
            result({ id: "attempt-0004", wrongIds: [] }), // wrong ids do not add up
            result(), // the same attempt twice
            { ...result({ id: "attempt-0005" }), finishedAt: "yesterday" },
          ],
          draft: { ...draft(), index: 9 }, // past the end
        },
        topic_drawdown: { studied: { at: "not a time", materialVersion: "1.1" }, results: [] },
        "../etc": { results: [] },
        topic_biases: "studied",
        topic_policy_rate: { results: "none" },
      },
    });
    const reading = readProgress(raw);
    expect(reading.status).toBe("ok");
    if (reading.status !== "ok") return;
    expect(reading.progress.topics).toEqual({ topic_risk_mgmt: { studied: { at: T, materialVersion: "1.2" }, results: [result()] } });
    expect(reading.dropped).toBe(9);
  });

  it("a draft's answers are checked too: unknown task, oversized text, a checked task without an answer", () => {
    const bad: unknown[] = [
      { ...draft(), answers: { "pr-elsewhere-01": { kind: "numeric", text: "1" } } },
      { ...draft(), answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "9".repeat(501) } } },
      { ...draft(), answers: {}, checked: [RISK.tasks[0].id] },
      { ...draft(), answers: { [RISK.tasks[1].id]: { kind: "choice", ids: ["<script>"] } } },
      { ...draft(), ids: [] },
      { ...draft(), id: "x" },
    ];
    for (const d of bad) {
      const reading = readProgress(JSON.stringify({ version: 1, topics: { topic_risk_mgmt: { results: [], draft: d } } }));
      expect(reading.status === "ok" && reading.progress.topics, JSON.stringify(d).slice(0, 80)).toEqual({});
    }
  });

  it("reads at most 200 topics", () => {
    const topics = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`topic_x${i}`, { studied: { at: T, materialVersion: "1.0" }, results: [] }]));
    const reading = readProgress(JSON.stringify({ version: 1, topics }));
    expect(reading.status === "ok" && Object.keys(reading.progress.topics).length).toBe(200);
    expect(reading.status === "ok" && reading.dropped).toBe(50);
  });
});

describe("changes", () => {
  it("marking studied keeps the material version and the time; removing the mark leaves no trace", () => {
    const p = markStudied(emptyProgress(), "topic_risk_mgmt", "1.2", T);
    expect(p.topics.topic_risk_mgmt).toEqual({ studied: { at: T, materialVersion: "1.2" }, results: [] });
    expect(unmarkStudied(p, "topic_risk_mgmt")).toEqual(emptyProgress());
    expect(() => markStudied(emptyProgress(), "risk; drop", "1.0", T)).toThrow();
  });

  it("a result is recorded once per attempt, takes its draft along and keeps another attempt's draft", () => {
    let p = saveDraft(emptyProgress(), "topic_risk_mgmt", draft({ id: "attempt-0001" }));
    p = addResult(p, "topic_risk_mgmt", result());
    expect(p.topics.topic_risk_mgmt.draft).toBeUndefined();
    p = addResult(p, "topic_risk_mgmt", result({ correct: 6, wrongIds: [] }));
    expect(p.topics.topic_risk_mgmt.results).toEqual([result()]); // the same attempt saved again by another tab
    p = saveDraft(p, "topic_risk_mgmt", draft());
    p = addResult(p, "topic_risk_mgmt", result({ id: "attempt-0009" }));
    expect(p.topics.topic_risk_mgmt.draft?.id).toBe("attempt-0002");
  });

  it("a finished attempt is not reopened as a draft by a late save", () => {
    const p = addResult(emptyProgress(), "topic_risk_mgmt", result({ id: "attempt-0002" }));
    expect(saveDraft(p, "topic_risk_mgmt", draft()).topics.topic_risk_mgmt.draft).toBeUndefined();
  });

  it("keeps the latest 10 results per topic", () => {
    let p = emptyProgress();
    for (let i = 0; i < 15; i++) p = addResult(p, "topic_risk_mgmt", result({ id: `attempt-${String(i).padStart(4, "0")}`, finishedAt: `2026-12-${String(i + 1).padStart(2, "0")}T10:00:00.000Z` }));
    expect(p.topics.topic_risk_mgmt.results).toHaveLength(MAX_RESULTS_PER_TOPIC);
    expect(p.topics.topic_risk_mgmt.results[0].id).toBe("attempt-0005");
  });

  it("clears a draft only when it is still the same attempt", () => {
    const p = saveDraft(emptyProgress(), "topic_risk_mgmt", draft());
    expect(clearDraft(p, "topic_risk_mgmt", "attempt-9999")).toEqual(p);
    expect(clearDraft(p, "topic_risk_mgmt", "attempt-0002")).toEqual(emptyProgress());
  });

  it("refuses to store an invalid draft or result", () => {
    expect(() => saveDraft(emptyProgress(), "topic_risk_mgmt", draft({ index: 6 }))).toThrow();
    expect(() => addResult(emptyProgress(), "topic_risk_mgmt", result({ total: 0, correct: 0, wrongIds: [] }))).toThrow();
  });

  it("never serializes past the size limit: the oldest results go first", () => {
    let p = emptyProgress();
    const ids = Array.from({ length: 40 }, (_, i) => `pr-risk-mgmt-${String(i).padStart(2, "0")}`);
    for (let topic = 0; topic < 199; topic++) {
      for (let r = 0; r < 10; r++) {
        p = addResult(p, `topic_t${topic}`, { id: `attempt-${topic}-${r}`.padEnd(12, "0"), setVersion: "1.0", round: "all", finishedAt: `2026-11-${String(r + 1).padStart(2, "0")}T00:00:00.000Z`, total: 40, correct: 0, wrongIds: ids });
      }
    }
    const text = serializeProgress(p)!;
    expect(text.length).toBeLessThanOrEqual(MAX_PROGRESS_BYTES);
    const kept = readProgress(text);
    expect(kept.status).toBe("ok");
    // whatever was dropped was older than anything kept
    const finished = Object.values(kept.progress.topics).flatMap((e) => e.results.map((r) => r.finishedAt)).sort();
    expect(finished[0] >= "2026-11-01").toBe(true);
    expect(Object.values(kept.progress.topics).every((e) => e.results.length >= 1)).toBe(true);
  });
});

describe("an unfinished attempt", () => {
  it("opening a practice records nothing: no answer, no draft", () => {
    expect(draftOf({ id: "attempt-0002", round: "all", ids: RISK.tasks.map((t) => t.id), index: 0, answers: {}, verdicts: {} }, RISK.version, T)).toBeNull();
  });

  it("restores the answers and checks the saved ones again, never trusting a stored verdict", () => {
    const restored = restoreDraft(draft(), RISK)!;
    expect(restored.index).toBe(1);
    expect(restored.answers).toEqual(draft().answers);
    expect(restored.verdicts).toEqual({ [RISK.tasks[0].id]: { correct: true } });
    const wrong = restoreDraft(draft({ answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,35" } } }), RISK)!;
    expect(wrong.verdicts[RISK.tasks[0].id].correct).toBe(false);
  });

  it("is not restored after the set changed version or lost a task", () => {
    expect(restoreDraft(draft({ setVersion: "1.1" }), RISK)).toBeNull();
    const shorter: PracticeSet = { ...RISK, tasks: RISK.tasks.slice(1) };
    expect(restoreDraft(draft(), shorter)).toBeNull();
    expect(restoreDraft(undefined, RISK)).toBeNull();
  });
});

describe("what the interface shows", () => {
  it("statuses: not started, in progress (a draft or a result, no mark), studied (the person's mark only)", () => {
    expect(topicStatus(undefined)).toBe("notStarted");
    expect(topicStatus({ results: [], draft: draft() })).toBe("inProgress");
    expect(topicStatus({ results: [result()] })).toBe("inProgress");
    expect(topicStatus({ results: [], studied: { at: T, materialVersion: "1.0" } })).toBe("studied");
  });

  it("the last result is the latest full round of the current version; a mistakes round is history only", () => {
    const entry = { results: [result({ id: "attempt-0001", correct: 4, wrongIds: [RISK.tasks[2].id, RISK.tasks[3].id] }), result({ id: "attempt-0002" }), result({ id: "attempt-0003", round: "mistakes", total: 1, correct: 1, wrongIds: [] })] };
    expect(lastFullResult(entry, RISK.version)?.id).toBe("attempt-0002");
    expect(lastFullResult(entry, "9.9")).toBeUndefined();
    expect(lastOlderResult(entry, "9.9")?.id).toBe("attempt-0002");
    expect(openDraft({ results: [], draft: draft() }, "9.9")).toBeUndefined();
  });

  it("counts against the published materials and sets only, with honest percentages", () => {
    let p = emptyProgress();
    expect(overview(p, CATALOG)).toEqual({ materials: { done: 0, total: 12 }, practice: { done: 0, total: 12 }, answers: { correct: 0, wrong: 0 }, inProgress: [] });
    p = markStudied(p, "topic_risk_mgmt", "1.2", T);
    p = markStudied(p, "topic_unpublished_one", "1.0", T); // stored, never counted
    p = addResult(p, "topic_risk_mgmt", result());
    p = addResult(p, "topic_drawdown", result({ setVersion: "1.0", total: 5, correct: 5, wrongIds: [] })); // an earlier version
    p = saveDraft(p, "topic_journal", { ...draft(), setVersion: "1.1", ids: ["pr-journal-01"], index: 0, answers: { "pr-journal-01": { kind: "choice", ids: ["a"] } }, checked: [] });
    const o = overview(p, CATALOG);
    expect(o).toEqual({ materials: { done: 1, total: 12 }, practice: { done: 1, total: 12 }, answers: { correct: 5, wrong: 1 }, inProgress: ["topic_journal"] });
    expect(percentOf(o.materials)).toBe(8);
    expect(percentOf({ done: 11, total: 12 })).toBe(91);
    expect(percentOf({ done: 12, total: 12 })).toBe(100);
    expect(percentOf({ done: 0, total: 0 })).toBeNull();
    expect(overview(p, CATALOG, (id) => id === "topic_risk_mgmt" || id === "topic_drawdown").practice).toEqual({ done: 1, total: 2 });
  });
});

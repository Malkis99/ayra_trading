import { describe, expect, it } from "vitest";
import { PRACTICE_SETS } from "@/content/academy/practice";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { PUBLISHED_MATERIAL_VERSIONS, PUBLISHED_TOPIC_IDS } from "@/content/academy/published";
import { MATERIALS } from "@/content/academy/materials";
import type { PracticeSet } from "@/content/academy/types";
import {
  draftOf, dropDraft, emptyProgress, finishAttempt, lastFullResult, lastOlderResult, markStudied, MAX_PROGRESS_BYTES, MAX_RESULTS_PER_TOPIC,
  MAX_STORED_ANSWER, MAX_TOPICS, openDraft, overview, percentOf, ProgressConflict, ProgressFull, PROGRESS_VERSION, putDraft, readProgress, restoreDraft, serializeProgress,
  topicStatus, unmarkStudied, validDraftFor, type AcademyProgress, type PracticeDraft, type PracticeResult, type TopicProgress,
} from "./progress";
import type { Answer } from "./practice";

// AC-4a Learning Progress, the pure model: what is stored, how a stored record is read back, what is counted.

const RISK = PRACTICE_SETS.find((s) => s.topic === "topic_risk_mgmt")!; // version 1.2, 6 tasks; the first one is numeric (0,34 lot)
const T = "2026-12-05T10:00:00.000Z";
const CATALOG = { materials: PUBLISHED_MATERIAL_VERSIONS, practice: PRACTICE_CATALOG };
const RISK_INFO = { tasks: 6, version: "1.2" };
const result = (over: Partial<PracticeResult> = {}): PracticeResult => ({
  id: "attempt-0001", setVersion: RISK.version, round: "all", finishedAt: T, total: 6, correct: 5, wrongIds: [RISK.tasks[2].id], ...over,
});
const draft = (over: Partial<PracticeDraft> = {}): PracticeDraft => ({
  id: "attempt-0002", rev: 1, setVersion: RISK.version, round: "all", ids: RISK.tasks.map((t) => t.id), index: 1,
  answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,34" } }, checked: [RISK.tasks[0].id], updatedAt: T, ...over,
});
const roundTrip = (p: AcademyProgress) => readProgress(serializeProgress(p));
/** A record holding exactly this topic entry (as another tab, an older build or a damaged store could leave it). */
const stored = (entry: TopicProgress, topic = "topic_risk_mgmt"): AcademyProgress => ({ version: 1, topics: { [topic]: entry } });
const withResults = (p: AcademyProgress, topic: string, results: PracticeResult[]): AcademyProgress =>
  ({ ...p, topics: { ...p.topics, [topic]: { ...(p.topics[topic] ?? {}), results: [...(p.topics[topic]?.results ?? []), ...results] } } });
/** Every task of the risk set answered right (0,34 lot · 1,17 R · 40% · 14,5 $ · b · a+b). */
const RIGHT: Record<string, Answer> = {
  "pr-risk-mgmt-01": { kind: "numeric", text: "0,34" }, "pr-risk-mgmt-02": { kind: "numeric", text: "1,17" }, "pr-risk-mgmt-03": { kind: "numeric", text: "40" },
  "pr-risk-mgmt-04": { kind: "numeric", text: "14,5" }, "pr-risk-mgmt-05": { kind: "choice", ids: ["b"] }, "pr-risk-mgmt-06": { kind: "choice", ids: ["a", "b"] },
};
const IDS = RISK.tasks.map((t) => t.id);
/** The whole round answered and checked, the last task current. */
const complete = (over: Partial<PracticeDraft> = {}): PracticeDraft => draft({ index: 5, answers: { ...RIGHT }, checked: [...IDS], ...over });
const { rev: _rev, ...unsaved } = draft();
const conflict = (fn: () => unknown) => expect(fn).toThrow(ProgressConflict);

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
    p = withResults(p, "topic_risk_mgmt", [result()]);
    p = putDraft(p, "topic_risk_mgmt", unsaved, null);
    expect(p.topics.topic_risk_mgmt.draft?.rev).toBe(1);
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

  it("the version is read before the shape: any object with a whole version above ours is a newer record, whatever else it holds", () => {
    const newer = [
      { version: 2, records: {} },
      { version: 2 },
      { version: 3, topics: "moved elsewhere" },
      { version: 2, topics: [], data: { compressed: "…" } },
      { version: 9007199254740991, anything: [1, 2, 3] },
    ];
    for (const record of newer) expect(readProgress(JSON.stringify(record)).status, JSON.stringify(record)).toBe("future");
    // not a whole number above ours: not a newer record, just not readable
    for (const raw of ['{"version":1.5,"topics":{}}', '{"version":"2","topics":{}}', '{"version":-2}', '[{"version":2}]', '{"version":1e400}']) {
      expect(readProgress(raw).status, raw).toBe("corrupt");
    }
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
      { ...draft(), answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "9".repeat(MAX_STORED_ANSWER + 1) } } },
      { ...draft(), rev: 0 },
      { ...draft(), rev: "1" },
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

  it("keeps the latest 10 results per topic, the oldest dropped first", () => {
    let p = emptyProgress();
    for (let i = 0; i < 15; i++) {
      const id = `attempt-${String(i).padStart(4, "0")}`;
      p = putDraft(p, "topic_risk_mgmt", { ...complete({ id }), rev: undefined } as unknown as Omit<PracticeDraft, "rev">, null);
      p = finishAttempt(p, RISK, { id, rev: 1 }, `2026-12-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`);
    }
    expect(p.topics.topic_risk_mgmt.results).toHaveLength(MAX_RESULTS_PER_TOPIC);
    expect(p.topics.topic_risk_mgmt.results[0].id).toBe("attempt-0005");
  });

  it("the 200-topic limit is the same for reading and writing: a 201st topic is refused, never written and then dropped", () => {
    let p = emptyProgress();
    for (let i = 0; i < MAX_TOPICS - 1; i++) p = markStudied(p, `topic_t${i}`, "1.0", T);
    // 199 → 200: still fits, and the record is read back whole
    p = markStudied(p, "topic_t199", "1.0", T);
    expect(Object.keys(p.topics)).toHaveLength(MAX_TOPICS);
    const at200 = readProgress(serializeProgress(p));
    expect(at200).toMatchObject({ status: "ok", dropped: 0 });
    expect(Object.keys(at200.progress.topics)).toHaveLength(MAX_TOPICS);
    // a 201st topic in any way (mark, draft) is refused; the progress object is not changed
    const before = JSON.stringify(p);
    expect(() => markStudied(p, "topic_new", "1.0", T)).toThrow(ProgressFull);
    expect(() => putDraft(p, "topic_risk_mgmt", unsaved, null)).toThrow(ProgressFull);
    expect(JSON.stringify(p)).toBe(before);
    // the topics already there still change, and removing one makes room again
    expect(markStudied(p, "topic_t0", "1.1", T).topics.topic_t0.studied?.materialVersion).toBe("1.1");
    const freed = unmarkStudied(p, "topic_t0");
    expect(Object.keys(markStudied(freed, "topic_new", "1.0", T).topics)).toHaveLength(MAX_TOPICS);
    // a record of more topics than the limit is never serialized
    expect(serializeProgress({ ...p, topics: { ...p.topics, topic_extra: { results: [], studied: { at: T, materialVersion: "1.0" } } } })).toBeNull();
  });

  it("refuses to store an invalid draft", () => {
    expect(() => putDraft(emptyProgress(), "topic_risk_mgmt", { ...unsaved, index: 6 }, null)).toThrow();
  });
  it("never serializes past the size limit: the oldest results go first", () => {
    let p = emptyProgress();
    const ids = Array.from({ length: 40 }, (_, i) => `pr-risk-mgmt-${String(i).padStart(2, "0")}`);
    for (let topic = 0; topic < 199; topic++) {
      p = withResults(p, `topic_t${topic}`, Array.from({ length: 10 }, (_, r) => (
        { id: `attempt-${topic}-${r}`.padEnd(12, "0"), setVersion: "1.0", round: "all" as const, finishedAt: `2026-11-${String(r + 1).padStart(2, "0")}T00:00:00.000Z`, total: 40, correct: 0, wrongIds: ids }
      )));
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

describe("saving an attempt over the revision a tab knows (a stale tab never overwrites a newer state)", () => {
  const TOPIC = "topic_risk_mgmt";
  const first = () => putDraft(emptyProgress(), TOPIC, unsaved, null);

  it("each save raises the revision by one", () => {
    let p = first();
    p = putDraft(p, TOPIC, { ...unsaved, index: 2 }, { id: unsaved.id, rev: 1 });
    expect(p.topics[TOPIC].draft).toMatchObject({ rev: 2, index: 2 });
  });

  it("position: a tab that is one step behind cannot move the attempt back", () => {
    const p = putDraft(first(), TOPIC, { ...unsaved, index: 2 }, { id: unsaved.id, rev: 1 }); // tab A moved on (rev 2)
    conflict(() => putDraft(p, TOPIC, { ...unsaved, index: 1 }, { id: unsaved.id, rev: 1 })); // tab B still at rev 1
    expect(p.topics[TOPIC].draft?.index).toBe(2);
  });

  it("answers and a repeated check: an older tab's answer never replaces the newer one", () => {
    const newer = { ...unsaved, answers: { [IDS[0]]: { kind: "numeric" as const, text: "0,34" } } };
    const p = putDraft(first(), TOPIC, newer, { id: unsaved.id, rev: 1 });
    conflict(() => putDraft(p, TOPIC, { ...unsaved, answers: { [IDS[0]]: { kind: "numeric", text: "0,35" } } }, { id: unsaved.id, rev: 1 }));
    conflict(() => putDraft(p, TOPIC, { ...unsaved, checked: [] , index: 0 }, { id: unsaved.id, rev: 1 }));
  });

  it("two tabs on the same practice: both restored rev 1, the first save wins, the second gets a conflict", () => {
    const p = first();
    const tabA = putDraft(p, TOPIC, { ...unsaved, index: 2 }, { id: unsaved.id, rev: 1 });
    conflict(() => putDraft(tabA, TOPIC, { ...unsaved, index: 1, answers: {}, checked: [] }, { id: unsaved.id, rev: 1 }));
  });

  it("a new attempt does not replace another attempt saved meanwhile, unless the page said that one cannot be continued", () => {
    const p = first();
    conflict(() => putDraft(p, TOPIC, { ...unsaved, id: "attempt-0003" }, null));
    expect(putDraft(p, TOPIC, { ...unsaved, id: "attempt-0003" }, null, { id: unsaved.id, rev: 1 }).topics[TOPIC].draft?.id).toBe("attempt-0003");
    conflict(() => putDraft(p, TOPIC, { ...unsaved, id: "attempt-0003" }, null, { id: unsaved.id, rev: 7 })); // not the draft that was shown
  });

  it("«Start over» removes only the attempt shown; another revision or attempt is a conflict, nothing stored is fine", () => {
    const p = first();
    expect(dropDraft(p, TOPIC, { id: unsaved.id, rev: 1 })).toEqual(emptyProgress());
    conflict(() => dropDraft(p, TOPIC, { id: unsaved.id, rev: 2 }));
    conflict(() => dropDraft(p, TOPIC, { id: "attempt-0009", rev: 1 }));
    expect(dropDraft(emptyProgress(), TOPIC, { id: unsaved.id, rev: 1 })).toEqual(emptyProgress());
  });
});

describe("finishing an attempt (counted once, from what is stored)", () => {
  const TOPIC = "topic_risk_mgmt";
  const saved = (d: PracticeDraft = complete()) => stored({ results: [], draft: d });

  it("records the result from the stored answers and consumes the draft", () => {
    const p = finishAttempt(saved(complete({ answers: { ...RIGHT, [IDS[1]]: { kind: "numeric", text: "1,2" } } })), RISK, { id: "attempt-0002", rev: 1 }, T);
    expect(p.topics[TOPIC].draft).toBeUndefined();
    expect(p.topics[TOPIC].results).toEqual([{ id: "attempt-0002", setVersion: "1.2", round: "all", finishedAt: T, total: 6, correct: 5, wrongIds: [IDS[1]] }]);
  });

  it("a second finish of the same attempt (another tab, a late retry) is a conflict, not a second result", () => {
    const once = finishAttempt(saved(), RISK, { id: "attempt-0002", rev: 1 }, T);
    conflict(() => finishAttempt(once, RISK, { id: "attempt-0002", rev: 1 }, T));
  });

  it("…even after the first result left the bounded history (dedupe does not depend on the history)", () => {
    let p = finishAttempt(saved(), RISK, { id: "attempt-0002", rev: 1 }, T);
    p = withResults(p, TOPIC, Array.from({ length: 12 }, (_, i) => result({ id: `attempt-x${String(i).padStart(4, "0")}` })));
    p = { ...p, topics: { [TOPIC]: { ...p.topics[TOPIC], results: p.topics[TOPIC].results.slice(-MAX_RESULTS_PER_TOPIC) } } };
    expect(p.topics[TOPIC].results.some((r) => r.id === "attempt-0002")).toBe(false);
    conflict(() => finishAttempt(p, RISK, { id: "attempt-0002", rev: 1 }, T));
    conflict(() => putDraft(withResults(emptyProgress(), TOPIC, [result({ id: "attempt-0002" })]), TOPIC, unsaved, null)); // nor reopened as a draft
  });

  it("a stale revision, or an attempt that is not complete, is not finished", () => {
    conflict(() => finishAttempt(saved(), RISK, { id: "attempt-0002", rev: 2 }, T));
    conflict(() => finishAttempt(saved(complete({ checked: IDS.slice(0, 5) })), RISK, { id: "attempt-0002", rev: 1 }, T));
    conflict(() => finishAttempt(stored({ results: [] }), RISK, { id: "attempt-0002", rev: 1 }, T));
  });

  it("a damaged «full» draft of one task is never counted as a full set of six", () => {
    const one = draft({ ids: [IDS[0]], index: 0, answers: { [IDS[0]]: RIGHT[IDS[0]] }, checked: [IDS[0]] });
    conflict(() => finishAttempt(saved(one), RISK, { id: "attempt-0002", rev: 1 }, T));
  });
});

describe("a stored draft must be an honest state of the current set", () => {
  const ok = (d: PracticeDraft) => validDraftFor(d, RISK) !== null;

  it("a real state passes: a full round in order, a mistakes round in order, the current task answered or not", () => {
    expect(ok(draft())).toBe(true);
    expect(ok(complete())).toBe(true);
    expect(ok(draft({ index: 1, answers: { ...draft().answers, [IDS[1]]: { kind: "numeric", text: "1" } } }))).toBe(true);
    expect(ok(draft({ round: "mistakes", ids: [IDS[1], IDS[4]], index: 0, answers: {}, checked: [] }))).toBe(true);
  });

  it("ids: a full round is exactly the set's tasks in order; a mistakes round only tasks of the set, in order", () => {
    expect(ok(draft({ ids: IDS.slice(0, 1), index: 0 }))).toBe(false);
    expect(ok(draft({ ids: [...IDS].reverse(), index: 0, answers: {}, checked: [] }))).toBe(false);
    expect(ok(draft({ ids: [...IDS.slice(0, 5), "pr-risk-mgmt-99"] }))).toBe(false);
    expect(ok(draft({ round: "mistakes", ids: [IDS[4], IDS[1]], index: 0, answers: {}, checked: [] }))).toBe(false);
    expect(ok(draft({ round: "mistakes", ids: ["pr-psychology-01"], index: 0, answers: {}, checked: [] }))).toBe(false);
  });

  it("order of work: every task before the current one checked, nothing answered or checked after it", () => {
    expect(ok(draft({ index: 2 }))).toBe(false); // task 2 skipped
    expect(ok(draft({ index: 0, answers: { [IDS[3]]: RIGHT[IDS[3]] }, checked: [] }))).toBe(false);
    expect(ok(draft({ index: 0, answers: { ...RIGHT }, checked: [IDS[5]] }))).toBe(false);
  });

  it("answers: of the task's kind, with that task's choices, one choice for a single-answer task; checked ones answered", () => {
    expect(ok(draft({ answers: { [IDS[0]]: { kind: "choice", ids: ["a"] } } }))).toBe(false);
    expect(ok(complete({ answers: { ...RIGHT, [IDS[4]]: { kind: "choice", ids: ["z"] } } }))).toBe(false);
    expect(ok(complete({ answers: { ...RIGHT, [IDS[4]]: { kind: "choice", ids: ["a", "b"] } } }))).toBe(false);
    expect(ok(complete({ answers: { ...RIGHT, [IDS[0]]: { kind: "numeric", text: "  " } } }))).toBe(false);
  });

  it("a set of another version is not continued", () => {
    expect(ok(draft({ setVersion: "1.1" }))).toBe(false);
  });
});

describe("an unfinished attempt", () => {
  it("opening a practice records nothing: no answer, no draft", () => {
    expect(draftOf({ id: "attempt-0002", round: "all", ids: RISK.tasks.map((t) => t.id), index: 0, answers: {}, verdicts: {} }, RISK.version, T)).toBeNull();
  });

  it("restores the answers and checks the saved ones again, never trusting a stored verdict", () => {
    const restored = restoreDraft(draft(), RISK)!;
    expect(restored.index).toBe(1);
    expect(restored.rev).toBe(1);
    expect(restored.answers).toEqual(draft().answers);
    expect(restored.verdicts).toEqual({ [RISK.tasks[0].id]: { correct: true } });
    const wrong = restoreDraft(draft({ answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,35" } } }), RISK)!;
    expect(wrong.verdicts[RISK.tasks[0].id].correct).toBe(false);
  });

  it("an over-long answer is kept over-long (one character past the limit), never cut to another, maybe right, number", () => {
    const pasted = "0,34" + " ".repeat(497) + "9".repeat(4000); // 0,34 followed by more text: too long as a whole
    const d = draftOf({ id: "attempt-0002", round: "all", ids: IDS, index: 0, answers: { [IDS[0]]: { kind: "numeric", text: pasted } }, verdicts: {} }, RISK.version, T)!;
    const text = (d.answers[IDS[0]] as { text: string }).text;
    expect(text.length).toBe(MAX_STORED_ANSWER);
    const back = restoreDraft({ ...d, rev: 1, index: 1, checked: [IDS[0]] }, RISK)!;
    expect(back.verdicts[IDS[0]]).toEqual({ correct: false, outOfRange: true });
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
    expect(lastFullResult(entry, RISK_INFO)?.id).toBe("attempt-0002");
    expect(lastFullResult(entry, { tasks: 6, version: "9.9" })).toBeUndefined();
    expect(lastOlderResult(entry, { tasks: 6, version: "9.9" })?.id).toBe("attempt-0002");
    expect(openDraft({ results: [], draft: draft() }, "9.9")).toBeUndefined();
  });

  it("a stored «full» result with another number of tasks than the set is damaged and not counted", () => {
    const entry = { results: [result({ id: "attempt-0001" }), result({ id: "attempt-0002", total: 1, correct: 1, wrongIds: [] })] };
    expect(lastFullResult(entry, RISK_INFO)?.id).toBe("attempt-0001");
    const p = stored({ results: [result({ id: "attempt-0002", total: 1, correct: 1, wrongIds: [] })] });
    expect(overview(p, CATALOG).practice.done).toBe(0);
    expect(overview(p, CATALOG).answers).toEqual({ correct: 0, wrong: 0 });
  });

  it("counts against the published materials and sets only, with honest percentages", () => {
    let p = emptyProgress();
    expect(overview(p, CATALOG)).toEqual({ materials: { done: 0, total: 12 }, practice: { done: 0, total: 12 }, answers: { correct: 0, wrong: 0 }, inProgress: [] });
    p = markStudied(p, "topic_risk_mgmt", "1.2", T);
    p = markStudied(p, "topic_unpublished_one", "1.0", T); // stored, never counted
    p = withResults(p, "topic_risk_mgmt", [result()]);
    p = withResults(p, "topic_drawdown", [result({ setVersion: "1.0", total: 5, correct: 5, wrongIds: [] })]); // an earlier version
    p = putDraft(p, "topic_journal", { ...unsaved, setVersion: "1.1", ids: ["pr-journal-01"], index: 0, answers: { "pr-journal-01": { kind: "choice", ids: ["a"] } }, checked: [] }, null);
    const o = overview(p, CATALOG);
    expect(o).toEqual({ materials: { done: 1, total: 12 }, practice: { done: 1, total: 12 }, answers: { correct: 5, wrong: 1 }, inProgress: ["topic_journal"] });
    expect(percentOf(o.materials)).toBe(8);
    expect(percentOf({ done: 11, total: 12 })).toBe(91);
    expect(percentOf({ done: 12, total: 12 })).toBe(100);
    expect(percentOf({ done: 0, total: 0 })).toBeNull();
    expect(overview(p, CATALOG, (id) => id === "topic_risk_mgmt" || id === "topic_drawdown").practice).toEqual({ done: 1, total: 2 });
  });
});

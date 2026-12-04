import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStorage } from "./index";
import { deleteAccountDeviceData } from "./account-erase";
import { deleteGuestData, exportGuestData } from "./profile-transfer";
import { ACADEMY_PROGRESS_BACKUP_KEY, ACADEMY_PROGRESS_KEY, readAcademyProgress, subscribeAcademyProgress, updateAcademyProgress } from "./academy-progress";
import { addResult, markStudied, saveDraft, type PracticeResult } from "@/lib/academy/progress";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import "fake-indexeddb/auto";

// AC-4a: Academy progress in the browser storage of one device, per storage space (integration with AppStorage).

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const T = "2026-12-05T10:00:00.000Z";
const mark = (topic = "topic_risk_mgmt") => (p: Parameters<typeof markStudied>[0]) => markStudied(p, topic, "1.2", T);
const studied = (space: string) => Object.keys(readAcademyProgress(space).reading.progress.topics);
const result: PracticeResult = { id: "attempt-0001", setVersion: "1.2", round: "all", finishedAt: T, total: 6, correct: 6, wrongIds: [] };

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
});
afterEach(() => { vi.restoreAllMocks(); });

describe("one record per space", () => {
  it("guest, account A and account B each keep their own progress under their own key", () => {
    expect(updateAcademyProgress("guest", mark("topic_biases")).ok).toBe(true);
    AppStorage.setUserId(A);
    expect(updateAcademyProgress(`account:${A}`, mark("topic_risk_mgmt")).ok).toBe(true);
    AppStorage.setUserId(B);
    expect(updateAcademyProgress(`account:${B}`, mark("topic_drawdown")).ok).toBe(true);
    expect(studied("guest")).toEqual(["topic_biases"]);
    expect(studied(`account:${A}`)).toEqual(["topic_risk_mgmt"]);
    expect(studied(`account:${B}`)).toEqual(["topic_drawdown"]);
    expect(localStorage.getItem(ACADEMY_PROGRESS_KEY)).toContain("topic_biases");
    expect(localStorage.getItem(`ayra:${A}:${ACADEMY_PROGRESS_KEY}`)).toContain("topic_risk_mgmt");
    expect(localStorage.getItem(`ayra:${B}:${ACADEMY_PROGRESS_KEY}`)).toContain("topic_drawdown");
  });

  it("a write bound to a space that is no longer active is refused and changes nothing (A → B → A cannot be mixed up)", () => {
    AppStorage.setUserId(B);
    expect(updateAcademyProgress(`account:${A}`, mark())).toEqual({ ok: false, reason: "space" });
    expect(updateAcademyProgress("guest", mark())).toEqual({ ok: false, reason: "space" });
    expect(localStorage.length).toBe(1); // only the storage schema tag of AppStorage itself, if any
    expect(studied(`account:${A}`)).toEqual([]);
  });

  it("an account deleted on this device is never written again", () => {
    AppStorage.setUserId(A);
    AppStorage.markAccountDeleted(A);
    expect(updateAcademyProgress(`account:${A}`, mark())).toEqual({ ok: false, reason: "deleted" });
    expect(localStorage.getItem(`ayra:${A}:${ACADEMY_PROGRESS_KEY}`)).toBeNull();
  });

  it("erasing an account's copy on this device takes its progress, and only its progress", async () => {
    AppStorage.setUserId(A);
    updateAcademyProgress(`account:${A}`, mark());
    AppStorage.setUserId(B);
    updateAcademyProgress(`account:${B}`, mark());
    await deleteAccountDeviceData(A);
    expect(localStorage.getItem(`ayra:${A}:${ACADEMY_PROGRESS_KEY}`)).toBeNull();
    expect(studied(`account:${B}`)).toEqual(["topic_risk_mgmt"]);
  });

  it("the guest's export carries the guest's progress, and erasing the guest profile removes it", async () => {
    updateAcademyProgress("guest", mark());
    const exported = await exportGuestData();
    expect(JSON.stringify(exported)).toContain(ACADEMY_PROGRESS_KEY);
    AppStorage.setUserId(A);
    await deleteGuestData();
    expect(localStorage.getItem(ACADEMY_PROGRESS_KEY)).toBeNull();
  });
});

describe("no false progress when storage fails", () => {
  it("a full or blocked storage refuses the write and leaves the stored record as it was", () => {
    updateAcademyProgress("guest", mark("topic_biases"));
    const before = localStorage.getItem(ACADEMY_PROGRESS_KEY);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(updateAcademyProgress("guest", mark("topic_drawdown"))).toEqual({ ok: false, reason: "unavailable" });
    vi.restoreAllMocks();
    expect(localStorage.getItem(ACADEMY_PROGRESS_KEY)).toBe(before);
    expect(studied("guest")).toEqual(["topic_biases"]);
  });

  it("a write that does not read back the same is not reported saved", () => {
    const realGet = Storage.prototype.getItem;
    let reads = 0;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) {
      reads++;
      return reads === 2 ? "something else" : realGet.call(this, key);
    });
    expect(updateAcademyProgress("guest", mark())).toEqual({ ok: false, reason: "unavailable" });
  });

  it("storage that cannot be read at all is reported unavailable and nothing is shown", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("denied", "SecurityError"); });
    expect(readAcademyProgress("guest")).toMatchObject({ available: false, reading: { status: "empty" } });
    expect(updateAcademyProgress("guest", mark())).toEqual({ ok: false, reason: "unavailable" });
  });

  it("a change that cannot fit even after dropping every old result is refused, and the stored record stays", () => {
    updateAcademyProgress("guest", (p) => addResult(mark("topic_biases")(p), "topic_risk_mgmt", result));
    const before = localStorage.getItem(ACADEMY_PROGRESS_KEY);
    const ids = Array.from({ length: 50 }, (_, i) => `pr-risk-mgmt-${String(i).padStart(2, "0")}`);
    const answers = Object.fromEntries(ids.map((id) => [id, { kind: "numeric" as const, text: "9".repeat(500) }]));
    // 12 unfinished attempts of 50 long answers each are far over the limit and hold no result that could be dropped
    const tooMuch = (p: Parameters<typeof markStudied>[0]) => {
      let next = p;
      for (let i = 0; i < 12; i++) next = saveDraft(next, `topic_big${i}`, { id: `attempt-big-${i}`, setVersion: "1.0", round: "all", ids, index: 0, answers, checked: [], updatedAt: T });
      return next;
    };
    expect(updateAcademyProgress("guest", tooMuch)).toEqual({ ok: false, reason: "full" });
    expect(localStorage.getItem(ACADEMY_PROGRESS_KEY)).toBe(before);
  });
});

describe("safe recovery", () => {
  it("an unreadable record is shown empty and set aside as a backup before the first new write", () => {
    localStorage.setItem(ACADEMY_PROGRESS_KEY, "{broken");
    expect(readAcademyProgress("guest").reading.status).toBe("corrupt");
    expect(updateAcademyProgress("guest", mark()).ok).toBe(true);
    expect(localStorage.getItem(ACADEMY_PROGRESS_BACKUP_KEY)).toBe("{broken");
    expect(studied("guest")).toEqual(["topic_risk_mgmt"]);
  });

  it("when the backup cannot be written, the unreadable record is not overwritten", () => {
    localStorage.setItem(ACADEMY_PROGRESS_KEY, "{broken");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(updateAcademyProgress("guest", mark())).toEqual({ ok: false, reason: "unavailable" });
    vi.restoreAllMocks();
    expect(localStorage.getItem(ACADEMY_PROGRESS_KEY)).toBe("{broken");
  });

  it("a record of a newer app version is never overwritten", () => {
    const newer = JSON.stringify({ version: 2, topics: { topic_risk_mgmt: { mastery: "verified" } } });
    localStorage.setItem(ACADEMY_PROGRESS_KEY, newer);
    expect(updateAcademyProgress("guest", mark())).toEqual({ ok: false, reason: "future" });
    expect(localStorage.getItem(ACADEMY_PROGRESS_KEY)).toBe(newer);
  });

  it("entries that fail the checks are left out, the rest is kept", () => {
    localStorage.setItem(ACADEMY_PROGRESS_KEY, JSON.stringify({ version: 1, topics: { topic_biases: { studied: { at: T, materialVersion: "1.1" }, results: [] }, topic_x: { results: [{ id: 1 }] } } }));
    const reading = readAcademyProgress("guest").reading;
    expect(reading).toMatchObject({ status: "ok", dropped: 1 });
    expect(Object.keys(reading.progress.topics)).toEqual(["topic_biases"]);
  });
});

describe("several tabs", () => {
  it("a change made in another tab in the meantime is kept: every write reads the stored record first", () => {
    updateAcademyProgress("guest", mark("topic_biases"));
    // another tab finished a practice round: it wrote the record directly
    const other = addResult(readAcademyProgress("guest").reading.progress, "topic_risk_mgmt", result);
    localStorage.setItem(ACADEMY_PROGRESS_KEY, JSON.stringify(other));
    updateAcademyProgress("guest", mark("topic_drawdown"));
    const topics = readAcademyProgress("guest").reading.progress.topics;
    expect(Object.keys(topics).sort()).toEqual(["topic_biases", "topic_drawdown", "topic_risk_mgmt"]);
    expect(topics.topic_risk_mgmt.results).toEqual([result]);
  });

  it("the same snapshot object while nothing changed, a new one after a change", () => {
    const first = readAcademyProgress("guest");
    expect(readAcademyProgress("guest")).toBe(first);
    updateAcademyProgress("guest", mark());
    expect(readAcademyProgress("guest")).not.toBe(first);
  });

  it("listeners hear this tab's writes, other tabs' storage events for this key and space switches", () => {
    const changed = vi.fn();
    const stop = subscribeAcademyProgress(changed);
    updateAcademyProgress("guest", mark());
    expect(changed).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: `ayra:${A}:${ACADEMY_PROGRESS_KEY}` }));
    window.dispatchEvent(new StorageEvent("storage", { key: "ayra_lang" }));
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(changed).toHaveBeenCalledTimes(3);
    spaceTabChannel.notifyLocal("guest", `account:${A}`);
    expect(changed).toHaveBeenCalledTimes(4);
    stop();
    updateAcademyProgress("guest", mark("topic_biases"));
    expect(changed).toHaveBeenCalledTimes(4);
  });
});

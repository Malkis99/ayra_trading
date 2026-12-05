import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it } from "vitest";
import { markStudied } from "@/lib/academy/progress";
import { AppStorage } from "./index";
import { deleteAccountDeviceData, eraseAfterServerDeletion } from "./account-erase";
import { deleteGuestData } from "./profile-transfer";
import { loadAcademyProgress, resetAcademyProgressForTests, updateAcademyProgress } from "./academy-progress";
import { DEFAULT_PROFILE_DISPLAY, PROFILE_DISPLAY_KEY, profileDisplayStorage } from "./profile-display";
import { fakeLocks } from "./fake-locks.test-helper";
import { setFenceDepsForTests } from "./space-fence";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const owners = [null, A, B] as const;
const scope = (id: string | null) => id ? `account:${id}` : "guest";
const display = { ...DEFAULT_PROFILE_DISPLAY, plan: false };
const at = "2026-12-05T10:00:00.000Z";

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
  setFenceDepsForTests({ idb: new IDBFactory(), locks: fakeLocks(), lockTimeoutMs: 300 });
  resetAcademyProgressForTests();
});
afterEach(() => {
  AppStorage.setUserId(null);
  setFenceDepsForTests(null);
});

async function seed() {
  for (const id of owners) {
    AppStorage.setUserId(id);
    expect(profileDisplayStorage.write(scope(id), display)).toBe(true);
    const { epoch } = await loadAcademyProgress(scope(id));
    expect((await updateAcademyProgress(scope(id), epoch, p => markStudied(p, "topic_risk_mgmt", "1.2", at))).ok).toBe(true);
  }
  AppStorage.setUserId(B);
}

for (const method of ["guest", "account", "server-confirmed"] as const) {
  it(`${method} erase removes Profile preferences and Academy progress of only that owner`, async () => {
    await seed();
    const erased = method === "guest" ? null : A;
    if (method === "guest") await deleteGuestData();
    else if (method === "account") await deleteAccountDeviceData(A);
    else {
      AppStorage.markAccountDeleted(A);
      expect(await eraseAfterServerDeletion(A)).toBe(true);
    }
    for (const id of owners) {
      expect(AppStorage.getItem(PROFILE_DISPLAY_KEY, id) !== null).toBe(id !== erased);
      const topics = (await loadAcademyProgress(scope(id))).reading.progress.topics;
      expect(Object.keys(topics)).toEqual(id === erased ? [] : ["topic_risk_mgmt"]);
    }
    // An event still bound to A cannot change B's visible settings.
    expect(profileDisplayStorage.write(scope(A), DEFAULT_PROFILE_DISPLAY)).toBe(false);
    expect(profileDisplayStorage.read(scope(A))).toBeNull();
    expect(JSON.parse(profileDisplayStorage.read(scope(B))!)).toMatchObject(display);
  });
}

it("an uncheckable Academy database refuses deletion without clearing Profile preferences", async () => {
  await seed();
  const before = owners.map(id => AppStorage.getItem(PROFILE_DISPLAY_KEY, id));
  setFenceDepsForTests({ idb: null });
  expect(await eraseAfterServerDeletion(A)).toBe(false);
  expect(owners.map(id => AppStorage.getItem(PROFILE_DISPLAY_KEY, id))).toEqual(before);
});

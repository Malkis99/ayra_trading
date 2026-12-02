import { describe, expect, it, vi } from "vitest";
import { PROFILE_SHARE_MS, SharedProfileRead, type ProfileAnswer } from "./profile-read";

const row = (nickname: string): ProfileAnswer => ({ data: { nickname }, error: null, status: 200 });
const failed: ProfileAnswer = { data: null, error: { code: "500", message: "down" }, status: 500 };

function deferred() {
  let resolve!: (a: ProfileAnswer) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<ProfileAnswer>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe("SharedProfileRead: the sign-in's first moments share one profile read", () => {
  it("getSession, INITIAL_SESSION and SIGNED_IN of one session (in flight, then just answered) make one request", async () => {
    let now = 0;
    const shared = new SharedProfileRead(() => now);
    const d = deferred();
    const fetch = vi.fn(() => d.promise);
    const a = shared.read("A", 1, fetch);
    const b = shared.read("A", 1, fetch);
    d.resolve(row("alpha"));
    expect(await a).toEqual(row("alpha"));
    expect(await b).toEqual(row("alpha"));
    now = PROFILE_SHARE_MS - 1;
    expect(await shared.read("A", 1, fetch)).toEqual(row("alpha"));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("another account never gets A's answer, even while A's read is still on its way", async () => {
    const shared = new SharedProfileRead(() => 0);
    const dA = deferred();
    const fetchA = vi.fn(() => dA.promise);
    const fetchB = vi.fn(async () => row("bravo"));
    const a = shared.read("A", 1, fetchA);
    // B signs in: a new generation
    const b = shared.read("B", 2, fetchB);
    dA.resolve(row("alpha"));
    expect(await b).toEqual(row("bravo"));
    expect(await a).toEqual(row("alpha"));
    expect(fetchB).toHaveBeenCalledTimes(1);
    // A late SIGNED_IN of A's old generation is not served B's answer either
    expect(await shared.read("A", 1, async () => row("alpha-2"))).toEqual(row("alpha-2"));
  });

  it("a new sign-in of the same account (a new generation) reads again", async () => {
    const shared = new SharedProfileRead(() => 0);
    const fetch = vi.fn(async () => row("alpha"));
    await shared.read("A", 1, fetch);
    await shared.read("A", 2, fetch);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("an answer older than the share window is not used: a later token refresh reads the row again", async () => {
    let now = 0;
    const shared = new SharedProfileRead(() => now);
    const fetch = vi.fn(async () => row("alpha"));
    await shared.read("A", 1, fetch);
    now = PROFILE_SHARE_MS;
    await shared.read("A", 1, fetch);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("a failed read is shared only with callers already waiting for it; the next one asks again", async () => {
    const shared = new SharedProfileRead(() => 0);
    const d = deferred();
    const first = vi.fn(() => d.promise);
    const a = shared.read("A", 1, first);
    const b = shared.read("A", 1, first);
    d.resolve(failed);
    expect(await a).toEqual(failed);
    expect(await b).toEqual(failed);
    const retry = vi.fn(async () => row("alpha"));
    expect(await shared.read("A", 1, retry)).toEqual(row("alpha"));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("a network error (rejected read) is not kept either", async () => {
    const shared = new SharedProfileRead(() => 0);
    const d = deferred();
    const a = shared.read("A", 1, () => d.promise);
    d.reject(new TypeError("Failed to fetch"));
    await expect(a).rejects.toThrow("Failed to fetch");
    const retry = vi.fn(async () => row("alpha"));
    expect(await shared.read("A", 1, retry)).toEqual(row("alpha"));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("an explicit refresh (no generation) always reads and drops what was kept, so an older answer is never handed out after it", async () => {
    const shared = new SharedProfileRead(() => 0);
    await shared.read("A", 1, async () => row("before save"));
    const refresh = vi.fn(async () => row("after save"));
    expect(await shared.read("A", undefined, refresh)).toEqual(row("after save"));
    expect(refresh).toHaveBeenCalledTimes(1);
    const next = vi.fn(async () => row("after save"));
    expect(await shared.read("A", 1, next)).toEqual(row("after save"));
    expect(next).toHaveBeenCalledTimes(1);
  });
});

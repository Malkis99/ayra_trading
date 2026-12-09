import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppStorage } from "@/lib/storage";
import { listGuestDataKeys } from "@/lib/storage/profile-transfer";
import {
  DRAFT_TTL_MS,
  REGISTRATION_DRAFT_KEY,
  createDraft,
  maskEmail,
  readDraft,
  removeDraft,
  resendWaitLeft,
  updateDraft,
  withResendBlock,
  writeDraft,
} from "./registration-draft";

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
});
afterEach(() => AppStorage.setUserId(null));

describe("AUTH-PR2 registration draft", () => {
  it("holds a random id, the e-mail as typed (trimmed), times and fresh onboarding; 7 days", () => {
    const now = new Date("2026-12-09T10:00:00Z");
    const a = createDraft("  Alex@Example.COM ", now);
    const b = createDraft("alex@example.com", now);
    expect(a.id).not.toBe(b.id);
    expect(a.email).toBe("Alex@Example.COM");
    expect(Date.parse(a.expiresAt) - Date.parse(a.createdAt)).toBe(DRAFT_TTL_MS);
    expect(a.onboarding.status).toBe("none");
    expect(a.name).toBe("");
  });

  it("survives a reload: written, read back as it was", () => {
    const d = createDraft("a@b.co");
    expect(writeDraft(d)).toBe(true);
    expect(readDraft()).toEqual(d);
  });

  it("never stores a password, a token or a code, even when handed one", () => {
    const d = { ...createDraft("a@b.co"), password: "secret-pass", access_token: "tok", otp: "123456" };
    writeDraft(d as never);
    const raw = localStorage.getItem(REGISTRATION_DRAFT_KEY)!;
    expect(raw).not.toMatch(/secret-pass|access_token|"tok"|otp|123456/);
    // and a stored value that has them is read without them
    localStorage.setItem(REGISTRATION_DRAFT_KEY, JSON.stringify(d));
    expect(readDraft()).not.toHaveProperty("password");
  });

  it("an expired draft is gone: not returned and removed from the device", () => {
    const d = createDraft("a@b.co", new Date("2026-12-01T00:00:00Z"));
    writeDraft(d);
    expect(readDraft(Date.parse("2026-12-07T23:59:00Z"))).not.toBeNull();
    expect(readDraft(Date.parse("2026-12-08T00:00:01Z"))).toBeNull();
    expect(localStorage.getItem(REGISTRATION_DRAFT_KEY)).toBeNull();
  });

  it("a broken value is not a draft", () => {
    localStorage.setItem(REGISTRATION_DRAFT_KEY, "{not json");
    expect(readDraft()).toBeNull();
    localStorage.setItem(REGISTRATION_DRAFT_KEY, JSON.stringify({ v: 1, id: "x", email: "no-at-sign" }));
    expect(readDraft()).toBeNull();
  });

  it("lives in the guest space apart from the guest's game: found while an account is active; removing it removes nothing else", () => {
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "GuestHero" }));
    writeDraft(createDraft("a@b.co"));
    AppStorage.setUserId("11111111-1111-1111-1111-111111111111");
    expect(readDraft()?.email).toBe("a@b.co");
    removeDraft();
    expect(readDraft()).toBeNull();
    expect(localStorage.getItem("ayra_demo_v1")).toContain("GuestHero");
  });

  it("is not the guest's profile: never listed with the guest data (export, copy, delete)", () => {
    localStorage.setItem("ayra_demo_v1", "{}");
    writeDraft(createDraft("a@b.co"));
    expect(listGuestDataKeys()).toContain("ayra_demo_v1");
    expect(listGuestDataKeys()).not.toContain(REGISTRATION_DRAFT_KEY);
  });

  it("changes only the same registration (another one started meanwhile is never overwritten)", () => {
    const first = createDraft("a@b.co");
    writeDraft(first);
    const second = createDraft("c@d.co");
    writeDraft(second);
    expect(updateDraft(first.id, (d) => ({ ...d, name: "X" }))).toBeNull();
    expect(readDraft()?.email).toBe("c@d.co");
    expect(updateDraft(second.id, (d) => ({ ...d, name: "Nick" }))?.name).toBe("Nick");
  });

  it("«change e-mail» keeps the answers under a new id and e-mail", () => {
    const old = { ...createDraft("a@b.co"), name: "Nick" };
    const next = createDraft("new@b.co", new Date(), old);
    expect(next.id).not.toBe(old.id);
    expect(next.email).toBe("new@b.co");
    expect(next.name).toBe("Nick");
  });

  it("send-again timer and the masked e-mail", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(resendWaitLeft({ codeSentAt: new Date(now - 15_000).toISOString() }, now)).toBe(45);
    expect(resendWaitLeft({ codeSentAt: new Date(now - 61_000).toISOString() }, now)).toBe(0);
    expect(resendWaitLeft({}, now)).toBe(0);
    expect(maskEmail("alex@example.com")).toBe("a***@example.com");
  });

  it("AUTH-PR3: the server's «not before» is kept across a reload and only ever moves later", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    const d = { ...createDraft("a@b.co", new Date(now - 120_000)), codeSentAt: new Date(now - 120_000).toISOString() };
    expect(resendWaitLeft(d, now)).toBe(0);
    const blocked = withResendBlock(d, 300, now);
    writeDraft(blocked);
    const reread = readDraft(now)!; // a reload
    expect(resendWaitLeft(reread, now)).toBe(300);
    // a shorter limit later never shortens the stored one; a fresh code does not lift it either
    expect(resendWaitLeft(withResendBlock(reread, 10, now), now)).toBe(300);
    expect(resendWaitLeft({ ...reread, codeSentAt: new Date(now).toISOString() }, now)).toBe(300);
    // a longer one moves it later
    expect(resendWaitLeft(withResendBlock(reread, 900, now), now)).toBe(900);
  });

  it("AUTH-PR3: a broken «not before» value is ignored, the 60-second rule still holds", () => {
    const now = Date.now();
    writeDraft({ ...createDraft("a@b.co", new Date(now)), resendBlockedUntil: "not a date" } as never);
    const d = readDraft(now)!;
    expect(d.resendBlockedUntil).toBeUndefined();
    expect(resendWaitLeft(d, now)).toBe(60);
  });
});

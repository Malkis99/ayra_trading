import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { AppStorage } from "@/lib/storage";
import { createDraft, readDraft, writeDraft } from "./registration-draft";
import { useRegistrationOnboarding } from "./use-registration-draft";

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("AUTH-PR2 registration onboarding: saving the draft", () => {
  it("answers go into the draft only; the guest's game is not touched", () => {
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "GuestHero" }));
    writeDraft(createDraft("a@b.co"));
    const { result } = renderHook(() => useRegistrationOnboarding(true));
    act(() => result.current.saveOnboardingAnswer("nickname", "DraftNick"));
    expect(result.current.saveFailed).toBe(false);
    expect(readDraft()?.onboarding.answers.nickname).toBe("DraftNick");
    expect(localStorage.getItem("ayra_demo_v1")).toContain("GuestHero");
  });

  it("storage refuses the write: the page is told (no false «saved»), the answer stays in the open page only", () => {
    writeDraft(createDraft("a@b.co"));
    const { result } = renderHook(() => useRegistrationOnboarding(true));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    act(() => result.current.saveOnboardingAnswer("nickname", "LostNick"));
    expect(result.current.saveFailed).toBe(true);
    expect(result.current.saveProblem).toBe("storage");
    expect(result.current.gameState?.onboarding.answers.nickname).toBe("LostNick");
    expect(readDraft()?.onboarding.answers.nickname).not.toBe("LostNick");

    // storage works again: the next change is stored and the warning goes away
    vi.mocked(Storage.prototype.setItem).mockRestore();
    act(() => result.current.saveOnboardingAnswer("tradingStyle", "day"));
    expect(result.current.saveFailed).toBe(false);
    expect(readDraft()?.onboarding.answers).toMatchObject({ nickname: "LostNick", tradingStyle: "day" });
  });

  it("another registration started meanwhile (another tab): this page never overwrites it and says it did not save", () => {
    writeDraft(createDraft("a@b.co"));
    const { result } = renderHook(() => useRegistrationOnboarding(true));
    writeDraft(createDraft("other@b.co"));
    act(() => result.current.saveOnboardingAnswer("nickname", "Mine"));
    expect(result.current.saveFailed).toBe(true);
    expect(result.current.saveProblem).toBe("replaced");
    expect(readDraft()?.email).toBe("other@b.co");
    expect(readDraft()?.onboarding.answers.nickname).not.toBe("Mine");
  });

  it("AUTH-PR3: the draft expired (or was removed) while the page was open: told as expired, not as a storage problem", () => {
    writeDraft(createDraft("a@b.co"));
    const { result } = renderHook(() => useRegistrationOnboarding(true));
    localStorage.removeItem("ayra_registration_draft");
    act(() => result.current.saveOnboardingAnswer("nickname", "Late"));
    expect(result.current.saveProblem).toBe("expired");
    expect(readDraft()).toBeNull(); // nothing written back: an expired registration is not revived
  });
});

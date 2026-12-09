import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProvider } from "@/lib/context";
import { AppStorage } from "@/lib/storage";
import { REGISTRATION_DRAFT_KEY, createDraft, readDraft, writeDraft } from "@/lib/auth/registration-draft";
import VerifyEmailPage from "./page";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/verify-email", useSearchParams: () => new URLSearchParams() }));

const auth = vi.hoisted(() => ({
  authState: "guest" as string,
  verifyOtp: vi.fn(),
  resendSignupCode: vi.fn(),
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));
const caps = vi.hoisted(() => ({ email: true, captchaSiteKey: null as string | null, loaded: true }));
vi.mock("@/lib/auth/use-auth-capabilities", () => ({ useAuthCapabilities: () => caps }));

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
  nav.replace.mockReset();
  nav.push.mockReset();
  auth.authState = "guest";
  auth.verifyOtp.mockReset();
  auth.resendSignupCode.mockReset();
  caps.email = true;
});
afterEach(cleanup);

const renderPage = (lang: "ru" | "en" = "ru") => {
  localStorage.setItem("ayra_lang", lang);
  return render(
    <AppProvider initialLang={lang}>
      <VerifyEmailPage />
    </AppProvider>
  );
};
const draftFor = (email = "alex@example.com", sentAgoMs = 0) => {
  const d = { ...createDraft(email), codeSentAt: new Date(Date.now() - sentAgoMs).toISOString() };
  writeDraft(d);
  return d;
};

describe("AUTH-PR2 /verify-email", () => {
  it("no registration on this device (or it expired): says so and offers to register or sign in", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId("verify-no-draft")).toBeTruthy());
    expect(screen.getByTestId("verify-no-draft").textContent).toContain("Регистрация не найдена");
  });

  it("shows the masked e-mail and that the introduction is not finished; nothing is sent by itself", async () => {
    draftFor();
    renderPage();
    await waitFor(() => expect(screen.getByTestId("verify-sent-to").textContent).toContain("a***@example.com"));
    expect(screen.getByTestId("verify-awakening-pending")).toBeTruthy();
    expect(auth.resendSignupCode).not.toHaveBeenCalled();
  });

  it("a wrong or expired code is shown; no navigation, the draft stays", async () => {
    draftFor();
    auth.verifyOtp.mockResolvedValue({ success: false, errorKey: "invalidOrExpiredCode" });
    renderPage();
    const input = await screen.findByLabelText("Код из письма");
    fireEvent.change(input, { target: { value: "111111" } });
    await act(async () => fireEvent.click(screen.getByTestId("verify-submit")));
    expect(auth.verifyOtp).toHaveBeenCalledWith("alex@example.com", "111111", true);
    expect(screen.getByTestId("verify-error")).toBeTruthy();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(readDraft()).not.toBeNull();
  });

  it("the right code goes to the post-login router (the draft is applied there, by the server's identity)", async () => {
    draftFor();
    auth.verifyOtp.mockResolvedValue({ success: true });
    renderPage();
    fireEvent.change(await screen.findByLabelText("Код из письма"), { target: { value: "123456" } });
    await act(async () => fireEvent.click(screen.getByTestId("verify-submit")));
    expect(nav.replace).toHaveBeenCalledWith("/auth/continue");
    // the page itself never applies or removes the draft
    expect(localStorage.getItem(REGISTRATION_DRAFT_KEY)).not.toBeNull();
  });

  it("send again waits 60 s after the last code, also after a reload; then it sends and starts the timer again", async () => {
    draftFor("alex@example.com", 20_000);
    renderPage();
    const btn = (await screen.findByTestId("verify-resend")) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toMatch(/40|39/);
    cleanup();
    localStorage.clear();
    draftFor("alex@example.com", 61_000);
    auth.resendSignupCode.mockResolvedValue({ success: true });
    renderPage();
    const again = (await screen.findByTestId("verify-resend")) as HTMLButtonElement;
    expect(again.disabled).toBe(false);
    await act(async () => fireEvent.click(again));
    expect(auth.resendSignupCode).toHaveBeenCalledWith("alex@example.com", null);
    expect(again.disabled).toBe(true);
    expect(Date.now() - Date.parse(readDraft()!.codeSentAt!)).toBeLessThan(5_000);
  });

  it("letters unavailable: no send-again button, an honest note; a code already received can still be entered", async () => {
    caps.email = false;
    draftFor();
    renderPage();
    await waitFor(() => expect(screen.getByTestId("verify-email-closed")).toBeTruthy());
    expect(screen.queryByTestId("verify-resend")).toBeNull();
    expect(screen.getByLabelText("Код из письма")).toBeTruthy();
  });

  it("removing the registration removes only the draft", async () => {
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "GuestHero" }));
    draftFor();
    renderPage();
    fireEvent.click(await screen.findByTestId("verify-discard"));
    fireEvent.click(screen.getByTestId("verify-discard-yes"));
    expect(readDraft()).toBeNull();
    expect(localStorage.getItem("ayra_demo_v1")).toContain("GuestHero");
    expect(nav.replace).toHaveBeenCalledWith("/login");
  });

  it("signed in already (another tab confirmed): straight to the router", async () => {
    draftFor();
    auth.authState = "authenticated";
    renderPage();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/auth/continue"));
  });

  it("EN has no Cyrillic", async () => {
    draftFor();
    const { container } = renderPage("en");
    await screen.findByTestId("verify-email");
    expect(container.textContent).not.toMatch(/[а-яА-ЯёЁ]/);
  });

  it("AUTH-PR3: «asked too soon» from the auth server: the error says when, and the button waits that long", async () => {
    draftFor("alex@example.com", 61_000);
    auth.resendSignupCode.mockResolvedValue({ success: false, errorKey: "resendTooSoon", errorDetails: { retryAfterSeconds: 42 } });
    renderPage();
    const btn = (await screen.findByTestId("verify-resend")) as HTMLButtonElement;
    await act(async () => fireEvent.click(btn));
    expect(screen.getByTestId("verify-error").textContent).toContain("42");
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toMatch(/4[12]/);
    await act(async () => fireEvent.click(btn));
    expect(auth.resendSignupCode).toHaveBeenCalledTimes(1);
  });

  it("AUTH-PR3: a wrong code puts the cursor back in the field with the code selected", async () => {
    draftFor();
    auth.verifyOtp.mockResolvedValue({ success: false, errorKey: "invalidOrExpiredCode" });
    renderPage();
    const input = (await screen.findByLabelText("Код из письма")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "222222" } });
    (screen.getByTestId("verify-submit") as HTMLButtonElement).focus();
    await act(async () => fireEvent.click(screen.getByTestId("verify-submit")));
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("AUTH-PR3: RU/EN switch on the code screen", async () => {
    draftFor();
    renderPage();
    await screen.findByTestId("verify-email");
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Confirm your e-mail"));
    expect(screen.getByRole("button", { name: "EN" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("AUTH-PR3 review: the server's limit survives a reload — the button stays blocked until it ends", async () => {
    draftFor("alex@example.com", 61_000); // the 60-second rule is over
    auth.resendSignupCode.mockResolvedValue({ success: false, errorKey: "resendTooSoon", errorDetails: { retryAfterSeconds: 300 } });
    renderPage();
    await act(async () => fireEvent.click(await screen.findByTestId("verify-resend")));
    expect(Date.parse(readDraft()!.resendBlockedUntil!) - Date.now()).toBeGreaterThan(295_000);

    cleanup(); // a reload: only what is stored counts
    renderPage();
    const btn = (await screen.findByTestId("verify-resend")) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toMatch(/(29[0-9]|300) /);
    await act(async () => fireEvent.click(btn));
    expect(auth.resendSignupCode).toHaveBeenCalledTimes(1);
  });

  it("AUTH-PR3 review: «rate limit» without seconds is kept too (60 s); a reload does not lift it", async () => {
    draftFor("alex@example.com", 61_000);
    auth.resendSignupCode.mockResolvedValue({ success: false, errorKey: "rateLimitExceeded" });
    renderPage();
    await act(async () => fireEvent.click(await screen.findByTestId("verify-resend")));
    cleanup();
    renderPage();
    expect(((await screen.findByTestId("verify-resend")) as HTMLButtonElement).disabled).toBe(true);
  });

  it("AUTH-PR3 review: the limit cannot be stored (storage refused): it still holds on this page, nothing breaks", async () => {
    draftFor("alex@example.com", 61_000);
    auth.resendSignupCode.mockResolvedValue({ success: false, errorKey: "resendTooSoon", errorDetails: { retryAfterSeconds: 120 } });
    renderPage();
    const btn = (await screen.findByTestId("verify-resend")) as HTMLButtonElement;
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await act(async () => fireEvent.click(btn));
    setItem.mockRestore();
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toMatch(/(11[0-9]|120) /);
    expect(readDraft()!.resendBlockedUntil).toBeUndefined(); // not stored — and not claimed to be
    expect(screen.getByTestId("verify-error").textContent).toContain("120");
  });
});

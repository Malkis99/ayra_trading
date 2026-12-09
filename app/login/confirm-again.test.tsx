import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProvider } from "@/lib/context";
import { AuthProvider } from "@/lib/auth/auth-context";
import { GameProvider } from "@/lib/game-context";
import { JournalProvider } from "@/lib/journal/context";
import { resetAuthCapabilitiesCache } from "@/lib/auth/use-auth-capabilities";
import { REGISTRATION_DRAFT_KEY, createDraft, readDraft, writeDraft } from "@/lib/auth/registration-draft";
import LoginPage from "./page";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/login", useSearchParams: () => new URLSearchParams() }));

const EMAIL = "back@example.com";
const PASSWORD = "test-password-123";

beforeEach(() => {
  localStorage.clear();
  nav.push.mockReset();
  nav.replace.mockReset();
  resetAuthCapabilitiesCache();
  // the e2e auth mock (an unconfirmed account with a password) and letters switched on
  (window as { __AYRA_E2E_AUTH_MOCK__?: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
  localStorage.setItem("ayra_mock_accounts_v1", JSON.stringify({ [EMAIL]: { id: "mock-user-id-back", email: EMAIL, password: PASSWORD, confirmed: false, created_at: new Date().toISOString() } }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ email: true, captchaSiteKey: null }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as { __AYRA_E2E_AUTH_MOCK__?: boolean }).__AYRA_E2E_AUTH_MOCK__;
});

function renderLogin() {
  localStorage.setItem("ayra_lang", "ru");
  return render(
    <AppProvider initialLang="ru">
      <AuthProvider>
        <GameProvider>
          <JournalProvider>
            <LoginPage />
          </JournalProvider>
        </GameProvider>
      </AuthProvider>
    </AppProvider>
  );
}

async function signInUnconfirmedAndAskAgain() {
  renderLogin();
  await waitFor(() => expect(document.querySelector("#password-input")).not.toBeNull());
  fireEvent.change(document.querySelector("#email-input")!, { target: { value: EMAIL } });
  fireEvent.change(document.querySelector("#password-input")!, { target: { value: PASSWORD } });
  await act(async () => fireEvent.click(document.querySelector('button[type="submit"]')!));
  const again = await screen.findByRole("button", { name: "Отправить код ещё раз" });
  await act(async () => fireEvent.click(again));
}

describe("AUTH-PR3 review: «send the code again» on /login and the registration draft", () => {
  it("the draft of this e-mail stores the new code time: the one code screen (/verify-email)", async () => {
    writeDraft({ ...createDraft(EMAIL), codeSentAt: new Date(Date.now() - 300_000).toISOString() });
    await signInUnconfirmedAndAskAgain();
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/verify-email"));
    expect(Date.now() - Date.parse(readDraft()!.codeSentAt!)).toBeLessThan(5_000);
  });

  it("the draft cannot be updated (storage refused): no move to /verify-email with a stale timer — the code screen here, timer running", async () => {
    writeDraft({ ...createDraft(EMAIL), codeSentAt: new Date(Date.now() - 300_000).toISOString() });
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === REGISTRATION_DRAFT_KEY) throw new DOMException("full", "QuotaExceededError");
      return original.call(this, key, value);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await signInUnconfirmedAndAskAgain();
    await waitFor(() => expect(document.querySelector("#otp-input")).not.toBeNull());
    expect(nav.push).not.toHaveBeenCalledWith("/verify-email");
    const resend = screen.getByRole("button", { name: /Отправить ещё раз через \d+ сек/ }) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
  });

  it("no draft of this e-mail on the device (registered elsewhere): the code screen here, as before", async () => {
    writeDraft(createDraft("someone-else@example.com"));
    await signInUnconfirmedAndAskAgain();
    await waitFor(() => expect(document.querySelector("#otp-input")).not.toBeNull());
    expect(nav.push).not.toHaveBeenCalledWith("/verify-email");
    expect(readDraft()!.email).toBe("someone-else@example.com");
  });
});

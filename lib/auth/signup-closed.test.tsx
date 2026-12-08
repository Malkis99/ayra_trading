import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AppProvider } from "@/lib/context";
import { AuthProvider } from "./auth-context";
import { GameProvider } from "@/lib/game-context";
import { JournalProvider } from "@/lib/journal/context";
import LoginPage from "@/app/login/page";
import { resetAuthCapabilitiesCache } from "./use-auth-capabilities";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(),
}));

// AUTH-PR1: what the login screen offers comes from the SERVER (/api/auth/capabilities), not from a constant in the
// bundle: auth letters only when the owner switched them on, the bot check only with a site key.
let caps: { email: boolean; captchaSiteKey: string | null } | "down" = { email: false, captchaSiteKey: null };
beforeEach(() => {
  resetAuthCapabilitiesCache();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (String(url).includes("/api/auth/capabilities")) {
      if (caps === "down") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(caps), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { turnstile?: unknown }).turnstile;
});

function renderLogin(lang: "ru" | "en") {
  localStorage.setItem("ayra_lang", lang);
  return render(
    <AppProvider initialLang={lang}>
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
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("registration and «Forgot password» closed until the server says letters can be sent", () => {
  it("letters off on the server: sign in by password stays; no «Forgot password»; the hint points to Settings", async () => {
    caps = { email: false, captchaSiteKey: null };
    renderLogin("ru");
    await settle();
    expect(screen.getByRole("tab", { name: "Вход" }).getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector("#password-input")).not.toBeNull();
    expect(screen.queryByTestId("forgot-link")).toBeNull();
    expect(screen.getByTestId("old-account-hint").textContent).toContain("Настройки → «Создать пароль»");
  });

  it("the «Sign up» tab says registration opens soon and has no form", async () => {
    caps = { email: false, captchaSiteKey: null };
    renderLogin("ru");
    await settle();
    fireEvent.click(screen.getByRole("tab", { name: "Регистрация" }));
    const closed = screen.getByTestId("signup-closed");
    expect(closed.textContent).toContain("Регистрация скоро откроется");
    expect(document.querySelector("#email-input")).toBeNull();
    expect(screen.queryByTestId("login-consent")).toBeNull();
  });

  it("the server cannot be asked: nothing is offered (fail closed)", async () => {
    caps = "down";
    renderLogin("ru");
    await settle();
    fireEvent.click(screen.getByRole("tab", { name: "Регистрация" }));
    expect(screen.getByTestId("signup-closed")).toBeTruthy();
  });

  it("EN has the same texts without Cyrillic", async () => {
    caps = { email: false, captchaSiteKey: null };
    const { container } = renderLogin("en");
    await settle();
    fireEvent.click(screen.getByRole("tab", { name: "Sign up" }));
    expect(screen.getByTestId("signup-closed").textContent).toContain("Sign-up opens soon");
    expect(container.textContent).not.toMatch(/[а-яА-ЯёЁ]/);
  });

  it("letters on: the sign-up form and «Forgot password» appear; no bot check without a site key", async () => {
    caps = { email: true, captchaSiteKey: null };
    renderLogin("ru");
    await waitFor(() => expect(screen.getByTestId("forgot-link")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Регистрация" }));
    expect(document.querySelector("#email-input")).not.toBeNull();
    expect(screen.queryByTestId("turnstile")).toBeNull();
  });
});

describe("AUTH-PR1 the bot check (Turnstile) on the login screen", () => {
  it("with a site key: the widget is shown and «Sign in» waits for its token; the token enables it", async () => {
    caps = { email: true, captchaSiteKey: "1x00000000000000000000AA" };
    let pass: ((t: string) => void) | null = null;
    (window as { turnstile?: unknown }).turnstile = {
      render: (_el: HTMLElement, opts: { callback: (t: string) => void }) => { pass = opts.callback; return "w1"; },
      remove: () => undefined,
    };
    renderLogin("ru");
    await waitFor(() => expect(screen.getByTestId("turnstile")).toBeTruthy());
    const submit = document.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await waitFor(() => expect(pass).not.toBeNull());
    await act(async () => pass!("token-from-turnstile"));
    expect(submit.disabled).toBe(false);
  });

  it("the widget's script cannot load: the person is told, nothing can be sent", async () => {
    caps = { email: true, captchaSiteKey: "1x00000000000000000000AA" };
    const append = document.head.appendChild.bind(document.head);
    const spy = vi.spyOn(document.head, "appendChild").mockImplementation(((node: Node) => {
      const r = append(node);
      if ((node as HTMLScriptElement).src?.includes("turnstile")) setTimeout(() => (node as HTMLScriptElement).onerror?.(new Event("error")), 0);
      return r;
    }) as typeof document.head.appendChild);
    renderLogin("ru");
    await waitFor(() => expect(screen.getByTestId("turnstile-unavailable")).toBeTruthy());
    expect((document.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    spy.mockRestore();
  });
});

import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDictionary } from "@/lib/i18n";

// F2-B: the deletion dialog chooses the proof by what can work here. Whether auth letters can be sent comes from the
// server (/api/auth/capabilities, AUTH-PR1); while they are closed an account without a password is sent to «Create a password» — never to a code that
// cannot arrive — and nothing can be submitted before that. The server is never asked in these cases.
const state = vi.hoisted(() => ({ hasPassword: false, emailOpen: false, loaded: true, siteKey: null as string | null }));
const fetchSpy = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/context", () => {
  const app = () => ({ dict: getDictionary("ru"), lang: "ru", showToast: vi.fn() });
  return { useApp: app, useOptionalApp: app };
});
vi.mock("@/lib/auth/auth-context", () => ({
  useAuth: () => ({ user: { id: "00000000-0000-0000-0000-0000000f2b01", email: "f2b@example.com", hasPassword: state.hasPassword }, signOut: vi.fn() }),
}));
vi.mock("@/lib/auth/use-auth-capabilities", () => ({
  useAuthCapabilities: () => ({ email: state.loaded && state.emailOpen, captchaSiteKey: state.loaded ? state.siteKey : null, loaded: state.loaded }),
}));
import { DeleteAccountDialog } from "./DeleteAccountDialog";

const t = getDictionary("ru").account.deletion;
const open = (onNeedPassword = vi.fn()) => {
  render(<DeleteAccountDialog isOpen onClose={vi.fn()} onNeedPassword={onNeedPassword} />);
  return onNeedPassword;
};
const typeWord = () => fireEvent.change(screen.getByTestId("delete-account-phrase"), { target: { value: t.phrase } });

describe("F2-B the deletion dialog's proof", () => {
  beforeEach(() => {
    Object.assign(state, { loaded: true, siteKey: null });
    fetchSpy.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("no password and no letters: «Create a password» instead of a code; nothing can be submitted; the server is not asked", () => {
    Object.assign(state, { hasPassword: false, emailOpen: false });
    const onNeedPassword = open();
    expect(screen.getByTestId("delete-account-needs-password").textContent).toContain(t.needPassword);
    expect(screen.queryByTestId("delete-account-send-code")).toBeNull();
    expect(screen.queryByTestId("delete-account-password")).toBeNull();
    expect(screen.queryByTestId("delete-account-switch-proof")).toBeNull();
    typeWord();
    const submit = screen.getByTestId("delete-account-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.submit(submit.closest("form")!);
    expect(fetchSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("delete-account-set-password"));
    expect(onNeedPassword).toHaveBeenCalledTimes(1);
  });

  it("a password and no letters: the password only (no switch to a code that cannot arrive)", () => {
    Object.assign(state, { hasPassword: true, emailOpen: false });
    open();
    expect(screen.getByTestId("delete-account-password")).toBeTruthy();
    expect(screen.queryByTestId("delete-account-switch-proof")).toBeNull();
    expect(screen.getByTestId("delete-account-proof-lead").textContent).toBe(t.proofLeadPassword);
  });

  it("a password and letters: the password, with the switch to an e-mail code", () => {
    Object.assign(state, { hasPassword: true, emailOpen: true });
    open();
    expect(screen.getByTestId("delete-account-password")).toBeTruthy();
    fireEvent.click(screen.getByTestId("delete-account-switch-proof"));
    expect(screen.getByTestId("delete-account-send-code")).toBeTruthy();
  });

  it("the typed word guards every path: without it nothing is enabled", () => {
    Object.assign(state, { hasPassword: true, emailOpen: false });
    open();
    fireEvent.change(screen.getByTestId("delete-account-password").querySelector("input") ?? screen.getByLabelText(t.password), { target: { value: "secret-123" } });
    expect((screen.getByTestId("delete-account-submit") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("delete-account-phrase"), { target: { value: "удалить" } }); // not the exact word
    expect((screen.getByTestId("delete-account-submit") as HTMLButtonElement).disabled).toBe(true);
    typeWord();
    expect((screen.getByTestId("delete-account-submit") as HTMLButtonElement).disabled).toBe(false);
  });

  it("AUTH 2.0: until the server said what is possible here, no proof is offered and nothing can be submitted", () => {
    Object.assign(state, { hasPassword: false, emailOpen: true, loaded: false });
    open();
    expect(screen.getByTestId("delete-account-proof-loading")).toBeTruthy();
    expect(screen.queryByTestId("delete-account-needs-password")).toBeNull();
    expect(screen.queryByTestId("delete-account-send-code")).toBeNull();
    typeWord();
    expect((screen.getByTestId("delete-account-submit") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByTestId("delete-account-submit").closest("form")!);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("AUTH 2.0: no password and letters on: the e-mail code (no «Create a password» detour)", () => {
    Object.assign(state, { hasPassword: false, emailOpen: true });
    open();
    expect(screen.getByTestId("delete-account-send-code")).toBeTruthy();
    expect(screen.queryByTestId("delete-account-needs-password")).toBeNull();
    expect(screen.getByTestId("delete-account-proof-lead").textContent).toBe(t.proofLeadCode);
  });

  it("AUTH-PR1 bot check on: the password check waits for the token, and the token goes to the server with it", async () => {
    Object.assign(state, { hasPassword: true, emailOpen: false, siteKey: "1x00000000000000000000AA" });
    let pass: ((token: string) => void) | null = null;
    (window as { turnstile?: unknown }).turnstile = {
      render: (_el: HTMLElement, o: { callback: (token: string) => void }) => { pass = o.callback; return "w"; },
      remove: () => undefined,
    };
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: "wrong_password" }), { status: 403 }));
    open();
    typeWord();
    fireEvent.change(screen.getByLabelText(t.password), { target: { value: "secret-123" } });
    const submit = screen.getByTestId("delete-account-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await waitFor(() => expect(pass).not.toBeNull());
    await act(async () => pass!("turnstile-token"));
    expect(submit.disabled).toBe(false);
    await act(async () => fireEvent.submit(submit.closest("form")!));
    expect(JSON.parse(fetchSpy.mock.calls[0][1].body)).toMatchObject({ password: "secret-123", captchaToken: "turnstile-token" });
    delete (window as { turnstile?: unknown }).turnstile;
  });
});

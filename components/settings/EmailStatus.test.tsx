import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { AppProvider } from "@/lib/context";
import { EmailStatus } from "./EmailStatus";

const auth = vi.hoisted(() => ({ user: { id: "u1", email: "a@b.co" } as { id: string; email: string } | null, fetchEmailStatus: vi.fn() }));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));

beforeEach(() => {
  auth.user = { id: "u1", email: "a@b.co" };
  auth.fetchEmailStatus.mockReset();
});
afterEach(cleanup);

const renderIt = () =>
  render(
    <AppProvider initialLang="ru">
      <EmailStatus />
    </AppProvider>
  );

describe("AUTH-PR3 e-mail status in Settings → Account (the Auth server's answer only)", () => {
  it("confirmed: «Подтверждена» with the date the server gave", async () => {
    auth.fetchEmailStatus.mockResolvedValue({ confirmedAt: "2026-12-01T10:00:00Z" });
    renderIt();
    const badge = await screen.findByTestId("email-status");
    expect(badge.getAttribute("data-state")).toBe("confirmed");
    expect(badge.textContent).toContain("Подтверждена");
    expect(badge.textContent).toContain("2026");
  });

  it("the server says not confirmed: shown as such", async () => {
    auth.fetchEmailStatus.mockResolvedValue({ confirmedAt: null });
    renderIt();
    expect((await screen.findByTestId("email-status")).getAttribute("data-state")).toBe("unconfirmed");
  });

  it("no answer yet, an unknown status or an error: nothing is shown (no false status)", async () => {
    let resolve!: (v: null) => void;
    auth.fetchEmailStatus.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderIt();
    expect(screen.queryByTestId("email-status")).toBeNull();
    resolve(null);
    await waitFor(() => expect(auth.fetchEmailStatus).toHaveBeenCalled());
    expect(screen.queryByTestId("email-status")).toBeNull();
    cleanup();
    auth.fetchEmailStatus.mockRejectedValue(new Error("offline"));
    renderIt();
    await waitFor(() => expect(auth.fetchEmailStatus).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("email-status")).toBeNull();
  });

  it("not signed in: nothing asked, nothing shown", () => {
    auth.user = null;
    renderIt();
    expect(auth.fetchEmailStatus).not.toHaveBeenCalled();
    expect(screen.queryByTestId("email-status")).toBeNull();
  });
});

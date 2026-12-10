import React from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiagnosticsPanel } from "./DiagnosticsPanel";

const mocks = vi.hoisted(() => ({ uid: "00000000-0000-4000-8000-000000000001" as string | null, denied: false, listener: (() => {}) as () => void, cloud: Promise.resolve({ data: { cloud_sync: true }, error: null }), read: vi.fn(() => ({ kind: "missing" })) }));
vi.mock("@/lib/storage/diagnostic-read", () => ({ readDiagnosticSource: mocks.read }));
vi.mock("@/lib/diagnostics/snapshot", async (original) => ({ ...await original<typeof import("@/lib/diagnostics/snapshot")>(), accountFingerprint: async (_project: string, uid: string) => `fingerprint-${uid}` }));
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: () => ({
  auth: {
    getSession: async () => ({ data: { session: mocks.uid ? { access_token: `token-${mocks.uid}`, user: { id: mocks.uid } } : null }, error: null }),
    getUser: async () => ({ data: { user: !mocks.denied && mocks.uid ? { id: mocks.uid } : null }, error: mocks.denied ? new Error("private auth error") : null }),
    onAuthStateChange: (callback: () => void) => { mocks.listener = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; },
  },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => ({ retry: () => mocks.cloud }) }) }) }),
}) }));
afterEach(() => { cleanup(); mocks.read.mockClear(); mocks.denied = false; });
describe("diagnostic owner and late responses", () => {
  it("never reads any space for Guest", async () => {
    mocks.uid = null;
    render(<DiagnosticsPanel initialLang="ru" version="0.1.0" build={null} />);
    await screen.findByRole("heading", { name: "Гость" });
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("refuses a cached UID that the authentication source cannot verify", async () => {
    mocks.uid = "00000000-0000-4000-8000-000000000001";
    mocks.denied = true;
    render(<DiagnosticsPanel initialLang="en" version="0.1.0" build={null} />);
    await screen.findByRole("heading", { name: "Could not verify sign-in. Device data was not read." });
    expect(mocks.read).not.toHaveBeenCalled();
    expect(screen.queryByTestId("account-fingerprint")).toBeNull();
    expect(screen.queryByText("private auth error")).toBeNull();
  });
  it("discards a delayed A response after owner changes to B, then Guest", async () => {
    const a = "00000000-0000-4000-8000-000000000001";
    const b = "00000000-0000-4000-8000-000000000002";
    mocks.uid = a;
    let finish!: (v: { data: { cloud_sync: boolean }; error: null }) => void;
    mocks.cloud = new Promise((resolve) => { finish = resolve; });
    render(<DiagnosticsPanel initialLang="en" version="0.1.0" build={null} />);
    await waitFor(() => expect(screen.getByTestId("account-fingerprint").textContent).toBe(`fingerprint-${a}`));
    expect(mocks.read.mock.calls.every((args) => (args as unknown[])[0] === a)).toBe(true);
    mocks.read.mockClear();
    mocks.uid = b;
    mocks.cloud = Promise.resolve({ data: { cloud_sync: true }, error: null });
    act(() => mocks.listener());
    await waitFor(() => expect(screen.getByTestId("account-fingerprint").textContent).toBe(`fingerprint-${b}`));
    await act(async () => finish({ data: { cloud_sync: false }, error: null }));
    expect(screen.getByTestId("account-fingerprint").textContent).toBe(`fingerprint-${b}`);
    expect(mocks.read.mock.calls.every((args) => (args as unknown[])[0] === b)).toBe(true);
    mocks.uid = null;
    act(() => mocks.listener());
    await screen.findByRole("heading", { name: "Guest" });
    expect(screen.queryByTestId("account-fingerprint")).toBeNull();
  });
  it("keeps local source statuses when the independent cloud permission read fails", async () => {
    mocks.uid = "00000000-0000-4000-8000-000000000001";
    mocks.cloud = Promise.reject(new Error("private error"));
    // Attach synchronously: the client will await it after verifying the owner.
    void mocks.cloud.catch(() => {});
    render(<DiagnosticsPanel initialLang="en" version="0.1.0" build={null} />);
    await screen.findByTestId("account-fingerprint");
    expect(screen.getByRole("heading", { name: "Progress sources" })).toBeTruthy();
    expect(screen.queryByText("private error")).toBeNull();
  });
});

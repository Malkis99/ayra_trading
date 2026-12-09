import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSignOutOnce } from "./use-sign-out-once";

const auth = vi.hoisted(() => ({ authState: "authenticated" as string, user: { id: "u1" } as { id: string } | null, signOut: vi.fn() }));
vi.mock("./auth-context", () => ({ useAuth: () => auth }));
afterEach(() => {
  auth.signOut.mockReset();
  Object.assign(auth, { authState: "authenticated", user: { id: "u1" } });
});

describe("SETTINGS 2.0 useSignOutOnce (the sidebar and the phone profile menu)", () => {
  it("two clicks in the same moment sign out once; after it finished, it can run again", async () => {
    auth.signOut.mockResolvedValue(undefined);
    const { result } = renderHook(() => useSignOutOnce());
    await act(async () => { void result.current.run(); void result.current.run(); });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.run(); });
    expect(auth.signOut).toHaveBeenCalledTimes(2);
  });

  it("a failed sign-out frees the button again", async () => {
    auth.signOut.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useSignOutOnce());
    await act(async () => { await result.current.run().catch(() => undefined); });
    expect(result.current.busy).toBe(false);
  });

  it("shown only for a signed-in account", () => {
    expect(renderHook(() => useSignOutOnce()).result.current.shown).toBe(true);
    Object.assign(auth, { authState: "guest", user: null });
    expect(renderHook(() => useSignOutOnce()).result.current.shown).toBe(false);
    Object.assign(auth, { authState: "loading", user: null });
    expect(renderHook(() => useSignOutOnce()).result.current.shown).toBe(false);
  });
});

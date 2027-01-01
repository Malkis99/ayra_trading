import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "@/lib/billing/entitlement";
import { useMembershipAppearance } from "./MembershipAppearance";

const billing = vi.hoisted(() => ({ userId: "a" as string | undefined, plan: "Elite" as Plan, status: "ready" as "ready" | "unavailable" | "loading" }));
vi.mock("@/lib/billing/context", () => ({ useBilling: () => billing }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); billing.userId = "a"; billing.plan = "Elite"; billing.status = "ready"; });
const response = (userId: string, style: string) => ({ ok: true, json: async () => ({ userId, style }) });

describe("confirmed membership appearance", () => {
  it("requests selection and discards the effect immediately after downgrade", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response("a", "elite")));
    const view = renderHook(useMembershipAppearance);
    await act(async () => { await view.result.current.choose("elite"); });
    expect(view.result.current.style).toBe("elite");
    billing.plan = "Free"; view.rerender();
    expect(view.result.current.style).toBeUndefined();
  });
  it("never selects a paid style on an unconfirmed account", async () => {
    billing.userId = undefined; billing.plan = "Free";
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const { result } = renderHook(useMembershipAppearance);
    await act(async () => { await result.current.choose("pro"); });
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.style).toBeUndefined();
  });
  it("clears the style on account switch and rejects mismatched server identity", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response("a", "pro")));
    const view = renderHook(useMembershipAppearance);
    await act(async () => { await view.result.current.choose("pro"); });
    expect(view.result.current.style).toBe("pro");
    billing.userId = "b"; view.rerender();
    expect(view.result.current.style).toBeUndefined();
    await act(async () => { await view.result.current.choose("pro"); });
    expect(view.result.current.style).toBeUndefined();
    expect(view.result.current.failed).toBe(true);
  });
});

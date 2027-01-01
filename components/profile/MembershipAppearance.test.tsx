import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "@/lib/billing/entitlement";
import { bundledMembershipStyles, type MembershipStyle } from "@/lib/billing/universe-appearance";
import { useMembershipAppearance } from "./MembershipAppearance";

const billing = vi.hoisted(() => ({ userId: "a" as string | undefined, plan: "Elite" as Plan, status: "ready" as "ready" | "unavailable" | "loading" }));
vi.mock("@/lib/billing/context", () => ({ useBilling: () => billing }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); billing.userId = "a"; billing.plan = "Elite"; billing.status = "ready"; });
const [pro, elite] = bundledMembershipStyles;
function mockFetch(userId: string, style: MembershipStyle) {
  return vi.fn(async (url: string) => ({ ok: true, json: async () => url.endsWith("/catalog") ? { styles: bundledMembershipStyles } : { userId, style } }));
}

describe("confirmed membership appearance", () => {
  it("requests selection and discards the effect immediately after downgrade", async () => {
    vi.stubGlobal("fetch", mockFetch("a", elite));
    const view = renderHook(useMembershipAppearance);
    await waitFor(() => expect(view.result.current.styles).toHaveLength(2));
    await act(async () => { await view.result.current.choose(elite); });
    expect(view.result.current.style?.id).toBe(elite.id);
    billing.plan = "Free"; view.rerender();
    expect(view.result.current.style).toBeUndefined();
  });
  it("loads and selects a new published appearance without changing the picker", async () => {
    const added = { ...elite, id: "skin.new_edition", revision: 3, names: { ru: "Новый образ", en: "New style" } };
    const fetcher = vi.fn(async (url: string) => ({ ok: true, json: async () => url.endsWith("/catalog") ? { styles: [added] } : { userId: "a", style: added } }));
    vi.stubGlobal("fetch", fetcher);
    const { result } = renderHook(useMembershipAppearance);
    await waitFor(() => expect(result.current.styles[0]?.id).toBe(added.id));
    await act(async () => { await result.current.choose(result.current.styles[0]); });
    expect(result.current.style).toEqual(added);
    expect(fetcher.mock.calls[1][0]).toContain("style=skin.new_edition&revision=3");
  });
  it("never requests selection on an unconfirmed account", async () => {
    billing.userId = undefined; billing.plan = "Free";
    const fetcher = mockFetch("a", pro); vi.stubGlobal("fetch", fetcher);
    const { result } = renderHook(useMembershipAppearance);
    await waitFor(() => expect(result.current.styles).toHaveLength(2));
    await act(async () => { await result.current.choose(pro); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.style).toBeUndefined();
  });
  it("clears the style on account switch and rejects mismatched server identity", async () => {
    vi.stubGlobal("fetch", mockFetch("a", pro));
    const view = renderHook(useMembershipAppearance);
    await waitFor(() => expect(view.result.current.styles).toHaveLength(2));
    await act(async () => { await view.result.current.choose(pro); });
    expect(view.result.current.style?.id).toBe(pro.id);
    billing.userId = "b"; view.rerender();
    expect(view.result.current.style).toBeUndefined();
    await act(async () => { await view.result.current.choose(pro); });
    expect(view.result.current.style).toBeUndefined();
    expect(view.result.current.failed).toBe(true);
  });
});

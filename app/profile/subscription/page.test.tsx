import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import SubscriptionPage from "./page";

const state = vi.hoisted(() => ({ auth: "authenticated", billing: { userId: "owner", plan: "Pro", status: "ready", subscription: { plan: "Pro", status: "ending", paid_through: "2027-02-01T00:00:00Z" }, creemTestEnabled: false } }));
vi.mock("@/lib/context", () => ({ useApp: () => ({ lang: "ru", dict: ru }) }));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => ({ authState: state.auth }) }));
vi.mock("@/lib/billing/context", () => ({ useBilling: () => state.billing }));
vi.mock("@/components/billing/CreemTestPanel", () => ({ CreemTestPanel: () => null }));
vi.mock("@/components/billing/TestPlanChangePanel", () => ({ TestPlanChangePanel: () => null }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  state.auth = "authenticated";
  state.billing.creemTestEnabled = false;
  state.billing.plan = "Pro";
});
const t = ru.plans.management;
describe("profile subscription management", () => {
  it("shows the verified tier, ending state and released capabilities only", () => {
    render(<SubscriptionPage />);
    expect(screen.getByText(t.ending)).toBeTruthy();
    expect(screen.getByText(t.featureNames.proCosmetics)).toBeTruthy();
    expect(screen.queryByText(t.featureNames.eliteCosmetics)).toBeNull();
    expect(screen.queryByText(t.history)).toBeNull();
  });
  it("does not fetch private history for a guest", () => {
    state.auth = "guest";
    state.billing.creemTestEnabled = true;
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(<SubscriptionPage />);
    expect(screen.getByText(t.guest)).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.queryByText(t.history)).toBeNull();
  });
  it("shows a reconciled test refund without granting Elite access", async () => {
    state.billing.creemTestEnabled = true;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ userId: "owner", available: true, hasMore: false, items: [{ id: "transaction", plan: "Elite", status: "refunded", amountPaid: 2490, refundedAmount: 2490, currency: "USD", observedAt: "2027-01-01T00:00:00Z", periodEnd: "2027-02-01T00:00:00Z" }] }))));
    render(<SubscriptionPage />);
    await waitFor(() => expect(screen.getByText("Elite")).toBeTruthy());
    expect(screen.queryByText(t.featureNames.eliteCosmetics)).toBeNull();
    expect(screen.getAllByText(t.refunded).length).toBeGreaterThan(0);
  });
  it("rejects a response from another account", async () => {
    state.billing.creemTestEnabled = true;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ userId: "another", available: true, items: [], hasMore: false }))));
    render(<SubscriptionPage />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(t.historyError));
    expect(screen.queryByText(t.historyEmpty)).toBeNull();
  });
});

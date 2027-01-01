import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { BillingProvider, useBilling } from "./context";

const auth = vi.hoisted(() => ({ authState: "authenticated", user: { id: "a" }, isSpaceReady: true }));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));

function Display() {
  const { plan, status } = useBilling();
  return <div>{plan}:{status}</div>;
}
const app = () => <BillingProvider><Display /></BillingProvider>;
const paid = { plan: "Elite", status: "active", paid_through: new Date(Date.now() + 86_400_000).toISOString() };
const response = (body: object) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth.authState = "authenticated";
  auth.user = { id: "a" };
});

describe("billing account isolation", () => {
  it("cannot elevate a server-confirmed Free account using a client-visible record", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ userId: "a", plan: "Free", subscription: paid })));
    render(app());
    await waitFor(() => expect(screen.getByText("Free:ready")).toBeTruthy());
  });
  it("clears paid access immediately when switching accounts", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ userId: "a", plan: "Elite", subscription: paid }))
      .mockResolvedValueOnce(response({ userId: "a", plan: "Elite", subscription: paid }));
    vi.stubGlobal("fetch", fetcher);
    const view = render(app());
    await waitFor(() => expect(screen.getByText("Elite:ready")).toBeTruthy());
    auth.user = { id: "b" };
    view.rerender(app());
    expect(screen.queryByText("Elite:ready")).toBeNull();
    await waitFor(() => expect(screen.getByText("Free:unavailable")).toBeTruthy());
  });
  it("never requests or grants paid access for a guest", () => {
    auth.authState = "guest";
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(app());
    expect(screen.getByText("Free:ready")).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

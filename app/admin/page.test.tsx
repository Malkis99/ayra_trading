import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminDashboard from "./page";
import { ru } from "@/lib/i18n/dictionaries/ru";
const access = vi.hoisted(() => ({ allowed: true, loading: false, userId: "owner" }));
vi.mock("@/lib/admin/use-access", () => ({ useAdminAccess: () => access }));
vi.mock("@/lib/context", () => ({ useApp: () => ({ dict: ru, lang: "ru" }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); access.allowed = true; });
const overview = { metrics: { accounts: 5, verifiedAccounts: 4, pro: 2, elite: 1, published: 3 }, system: { catalogDatabase: true, administration: true, creemTest: false, releasedFeatures: 5,totalFeatures: 10 } };

describe("owner dashboard", () => {
  it("does not request or display administrative data for denied users", () => {
    access.allowed = false; const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher); render(<AdminDashboard />);
    expect(screen.getByText(ru.admin.forbidden)).toBeTruthy(); expect(fetcher).not.toHaveBeenCalled();
  });
  it("shows actual metrics and searches accounts by email and plan", async () => {
    const fetcher = vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes("section=overview") ? overview : { rows: [{ id: "a", email: "test@example.com", verified: true, plan: "Pro", billing_status: "active", paid_through: null }],hasMore:false } }));
    vi.stubGlobal("fetch", fetcher); render(<AdminDashboard />);
    expect(await screen.findByText(ru.admin.metrics.verifiedAccounts)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: ru.admin.accounts }));
    expect(await screen.findByText("test@example.com")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(ru.admin.search), { target: { value: "test" } });
    fireEvent.change(screen.getByLabelText(ru.admin.plan), { target: { value: "Pro" } });
    fireEvent.click(screen.getByRole("button", { name: ru.admin.find }));
    await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes("q=test&plan=Pro"))).toBe(true));
  });
});

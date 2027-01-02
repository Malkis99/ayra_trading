"use client";

import React, { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { effectivePlan, type Plan, type Subscription } from "./entitlement";

type BillingState = { userId?: string; plan: Plan; status: "loading" | "ready" | "unavailable"; creemTestEnabled?: boolean; subscription?: Subscription | null };
const BillingContext = createContext<BillingState>({ plan: "Free", status: "unavailable" });
type AccountState = { userId: string; plan: Plan; subscription: Subscription | null; status: "ready" | "unavailable"; creemTestEnabled?: boolean };

export function BillingProvider({ children }: { children: ReactNode }) {
  const { authState, user, isSpaceReady } = useAuth();
  const userId = authState === "authenticated" && isSpaceReady ? user?.id : undefined;
  const [account, setAccount] = useState<AccountState | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setAccount(null);
    if (!userId) return;
    let controller: AbortController | undefined;
    let active = true;
    async function refresh() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/billing/status", { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error("Subscription unavailable");
        const result = await response.json();
        if (result.userId !== userId) throw new Error("Session changed");
        if (active && !request.signal.aborted) {
          setNow(Date.now());
          setAccount({ userId: result.userId, plan: result.plan, subscription: result.subscription, status: "ready", creemTestEnabled: result.creemTestEnabled === true });
        }
      } catch {
        if (active && !request.signal.aborted) setAccount({ userId: userId!, plan: "Free", subscription: null, status: "unavailable" });
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener("focus", refresh);
    };
  }, [userId]);

  const current = account?.userId === userId ? account : null;
  useEffect(() => {
    const expiry = Date.parse(current?.subscription?.paid_through ?? "");
    if (!Number.isFinite(expiry) || expiry <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(expiry - now, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [current, now]);
  const value: BillingState = {
    userId: current?.status === "ready" ? current.userId : undefined,
    plan: current && current.plan === effectivePlan(current.subscription, now) ? current.plan : "Free",
    subscription: current?.status === "ready" ? current.subscription : null,
    creemTestEnabled: current?.creemTestEnabled === true,
    status: authState === "loading" || (authState === "authenticated" && (!userId || !current))
      ? "loading" : current?.status ?? "ready",
  };
  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}

export function useBilling() {
  return useContext(BillingContext);
}

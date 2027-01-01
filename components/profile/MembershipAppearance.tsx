"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/context";
import { useBilling } from "@/lib/billing/context";
import { canWearMembershipStyle, membershipStyles, type MembershipStyle } from "@/lib/billing/universe-appearance";

export function useMembershipAppearance() {
  const { userId, plan, status } = useBilling();
  const [selection, setSelection] = useState<{ style: MembershipStyle; userId: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    setSelection(null);
    setPending(false);
    setFailed(false);
    return () => request.current?.abort();
  }, [userId]);
  const style = selection && selection.userId === userId && status === "ready" && canWearMembershipStyle(plan, selection.style)
    ? selection.style : undefined;
  async function choose(next: MembershipStyle | undefined) {
    request.current?.abort();
    setPending(false);
    setFailed(false);
    if (!next) { setSelection(null); return; }
    if (!userId || status !== "ready" || !canWearMembershipStyle(plan, next)) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const response = await fetch(`/api/billing/universe/appearance?style=${next}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Style unavailable");
      const result = await response.json();
      if (result.userId !== userId || result.style !== next) throw new Error("Style mismatch");
      if (!controller.signal.aborted) setSelection({ style: next, userId });
    } catch {
      if (!controller.signal.aborted) { setSelection(null); setFailed(true); }
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }
  return { style, choose, pending, failed, plan, status };
}

export function MembershipAppearancePicker({ style, choose, pending, failed, plan, status }: ReturnType<typeof useMembershipAppearance>) {
  const { dict } = useApp();
  const t = dict.plans.universe;
  return (
    <section className="space-y-2 rounded-xl border border-line bg-s1/60 p-3" data-testid="membership-appearance">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-tx">{t.appearance}</h3>
        <Link href="/plans" className="inline-flex min-h-[44px] items-center px-2 text-xs text-vi underline-offset-2 hover:underline">{dict.plans.title}</Link>
      </div>
      <div role="group" aria-label={t.appearance} className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!style} onClick={() => void choose(undefined)} className="min-h-11 rounded-lg border border-line px-3 text-xs aria-pressed:border-vi">{t.standard}</button>
        {(["pro", "elite"] as const).map(id => {
          const available = status === "ready" && canWearMembershipStyle(plan, id);
          return (
            <button key={id} type="button" disabled={!available || pending} aria-pressed={style === id} onClick={() => void choose(id)} data-testid={`membership-style-${id}`} className="min-h-11 rounded-lg border border-line px-3 text-xs aria-pressed:border-vi disabled:opacity-60">
              <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: membershipStyles[id].accent }} aria-hidden="true" />
              {t[id]}{!available && <span className="ml-1 text-mu">({t.locked})</span>}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-mu" role="status">{failed ? t.unavailable : pending ? t.checking : t.appearanceHint}</p>
    </section>
  );
}

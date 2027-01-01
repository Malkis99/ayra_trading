"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/context";
import { useBilling } from "@/lib/billing/context";
import { billingFeatures } from "@/lib/billing/features";
import { canWearMembershipStyle, toMembershipStyle, type MembershipStyle } from "@/lib/billing/universe-appearance";
import { validateContentEntry } from "@/lib/universe/catalog.mjs";

function parseStyles(value: unknown): MembershipStyle[] {
  if (!Array.isArray(value)) throw Error("Invalid catalog");
  return value.map(raw => {
    const style = toMembershipStyle(validateContentEntry({ id: raw.id, revision: raw.revision, kind: "skin", feature: raw.feature, names: raw.names, definition: raw.palette }));
    if (!style) throw Error("Invalid style");
    return style;
  });
}

export function useMembershipAppearance() {
  const { userId, plan, status } = useBilling();
  const [styles, setStyles] = useState<MembershipStyle[]>([]);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [selection, setSelection] = useState<{ style: MembershipStyle; userId: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    let controller: AbortController | undefined;
    async function refresh() {
      controller?.abort();
      const current = new AbortController(); controller = current;
      try {
        const response = await fetch("/api/billing/universe/catalog", { cache: "no-store", signal: current.signal });
        if (!response.ok) throw Error("Catalog unavailable");
        const result = parseStyles((await response.json()).styles);
        if (!current.signal.aborted) { setStyles(result); setCatalogFailed(false); }
      } catch {
        if (!current.signal.aborted) { setStyles([]); setCatalogFailed(true); }
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => { controller?.abort(); window.removeEventListener("focus", refresh); };
  }, []);
  useEffect(() => {
    setSelection(null); setPending(false); setFailed(false);
    return () => request.current?.abort();
  }, [userId]);
  const style = selection && selection.userId === userId && status === "ready" && canWearMembershipStyle(plan, selection.style)
    && styles.some(item => item.id === selection.style.id && item.revision === selection.style.revision) ? selection.style : undefined;
  async function choose(next: MembershipStyle | undefined) {
    request.current?.abort(); setPending(false); setFailed(false);
    if (!next) { setSelection(null); return; }
    if (!userId || status !== "ready" || !canWearMembershipStyle(plan, next)) return;
    const controller = new AbortController(); request.current = controller; setPending(true);
    try {
      const response = await fetch(`/api/billing/universe/appearance?style=${encodeURIComponent(next.id)}&revision=${next.revision}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw Error("Style unavailable");
      const result = await response.json();
      const [confirmed] = parseStyles([result.style]);
      if (result.userId !== userId || confirmed.id !== next.id || confirmed.revision !== next.revision) throw Error("Style mismatch");
      if (!controller.signal.aborted) setSelection({ style: confirmed, userId });
    } catch {
      if (!controller.signal.aborted) { setSelection(null); setFailed(true); }
    } finally { if (!controller.signal.aborted) setPending(false); }
  }
  return { style, styles, choose, pending, failed: failed || catalogFailed, plan, status };
}

export function MembershipAppearancePicker({ style, styles, choose, pending, failed, plan, status }: ReturnType<typeof useMembershipAppearance>) {
  const { dict, lang } = useApp();
  const t = dict.plans.universe;
  return (
    <section className="space-y-2 rounded-xl border border-line bg-s1/60 p-3" data-testid="membership-appearance">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-tx">{t.appearance}</h3>
        <Link href="/plans" className="inline-flex min-h-[44px] items-center px-2 text-xs text-vi underline-offset-2 hover:underline">{dict.plans.title}</Link>
      </div>
      <div role="group" aria-label={t.appearance} className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!style} onClick={() => void choose(undefined)} className="min-h-11 rounded-lg border border-line px-3 text-xs aria-pressed:border-vi">{t.standard}</button>
        {styles.map(item => {
          const available = status === "ready" && canWearMembershipStyle(plan, item);
          return (
            <button key={item.id} type="button" disabled={!available || pending} aria-pressed={style?.id === item.id && style.revision === item.revision} onClick={() => void choose(item)} data-testid={`membership-style-${item.id}`} className="min-h-11 rounded-lg border border-line px-3 text-xs aria-pressed:border-vi disabled:opacity-60">
              <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.palette.accent }} aria-hidden="true" />
              {item.names[lang]} — {billingFeatures[item.feature].minimumPlan}{!available && <span className="ml-1 text-mu">({t.locked})</span>}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-mu" role="status">{failed ? t.unavailable : pending ? t.checking : t.appearanceHint}</p>
    </section>
  );
}

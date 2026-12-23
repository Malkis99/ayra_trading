"use client";

import React from "react";
import { cn } from "@/components/ui/cn";
import type { WindowMessages } from "@/lib/companion/window-messages";
import type { CompanionMessages } from "@/lib/companion/messages";
import type { CompanionStore } from "@/lib/companion/use-companion";
import type { CompanionFacts } from "@/lib/companion/use-facts";
import type { PlaceId } from "@/lib/companion/places";
import type { CompanionTab } from "./ui-event";

/** Small pieces of the companion's window, one look for every page of it. */
export const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";
export const block = "rounded-[11px] bg-s1 p-3";

export interface PageProps {
  t: CompanionMessages;
  w: WindowMessages;
  store: CompanionStore;
  facts: CompanionFacts;
  go: (tab: CompanionTab) => void;
  /** The person leaves for a page of the site. */
  leave: () => void;
  show: (id: PlaceId) => void;
}

/** A choice from a short list; `on` is the chosen one. */
export const Pick = ({ on, className, ...rest }: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-pressed={on} className={cn("min-h-[44px] rounded-sm px-2.5 text-xs transition-colors md:min-h-[30px]", ring, on ? "bg-pri font-semibold text-white" : "bg-s1 text-tx hover:bg-s2", className)} {...rest} />
);
export const chip = (strong?: boolean) => cn("inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-sm px-3 text-xs font-semibold transition-colors disabled:opacity-50 md:min-h-[32px]", ring, strong ? "bg-pri text-white hover:brightness-125" : "bg-s2 text-tx hover:brightness-125");
export const ChipButton = ({ strong, className, ...rest }: { strong?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={cn(chip(strong), className)} {...rest} />;
export const IconButton = ({ label, on, className, children, ...rest }: { label: string; on?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-label={label} title={label} aria-pressed={on} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-sm transition-colors md:h-[30px] md:w-[30px]", ring, on ? "bg-pri/45 text-tx" : "text-mu hover:bg-s2 hover:text-tx", className)} {...rest}>{children}</button>
);
export const Head = ({ children }: { children: React.ReactNode }) => <h3 className="px-1 pt-1 text-xs text-mu">{children}</h3>;

/** A ring with a word inside and its name under it. */
export function Gauge({ value, text, label, tone = "vi", size = 46 }: { /** 0..1. */ value: number; text: string; label?: string; tone?: "vi" | "success" | "danger" | "mu"; size?: number }) {
  const r = size / 2 - 2.5, all = 2 * Math.PI * r;
  return (
    <span className="flex min-w-0 flex-col items-center gap-0.5">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className={{ vi: "text-vi", success: "text-success", danger: "text-danger", mu: "text-mu" }[tone]}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-line))" strokeWidth={4} />
        {value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeDasharray={`${all * Math.min(1, value)} ${all}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
        <text x="50%" y="50%" dy=".35em" textAnchor="middle" fill="rgb(var(--c-tx))" fontSize={text.length > 4 ? size * 0.21 : size * 0.27} fontWeight={600}>{text}</text>
      </svg>
      {label && <span className="max-w-full truncate text-[11px] text-mu">{label}</span>}
    </span>
  );
}
export const newId = (kind: string) => `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
/** «$1 250», «−35 EUR». */
export const cash = (v: number, currency: string | null | undefined, lang: string) => {
  const n = Math.abs(v).toLocaleString(lang === "ru" ? "ru-RU" : "en-US", { maximumFractionDigits: Math.abs(v) < 1000 && v % 1 ? 2 : 0 }), minus = v < 0 ? "−" : "";
  return !currency || currency === "USD" ? `${minus}$${n}` : `${minus}${n} ${currency}`;
};
export const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100) / 100)}`;

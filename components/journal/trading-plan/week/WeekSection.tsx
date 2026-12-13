"use client";

import React, { useState } from "react";
import { ChevronRight } from "lucide-react";

type Props = {
  id: string;
  title: string;
  hint: string;
  /** Short state next to the title, e.g. «3 из 10». */
  meta?: string;
  /** Sections with content (and goals) start open; empty ones start closed so a phone shows the outline first. */
  defaultOpen: boolean;
  className?: string;
  children: React.ReactNode;
};

/** One collapsible block of the week plan. */
export function WeekSection({ id, title, hint, meta, defaultOpen, className = "", children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details id={id} open={open} onToggle={event => setOpen(event.currentTarget.open)} className={`card border border-line p-4 ${className}`} data-testid={id}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-tx">{title}</span>
          <span className="block text-xs text-mu">{hint}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs text-mu">
          {meta && <span className="tabular-nums">{meta}</span>}
          <ChevronRight size={16} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />
        </span>
      </summary>
      <div className="mt-3 space-y-3 border-t border-line pt-3">{children}</div>
    </details>
  );
}

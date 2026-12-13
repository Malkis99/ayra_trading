"use client";

import React from "react";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";

type Props = {
  backLabel: string;
  nextLabel: string;
  backDisabled: boolean;
  nextDisabled: boolean;
  busy: boolean;
  onBack: () => void;
  onNext: () => void;
  children?: React.ReactNode;
};

/** Secondary skip actions have their own wrapping row; primary navigation never competes for its width. */
export function AwakeningActions({ backLabel, nextLabel, backDisabled, nextDisabled, busy, onBack, onNext, children }: Props) {
  return (
    <footer className="relative z-20 shrink-0 border-t border-line/40 bg-ink/95 px-[var(--aw-pad)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:col-start-2 md:row-start-2">
      <div className="mx-auto grid w-full max-w-[var(--aw-col)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <div className="col-span-2 flex min-w-0 flex-wrap justify-end gap-1 empty:hidden">{children}</div>
        <Button variant="secondary" disabled={backDisabled} onClick={onBack} className="justify-self-start px-3">
          <ArrowLeft size={16} aria-hidden="true" />
          {backLabel}
        </Button>
        <Button disabled={nextDisabled} onClick={onNext} aria-label={nextLabel} aria-busy={busy} className="min-w-[132px] justify-self-end px-4 sm:min-w-[160px]">
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <>{nextLabel}<ArrowRight size={16} aria-hidden="true" /></>}
        </Button>
      </div>
    </footer>
  );
}

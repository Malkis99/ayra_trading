"use client";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Popover, useOutsideClose } from "@/components/ui/forms/popover";
import type { Dictionary } from "@/lib/i18n/types";
import { mistakeCountText } from "@/lib/journal/professional-trades";

/** Read-only projection of stored mistake IDs. Uses the existing viewport-positioned portal. */
export function TradeMistakes({ mistakes = [], dict, lang }: { mistakes?: string[]; dict: Dictionary; lang: string }) {
  const anchor = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), [pinned, setPinned] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();
  const cancelHover = () => { if (hoverTimer.current !== null) clearTimeout(hoverTimer.current); hoverTimer.current = null; };
  const close = useCallback(() => { setOpen(false); setPinned(false); }, []);
  useOutsideClose([anchor, panel], open, close);
  useEffect(() => () => { if (hoverTimer.current !== null) clearTimeout(hoverTimer.current); }, []);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); close(); anchor.current?.focus(); } };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [open, close]);
  const leave = () => { cancelHover(); hoverTimer.current = setTimeout(() => { if (!pinned) setOpen(false); }, 120); };
  if (!mistakes.length) return <>—</>;
  const label = mistakeCountText(mistakes.length, dict.journal.professional.mistakeCount, lang);
  return <>
    <button ref={anchor} type="button" aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog"
      className="inline-flex min-h-8 max-w-full items-center rounded px-1.5 text-xs text-mu hover:bg-s2 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
      onPointerEnter={event => { if (event.pointerType === "mouse") { cancelHover(); setOpen(true); } }} onPointerLeave={leave}
      onClick={event => { event.stopPropagation(); cancelHover(); if (pinned) close(); else { setOpen(true); setPinned(true); } }}
      onKeyDown={event => event.stopPropagation()} onBlur={event => { if (!panel.current?.contains(event.relatedTarget as Node) && !pinned) setOpen(false); }}>{label}</button>
    <Popover anchor={anchor} panelRef={panel} open={open} id={id} role="dialog" aria-label={label} minWidth={240} preferredHeight={300}>
      <div onPointerEnter={cancelHover} onPointerLeave={leave} onClick={event => event.stopPropagation()} className="overflow-y-auto p-3 text-sm whitespace-normal" style={{ overflowWrap: "anywhere" }}>
        <ul className="list-disc space-y-2 pl-4">{mistakes.map((mistake, index) => <li key={`${index}:${mistake}`}>{dict.journal.mistakes[mistake as keyof typeof dict.journal.mistakes] ?? mistake}</li>)}</ul>
      </div>
    </Popover>
  </>;
}

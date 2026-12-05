"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { useProfileDisplay } from "./use-profile-display";
import { DEFAULT_PROFILE_DISPLAY, DISPLAY_SECTIONS } from "@/lib/storage/profile-display";

export function ProfileDisplaySettings() {
  const { dict, showToast } = useApp(), t = dict.profile.display;
  const { display, save } = useProfileDisplay();
  const persist = (next: typeof display) => { if (!save(next)) showToast(t.error); };
  return <section className="space-y-2 rounded-xl border border-line bg-s1/70 p-3" aria-labelledby="profile-display-title" data-testid="profile-display-settings">
    <h2 id="profile-display-title" className="text-sm font-semibold">{t.title}</h2>
    <p className="text-xs text-mu">{t.hint}</p>
    <div className="divide-y divide-line/60">{DISPLAY_SECTIONS.map(key => <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2 text-xs">
      <span>{t[key]}</span><input type="checkbox" checked={display[key]} onChange={event => persist({ ...display, [key]: event.target.checked })} className="h-4 w-4 shrink-0 accent-vi focus-visible:outline-2 focus-visible:outline-vi" />
    </label>)}</div>
    <button type="button" onClick={() => persist(DEFAULT_PROFILE_DISPLAY)} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-xs text-vi hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.reset}</button>
  </section>;
}

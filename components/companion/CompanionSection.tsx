"use client";

import React from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui";
import { useApp } from "@/lib/context";
import { companionMessages } from "@/lib/companion/messages";
import { CompanionLook } from "./CompanionLook";
import { CompanionSwitch } from "./CompanionSwitch";
import { openCompanion } from "./ui-event";

/** The companion on the profile's Wardrobe tab, under the look of the person's own character. */
export function CompanionSection() {
  const { lang } = useApp();
  const t = companionMessages(lang);
  return (
    <section id="companion" className="space-y-4 rounded-2xl border border-line bg-s1/70 p-4" aria-labelledby="companion-title" data-testid="companion-section">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h2 id="companion-title" className="text-sm font-semibold text-tx">{t.look.title}</h2>
          <p className="mt-0.5 text-xs text-mu">{t.look.hint}</p>
        </div>
        <Button variant="secondary" onClick={() => openCompanion("settings")}><SlidersHorizontal size={15} aria-hidden="true" />{t.look.more}</Button>
      </div>
      <div className="rounded-xl border border-line bg-s2/40 px-3.5 py-2"><CompanionSwitch /></div>
      <CompanionLook />
    </section>
  );
}

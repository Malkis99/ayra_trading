"use client";

import React from "react";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui";
import { Toggle } from "@/components/ui/forms/choice";
import { useApp } from "@/lib/context";
import { companionMessages } from "@/lib/companion/messages";
import { moreMessages } from "@/lib/companion/more-messages";
import { useCompanion } from "@/lib/companion/use-companion";
import { openCompanion } from "./ui-event";

/** The one switch of the companion: on or off for the whole site, saved at once. */
export function CompanionSwitch() {
  const { lang, showToast } = useApp();
  const { settings, update } = useCompanion();
  const m = moreMessages(lang).off;
  return <div data-testid="companion-switch"><Toggle label={m.label} description={settings.on ? m.on : m.off} checked={settings.on} onChange={(on) => { if (!update({ on })) showToast(companionMessages(lang).look.failed); else if (on) showToast(m.back); }} /></div>;
}

/** The card in the settings of the site: the way back when the companion is off. */
export function CompanionSettingsCard() {
  const { lang } = useApp();
  const { settings } = useCompanion();
  const m = moreMessages(lang).off;
  return (
    <div id="companion" className="card space-y-4" data-testid="companion-settings-card">
      <h4 className="h4 flex items-center gap-2"><Bot size={18} className="text-vi" aria-hidden="true" /><span>{m.title}</span></h4>
      <div className="rounded-xl border border-line bg-s2/40 px-3.5 py-2"><CompanionSwitch /></div>
      {settings.on && <Button variant="secondary" size="sm" onClick={() => openCompanion("settings")}>{companionMessages(lang).look.more}</Button>}
    </div>
  );
}

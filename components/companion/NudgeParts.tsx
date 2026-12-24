"use client";

import React from "react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui";
import { formatString } from "@/lib/i18n";
import { COMPANION_MANNERS, type CompanionSettings } from "@/lib/companion/model";
import type { CompanionMessages } from "@/lib/companion/messages";
import type { Nudge, NudgeAction } from "@/lib/companion/nudges";

const LINKS: Partial<Record<NudgeAction, string>> = {
  plan: "/journal?tab=plan", trades: "/journal?tab=trades", quests: "/quests", market: "/market?tab=calendar", account: "/journal?tab=accounts",
};

export const companionName = (t: CompanionMessages, s: Pick<CompanionSettings, "name" | "skin">) => s.name || t.skins[s.skin];

export function nudgeText(t: CompanionMessages, n: Nudge, settings: CompanionSettings, userName: string): string {
  const params: Record<string, string | number> = { ...n.params, name: userName, me: companionName(t, settings) };
  if (n.id === "session") params.session = t.sessions[String(n.params.session)] ?? "";
  return formatString(t.say[n.id][COMPANION_MANNERS.indexOf(settings.manner)], params);
}

/** Buttons of one remark: page links are real links, so an unsaved profile form still asks first. */
export function NudgeActions({ nudge, t, onAction }: { nudge: Nudge; t: CompanionMessages; onAction: (action: NudgeAction, nudge: Nudge) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {nudge.actions.map((a, i) => {
        const cls = buttonClasses(i === 0 ? "primary" : "secondary", "sm");
        const href = LINKS[a];
        return href ? (
          <Link key={a} href={href} onClick={() => onAction(a, nudge)} className={cls} data-action={a}>{t.actions[a]}</Link>
        ) : (
          <button key={a} type="button" onClick={() => onAction(a, nudge)} className={cls} data-action={a}>{t.actions[a]}</button>
        );
      })}
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Input, Segmented } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { formatString } from "@/lib/i18n";
import {
  COLOR_SWATCH, COMPANION_COLOR_IDS, COMPANION_SIZES, COMPANION_SKINS, COMPANION_WEAR, COMPANION_WEAR_IDS, NAME_LIMIT, wearUnlocked, type CompanionSettings, type CompanionSize,
} from "@/lib/companion/model";
import { companionMessages } from "@/lib/companion/messages";
import { useCompanion } from "@/lib/companion/use-companion";
import { Companion } from "./Companion";

const h = "mb-2 text-xs font-semibold uppercase tracking-wide text-mu";
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi";
const card = (selected: boolean) => cn("relative flex min-h-[44px] flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center text-xs font-semibold transition-colors", focus, selected ? "border-vi bg-vi/15 text-tx" : "border-edge bg-field text-mu hover:border-vi/60 hover:text-tx");

/** Who the companion is: character, colour, accessory, name and size. Every choice is saved at once. */
export function CompanionLook() {
  const { lang, showToast } = useApp();
  const { gameState } = useGame();
  const { settings, update } = useCompanion();
  const t = companionMessages(lang), l = t.look;
  const [name, setName] = useState(settings.name);
  useEffect(() => setName(settings.name), [settings.name]);
  const save = (patch: Partial<CompanionSettings>) => { if (!update(patch)) showToast(l.failed); };
  const wear = wearUnlocked(settings.wear, gameState.level) ? settings.wear : "none";

  return (
    <div className="space-y-4" data-testid="companion-look">
      <div role="group" aria-label={l.character}>
        <p className={h} aria-hidden="true">{l.character}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {COMPANION_SKINS.map((skin) => (
            <button key={skin} type="button" aria-pressed={settings.skin === skin} onClick={() => save({ skin })} className={card(settings.skin === skin)} data-testid={`companion-skin-${skin}`}>
              <Companion skin={skin} color={settings.color} wear={wear} size={64} still={settings.skin !== skin} />
              {t.skins[skin]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-mu" aria-live="polite">{t.about[settings.skin]}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div role="group" aria-label={l.color}>
          <p className={h} aria-hidden="true">{l.color}</p>
          <div className="flex flex-wrap gap-2.5">
            {COMPANION_COLOR_IDS.map((c) => (
              <button key={c} type="button" aria-pressed={settings.color === c} aria-label={t.colors[c]} title={t.colors[c]} onClick={() => save({ color: c })} style={{ backgroundColor: COLOR_SWATCH[c] }} data-testid={`companion-color-${c}`}
                className={cn("h-11 w-11 rounded-full border-2 transition-transform focus-visible:ring-offset-2 focus-visible:ring-offset-ink", focus, settings.color === c ? "scale-110 border-tx shadow-[0_0_0_3px_rgb(var(--c-vi)/0.55)]" : "border-transparent hover:scale-105")} />
            ))}
          </div>
        </div>
        <Input label={l.name} value={name} maxLength={NAME_LIMIT} placeholder={t.skins[settings.skin]} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== settings.name && save({ name })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} data-testid="companion-name" />
      </div>
      <div role="group" aria-label={l.wear}>
        <p className={h} aria-hidden="true">{l.wear}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {COMPANION_WEAR_IDS.map((w) => {
            const open = wearUnlocked(w, gameState.level);
            return (
              <button key={w} type="button" aria-pressed={wear === w} disabled={!open} onClick={() => save({ wear: w })} className={cn(card(wear === w), "justify-center disabled:cursor-not-allowed disabled:opacity-60")} data-testid={`companion-wear-${w}`}>
                <span>{t.wear[w]}</span>
                {!open && <span className="flex items-center gap-1 text-[11px] font-normal"><Lock size={11} aria-hidden="true" />{formatString(t.locked, { level: COMPANION_WEAR[w] })}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <Segmented<CompanionSize> label={l.size} value={settings.size} onChange={(size) => save({ size })} options={(Object.keys(COMPANION_SIZES) as CompanionSize[]).map((value) => ({ value, label: t.sizes[value], tone: "neutral" }))} />
      <p className="text-xs text-mu">{l.saved}</p>
    </div>
  );
}

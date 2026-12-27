"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { wearUnlocked } from "@/lib/companion/model";
import { companionMessages } from "@/lib/companion/messages";
import { useCompanion } from "@/lib/companion/use-companion";
import { Companion } from "./Companion";
import { companionName } from "./NudgeParts";
import { openCompanion } from "./ui-event";

/** The companion beside the person's character on the profile stage; a click opens its panel. */
export function StageCompanion({ size, onOpen }: { size?: number; onOpen?: () => void }) {
  const { lang } = useApp();
  const { gameState } = useGame();
  const { settings } = useCompanion();
  const t = companionMessages(lang);
  if (!settings.on && !size) return null; // turned off: not on the stage either
  return (
    <button type="button" onClick={() => { onOpen?.(); openCompanion("now"); }} aria-haspopup="dialog" aria-label={`${t.open}: ${companionName(t, settings)}`} title={companionName(t, settings)} data-testid={size ? "companion-small" : "stage-companion"} style={size ? { width: size } : undefined}
      className="w-[clamp(64px,19%,118px)] shrink-0 rounded-2xl transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi motion-safe:hover:scale-105">
      <Companion skin={settings.skin} color={settings.color} wear={wearUnlocked(settings.wear, gameState.level) ? settings.wear : "none"} className="h-auto w-full" />
    </button>
  );
}

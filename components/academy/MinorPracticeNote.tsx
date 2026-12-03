"use client";

import React from "react";
import { ShieldAlert } from "lucide-react";
import { useApp } from "@/lib/context";
import { useOptionalGame } from "@/lib/game-context";

/**
 * Owner decision В10: a 16–17 account keeps the explanation, practice with leverage and risky operations is limited.
 * Loaded only on the few topics that carry the restriction (the game module is large).
 */
export default function MinorPracticeNote() {
  const { dict } = useApp();
  if (!useOptionalGame()?.gameState.profile?.minorMode) return null;
  return (
    <p className="flex gap-2 rounded-lg bg-s2/60 p-3 text-[13px] text-mu" data-testid="academy-minor-note">
      <ShieldAlert size={16} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" />{dict.academy.minorPractice}
    </p>
  );
}

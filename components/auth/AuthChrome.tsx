"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { Logo } from "@/components/brand/Logo";

/** The sign-in screens' shared look (/login, /verify-email): one set of buttons, the logo and the RU/EN switch. */
export const authPrimaryBtn =
  "relative flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pri via-[#6b4bb4] to-pri text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_rgba(163,138,209,0.8)] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi focus-visible:ring-offset-2 focus-visible:ring-offset-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";
export const authSecondaryBtn =
  "flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-edge text-sm font-semibold text-tx transition hover:border-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi disabled:cursor-not-allowed disabled:text-mu disabled:hover:border-edge";
export const authLinkBtn =
  "inline-flex items-center gap-1 text-xs text-mu hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi rounded";

export function AuthLangSwitch() {
  const { dict, lang, setLanguage } = useApp();
  return (
    <div className="fixed right-4 top-4 z-20 flex items-center rounded-lg border border-line bg-s2/60 p-0.5 backdrop-blur" role="group" aria-label={dict.settings.languageLabel}>
      {(["ru", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLanguage(l)}
          className={`h-8 min-w-[36px] rounded-md px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${
            lang === l ? "bg-pri text-white" : "text-mu hover:text-tx"
          }`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function AuthLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "mb-4 text-center" : "mb-6 text-center"}>
      {/* smaller on phones, so the whole card still fits the screen */}
      <Logo variant="full" height={compact ? 64 : 92} priority className="mx-auto sm:hidden" />
      <Logo variant="full" height={compact ? 88 : 136} priority className="mx-auto hidden sm:block" />
    </div>
  );
}

"use client";

import React from "react";
import { buttonClasses } from "@/components/ui";
import { useApp } from "@/lib/context";
import { Logo } from "@/components/brand/Logo";

/** The sign-in screens' shared look (/login, /verify-email): one set of buttons, the logo and the RU/EN switch. */
export const authPrimaryBtn = buttonClasses("primary", "md", "relative w-full");
export const authSecondaryBtn = buttonClasses("secondary", "md", "w-full");
export const authLinkBtn = buttonClasses("ghost", "sm");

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
          className={`h-11 min-w-[44px] md:h-9 md:min-w-9 rounded-md px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${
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

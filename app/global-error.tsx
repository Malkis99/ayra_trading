"use client";

import React from "react";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { buttonClasses } from "@/components/ui/Button";

type Lang = "ru" | "en";

const TEXTS: Record<Lang, { title: string; body: string; retry: string; home: string }> = {
  ru: {
    title: "Страница временно недоступна",
    body: "Произошла ошибка. Попробуйте ещё раз или вернитесь на главную.",
    retry: "Повторить",
    home: "На главную",
  },
  en: {
    title: "Page temporarily unavailable",
    body: "An error occurred. Try again or return home.",
    retry: "Try again",
    home: "Go home",
  },
};

/**
 * Inline AYRA dark tokens: this screen replaces app/layout.tsx, so globals.css may not be loaded at all.
 * Inline styles keep #121117 and readable text even without Tailwind classes.
 */
const DARK: Record<"body" | "card" | "title" | "text" | "primary" | "secondary", React.CSSProperties> = {
  body: {
    backgroundColor: "#121117",
    color: "#ebe9f3",
    minHeight: "100vh",
    margin: 0,
    padding: "24px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  card: { backgroundColor: "#18171f", borderColor: "#2c2a38" },
  title: { color: "#ebe9f3" },
  text: { color: "#a09eb2" },
  primary: { backgroundColor: "#50348f", color: "#ffffff" },
  secondary: { borderColor: "#2c2a38", backgroundColor: "#201f29", color: "#ebe9f3" },
};

function readLang(): Lang {
  if (typeof document === "undefined") return "ru";
  return document.documentElement.lang.toLowerCase().startsWith("en") ? "en" : "ru";
}

/**
 * Top-level error boundary: keeps the user inside the AYRA interface after a layout-level failure.
 * It must render its own <html>/<body> and avoids the client router and next/link, so a broken
 * router context still leaves working retry and home controls (plain <a href="/">).
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [lang, setLang] = useState<Lang>("ru");

  useEffect(() => {
    setLang(readLang());
  }, []);

  const t = TEXTS[lang];

  return (
    <html lang={lang}>
      <body style={DARK.body}>
        <Card
          as="section"
          className="mx-auto my-6 max-w-xl space-y-3 text-center"
          style={DARK.card}
        >
          <h1 className="font-serif text-2xl font-bold text-tx" style={DARK.title}>
            {t.title}
          </h1>
          <p className="text-sm text-mu" style={DARK.text}>
            {t.body}
          </p>
          <button
            type="button"
            onClick={reset}
            className={buttonClasses("primary", "sm")}
            style={DARK.primary}
          >
            {t.retry}
          </button>
          <a href="/" className={buttonClasses("secondary", "sm")} style={DARK.secondary}>
            {t.home}
          </a>
        </Card>
      </body>
    </html>
  );
}

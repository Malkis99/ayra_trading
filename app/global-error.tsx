"use client";

import React from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

function readLang(): Lang {
  if (typeof document === "undefined") return "ru";
  return document.documentElement.lang === "en" ? "en" : "ru";
}

/** Top-level error boundary: keeps the user inside the AYRA interface after a layout-level failure. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  const [lang, setLang] = useState<Lang>("ru");
  const router = useRouter();

  useEffect(() => {
    setLang(readLang());
  }, []);

  const t = TEXTS[lang];

  return (
    <Card as="section" className="mx-auto my-6 max-w-xl space-y-3 text-center">
      <h1 className="font-serif text-2xl font-bold text-tx">{t.title}</h1>
      <p className="text-sm text-mu">{t.body}</p>
      <button
        onClick={() => {
          reset();
          router.refresh();
        }}
        className={buttonClasses("primary", "sm")}
      >
        {t.retry}
      </button>
      <Link href="/" className={buttonClasses("secondary", "sm")}>
        {t.home}
      </Link>
    </Card>
  );
}

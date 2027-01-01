import React from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { buttonClasses } from "@/components/ui/Button";
import { getDictionary } from "@/lib/i18n";

export default function NotFound() {
  // The root fallback is loaded for other routes, including read-only diagnostics.
  const lang = cookies().get("NEXT_LOCALE")?.value === "en" ? "en" : "ru";
  const t = getDictionary(lang).notFoundPage;

  return (
    <Card as="section" className="mx-auto my-6 max-w-xl space-y-3 text-center">
      <h1 className="font-serif text-2xl font-bold text-tx">404 · {t.title}</h1>
      <p className="text-sm text-mu">{t.body}</p>
      <Link href="/" className={buttonClasses("primary", "sm")}>{t.home}</Link>
    </Card>
  );
}

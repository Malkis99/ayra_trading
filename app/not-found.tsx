"use client";

import Link from "next/link";
import { Card, buttonClasses } from "@/components/ui";
import { useApp } from "@/lib/context";

export default function NotFound() {
  const { dict } = useApp();
  const t = dict.notFoundPage;

  return (
    <Card as="section" className="mx-auto my-6 max-w-xl space-y-3 text-center">
      <h1 className="font-serif text-2xl font-bold text-tx">404 · {t.title}</h1>
      <p className="text-sm text-mu">{t.body}</p>
      <Link href="/" className={buttonClasses("primary", "sm")}>{t.home}</Link>
    </Card>
  );
}

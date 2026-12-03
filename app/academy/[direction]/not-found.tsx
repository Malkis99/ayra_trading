"use client";

import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonClasses, EmptyState } from "@/components/ui";
import { useApp } from "@/lib/context";

/** An address outside the map: say so and lead back, instead of a bare framework page. */
export default function AcademyNotFound() {
  const { dict } = useApp();
  const t = dict.academy;
  return (
    <div data-testid="academy-not-found">
      <EmptyState icon={<SearchX size={18} />} title={t.notFoundTitle} description={t.notFoundText}
        action={<Link href="/academy" className={buttonClasses("secondary")}>{t.openMap}</Link>} />
    </div>
  );
}

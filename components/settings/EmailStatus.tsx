"use client";

import React from "react";
import { AlertCircle, BadgeCheck } from "lucide-react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { formatString } from "@/lib/i18n";

/**
 * AUTH-PR3: the account e-mail's confirmation, as the Auth server answers it for this session. Nothing is shown until
 * it answers, nor when it cannot (no false status). With Confirm email ON an unconfirmed person has no session, so
 * «not confirmed» appears only if the server says so for a signed-in account (an account made another way).
 */
export function EmailStatus() {
  const { dict, lang } = useApp();
  const { user, fetchEmailStatus } = useAuth();
  const [status, setStatus] = React.useState<{ confirmedAt: string | null } | null>(null);
  const userId = user?.id;

  React.useEffect(() => {
    if (!userId) return;
    let alive = true;
    setStatus(null);
    fetchEmailStatus()
      .then((s) => { if (alive) setStatus(s); })
      .catch(() => { if (alive) setStatus(null); });
    return () => { alive = false; };
    // the status of this account; asked again only for another account
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  if (!status) return null;
  const t = dict.account;
  if (!status.confirmedAt) {
    return (
      <span data-testid="email-status" data-state="unconfirmed" className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
        <AlertCircle size={12} aria-hidden="true" />
        {t.emailNotConfirmed}
      </span>
    );
  }
  const date = new Date(status.confirmedAt);
  const label = Number.isNaN(date.getTime())
    ? t.emailConfirmed
    : formatString(t.emailConfirmedOn, { date: date.toLocaleDateString(lang === "ru" ? "ru-RU" : "en-US") });
  return (
    <span data-testid="email-status" data-state="confirmed" className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-vi/40 bg-pri/20 px-2 py-0.5 text-[11px] font-semibold text-tx">
      <BadgeCheck size={12} className="text-vi" aria-hidden="true" />
      {label}
    </span>
  );
}

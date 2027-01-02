"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Check, CreditCard, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { useBilling } from "@/lib/billing/context";
import { featureAccess } from "@/lib/billing/features";
import { CreemTestPanel } from "@/components/billing/CreemTestPanel";
import { TestPlanChangePanel } from "@/components/billing/TestPlanChangePanel";
import { TestPaymentHistoryPanel } from "@/components/billing/TestPaymentHistoryPanel";

export default function SubscriptionPage() {
  const { dict, lang } = useApp();
  const { authState } = useAuth();
  const { plan, status, subscription, userId, creemTestEnabled } = useBilling();
  const copy = dict.plans.management;
  const currentStatus = subscription ? plan === "Free" ? "revoked" : subscription.status : "free";
  const until = subscription && Number.isFinite(Date.parse(subscription.paid_through))
    ? new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { dateStyle: "medium" }).format(new Date(subscription.paid_through)) : null;
  const features = Object.entries(copy.featureNames).filter(([id]) => featureAccess(plan, id).allowed);
  return <div className="mx-auto max-w-4xl space-y-4">
    <Link href="/profile" className="inline-flex min-h-11 items-center gap-2 text-sm text-mu hover:text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"><ArrowLeft size={16} aria-hidden="true" />{copy.back}</Link>
    <h1 className="font-serif text-2xl font-bold text-tx md:text-3xl">{copy.title}</h1>
    {authState === "loading" ? <p role="status" className="card text-sm text-mu">{dict.plans.checking}</p>
      : authState !== "authenticated" ? <section className="card space-y-3"><p className="text-sm text-mu">{copy.guest}</p><Link href="/login" className="btn inline-flex min-h-11 items-center">{copy.signIn}</Link></section>
      : <>
        {status !== "ready" ? <p role="status" className="card text-sm text-mu">{status === "loading" ? dict.plans.checking : dict.plans.unavailable}</p>
          : <div className="grid gap-4 md:grid-cols-2">
            <section className="card space-y-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-mu"><CreditCard size={17} aria-hidden="true" />{copy.current}</h2>
              <p className="font-serif text-3xl font-bold text-vi">{plan}</p>
              <dl className="grid grid-cols-[1fr_auto] gap-3 border-t border-line pt-3 text-sm">
                <dt className="text-mu">{copy.state}</dt><dd className="text-right">{copy[currentStatus]}</dd>
                {until && <><dt className="text-mu">{copy.accessUntil}</dt><dd className="text-right tabular-nums">{until}</dd></>}
              </dl>
              <Link href="/plans" className="btn inline-flex min-h-11 items-center justify-center">{copy.compare}</Link>
            </section>
            <section className="card space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-tx"><ShieldCheck size={17} aria-hidden="true" className="text-vi" />{copy.benefits}</h2>
              <ul className="grid gap-2 text-sm text-mu">{features.map(([id, label]) => <li key={id} className="flex items-center gap-2"><Check size={15} aria-hidden="true" className="shrink-0 text-go" />{label}</li>)}</ul>
            </section>
          </div>}
        {creemTestEnabled && userId ? <section className="space-y-4" key={userId}>
          <div className="rounded-xl border border-line bg-s1/70 p-3 text-sm text-mu">
            <h2 className="mb-1 font-semibold text-vi">{copy.sandbox}</h2>
            <p>{copy.portalHint}</p>
          </div>
          <CreemTestPanel managementOnly />
          <TestPlanChangePanel userId={userId} />
          <TestPaymentHistoryPanel userId={userId} />
        </section> : status === "ready" && <p className="card text-sm text-mu">{copy.livePending}</p>}
      </>}
  </div>;
}

"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/lib/context";
import { useBilling } from "@/lib/billing/context";
import { billingFeatures, featureAccess } from "@/lib/billing/features";

export function MembershipCampaigns() {
  const { dict } = useApp();
  const { plan } = useBilling();
  const t = dict.plans.universe;
  return (
    <section className="space-y-2 rounded-xl border border-line bg-s1/60 p-3" data-testid="membership-campaigns">
      <h2 className="text-sm font-semibold text-tx">{t.quests}</h2>
      {(["authorQuests", "legendaryQuests"] as const).map(feature => {
        const access = featureAccess(plan, feature);
        return (
          <div key={feature} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2 text-xs">
            <span>{t[feature]}</span>
            {!billingFeatures[feature].released && <span className="text-mu">{t.planned}</span>}
            {!access.entitled && <Link href="/plans" className="inline-flex min-h-[44px] items-center px-2 text-vi hover:underline">{billingFeatures[feature].minimumPlan}</Link>}
          </div>
        );
      })}
    </section>
  );
}

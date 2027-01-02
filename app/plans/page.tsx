"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { useBilling } from "@/lib/billing/context";
import { Check } from "lucide-react";
import { CreemTestPanel } from "@/components/billing/CreemTestPanel";

export default function PlansPage() {
  const { dict } = useApp();
  const { plan, status, creemTestEnabled, userId } = useBilling();

  const plans = [
    {
      id: "Free" as const,
      name: dict.plans.free.name,
      price: dict.plans.free.price,
      desc: dict.plans.free.desc,
      color: "#a09eb2",
      features: [
        dict.plans.free.f1,
        dict.plans.free.f2,
        dict.plans.free.f3,
        dict.plans.free.f4,
      ],
    },
    {
      id: "Pro" as const,
      name: dict.plans.pro.name,
      price: dict.plans.pro.price,
      desc: dict.plans.pro.desc,
      color: "#a38ad1",
      features: [
        dict.plans.pro.f1,
        dict.plans.pro.f2,
        dict.plans.pro.f3,
        dict.plans.pro.f4,
      ],
    },
    {
      id: "Elite" as const,
      name: dict.plans.elite.name,
      price: dict.plans.elite.price,
      desc: dict.plans.elite.desc,
      color: "#d6a94a",
      features: [
        dict.plans.elite.f1,
        dict.plans.elite.f2,
        dict.plans.elite.f3,
        dict.plans.elite.f4,
      ],
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="text-center space-y-2">
        <h1 className="font-serif text-2xl font-bold text-tx md:text-3xl">
          {dict.plans.title}
        </h1>
        <p className="text-xs text-mu max-w-2xl mx-auto">
          {dict.plans.subtitle}
        </p>
        {status !== "ready" && <p role="status" className="text-xs text-mu">{status === "loading" ? dict.plans.checking : dict.plans.unavailable}</p>}
      </div>
      {creemTestEnabled && <CreemTestPanel key={userId} />}
      {/* Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const isCurrent = plan === p.id;
          return (
            <div
              key={p.id}
              className={`card flex flex-col justify-between space-y-4${isCurrent ? "" : " border-line"}`}
              style={isCurrent ? { borderColor: p.color } : undefined}
            >
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <b
                    className="font-serif text-xl font-bold"
                    style={{ color: p.color }}
                  >
                    {p.name}
                  </b>
                  {isCurrent && (
                    <span className="chip text-[10px] font-semibold border-go text-go">
                      {dict.plans.currentPlan}
                    </span>
                  )}
                </div>

                <div className="text-2xl font-bold text-tx">{p.price}</div>
                <div className="text-xs text-mu">{p.desc}</div>

                <ul className="space-y-2 pt-2 border-t border-line text-xs text-mu">
                  {p.features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check
                        size={14}
                        className="text-vi flex-none mt-0.5"
                        style={{ color: p.color }}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {!isCurrent && (
                <div className="pt-2">
                  <p className="text-xs text-mu">{dict.plans.comingSoon}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>


    </div>
  );
}

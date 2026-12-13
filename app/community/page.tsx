"use client";

import React, { useState } from "react";
import { Tabs } from "@/components/ui";
import { useApp } from "@/lib/context";

export default function CommunityPage() {
  const [activeTab, setActiveTab] = useState("feed");
  const { dict } = useApp();
  const items = Object.entries(dict.community.tabs).map(([id, label]) => ({ id, label }));
  return (
    <div className="min-w-0 space-y-4">
      <h1 className="font-serif text-2xl font-bold text-tx">{dict.community.title}</h1>
      <Tabs items={items} value={activeTab} onChange={setActiveTab} label={dict.community.title} idPrefix="community" />
      {items.map(({ id, label }) => (
        <section key={id} role="tabpanel" id={`community-panel-${id}`} aria-labelledby={`community-tab-${id}`} hidden={activeTab !== id} tabIndex={0} className="card space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
          <h2 className="text-base font-semibold text-tx">{label}</h2>
          <p className="text-sm text-mu">{dict.community.inDev}</p>
        </section>
      ))}
    </div>
  );
}

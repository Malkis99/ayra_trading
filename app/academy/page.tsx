"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, FlaskConical, PenLine } from "lucide-react";
import { Button, EmptyState, Tabs } from "@/components/ui";
import { useApp } from "@/lib/context";
import { KnowledgeMap } from "@/components/academy/KnowledgeMap";

const ACADEMY_TABS = ["knowledge", "practice", "progress", "backtests"] as const;
type AcademyTab = typeof ACADEMY_TABS[number];
/** Before AC-1 the first section was «Courses» (?tab=courses): old links open Knowledge. */
const LEGACY_TABS: Record<string, AcademyTab> = { courses: "knowledge" };

export default function AcademyPage() {
  return <Suspense><AcademySections /></Suspense>;
}

function AcademySections() {
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab") ?? "";
  const activeTab: AcademyTab = ACADEMY_TABS.find(tab => tab === requested) ?? LEGACY_TABS[requested] ?? "knowledge";
  const { dict } = useApp();
  const t = dict.academy;
  const setActiveTab = (tab: AcademyTab) => {
    if (tab === activeTab) return;
    // another section is a fresh view: the Knowledge search and filters stay behind (Back brings them again)
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("tab", tab);
    // Next integrates native history with useSearchParams, including Back/Forward.
    window.history.pushState(null, "", url.toString());
  };

  const toMap = <Button variant="secondary" onClick={() => setActiveTab("knowledge")}>{t.openMap}</Button>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-bold text-tx">{t.title}</h1>
        <p className="text-xs text-mu mt-1">{t.subtitle}</p>
      </div>

      <Tabs items={ACADEMY_TABS.map(id => ({ id, label: t.tabs[id] }))}
        value={activeTab} onChange={setActiveTab} label={t.tabsLabel} idPrefix="academy" />

      <div className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi" role="tabpanel"
        id={`academy-panel-${activeTab}`} aria-labelledby={`academy-tab-${activeTab}`} tabIndex={0}>
        {activeTab === "knowledge" && <KnowledgeMap />}
        {activeTab === "practice" && <EmptyState icon={<PenLine size={18} />} title={t.practiceEmptyTitle} description={t.practiceEmptyText} action={toMap} />}
        {activeTab === "progress" && <EmptyState icon={<BarChart3 size={18} />} title={t.progressEmptyTitle} description={t.progressEmptyText} action={toMap} />}
        {activeTab === "backtests" && <EmptyState icon={<FlaskConical size={18} />} title={t.tabs.backtests} description={t.inDev} />}
      </div>
    </div>
  );
}

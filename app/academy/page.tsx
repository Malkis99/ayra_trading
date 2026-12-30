"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { Button, EmptyState, Tabs } from "@/components/ui";
import { useApp } from "@/lib/context";
import { KnowledgeMap } from "@/components/academy/KnowledgeMap";
import { PracticeCatalog } from "@/components/academy/PracticeCatalog";
import { ProgressOverview } from "@/components/academy/ProgressOverview";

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
  // Determine if requested tab is known
  const isKnown = ACADEMY_TABS.includes(requested as AcademyTab);
  // Determine if requested is a legacy tab (safely, avoid inherited properties)
  const isLegacy = Object.prototype.hasOwnProperty.call(LEGACY_TABS, requested) && LEGACY_TABS[requested] != null;
  let activeTab: AcademyTab;
  if (isKnown) {
    activeTab = requested as AcademyTab;
  } else if (isLegacy) {
    activeTab = LEGACY_TABS[requested] as AcademyTab;
  } else {
    // Unknown tab value: redirect to knowledge map
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "knowledge");
    window.history.replaceState(null, "", url.toString());
    activeTab = "knowledge";
  }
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
      </div>

      <Tabs items={ACADEMY_TABS.map(id => ({ id, label: t.tabs[id] }))}
        value={activeTab} onChange={setActiveTab} label={t.tabsLabel} idPrefix="academy" />

      <div className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi" role="tabpanel"
        id={`academy-panel-${activeTab}`} aria-labelledby={`academy-tab-${activeTab}`} tabIndex={0}>
        {activeTab === "knowledge" && <KnowledgeMap />}
        {activeTab === "practice" && <PracticeCatalog />}
        {activeTab === "progress" && <ProgressOverview toMap={toMap} />}
        {activeTab === "backtests" && <EmptyState icon={<FlaskConical size={18} />} title={t.tabs.backtests} description={t.inDev} />}
      </div>
    </div>
  );
}

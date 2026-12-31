"use client";

import React from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { useApp } from "@/lib/context";
import { Card, SectionHeader } from "@/components/ui";
import { TodayImportant } from "@/components/market/TodayImportant";
import {
  FinancialDisclaimer,
  PublicWelcomeCard,
  SignInPromptCard,
  TopicOfDayCard,
} from "./SharedBlocks";

/** Home for visitors who are not signed in: shared content only, no personal data. */
export function PublicHome() {
  const { setGuestDismissed } = useAuth();
  const { dict } = useApp();
  return (
    <div data-testid="public-home" className="space-y-4">
      <PublicWelcomeCard />
      <SignInPromptCard onContinueAsGuest={() => setGuestDismissed(true)} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <SectionHeader
              title={dict.publicHome.marketTodayTitle}
              action={<Link href="/market">{dict.publicHome.marketOpenLink}</Link>}
            />
            <TodayImportant />
          </Card>
        </div>
        <div className="space-y-4">
          <TopicOfDayCard />
        </div>
      </div>
      <FinancialDisclaimer />
    </div>
  );
}

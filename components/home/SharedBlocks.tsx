"use client";

import React from "react";
import { Logo } from "@/components/brand/Logo";
import Link from "next/link";
import { BookOpen, LogIn, ShieldAlert } from "lucide-react";
import { useApp } from "@/lib/context";
import { LEGACY_TOPIC_IDS, loc, topicById, topicHref } from "@/lib/academy/registry";
import { deviceDayKey } from "@/lib/day-key";

/** Blocks shared by every visitor of Home (signed in or not). Each renders once per page. */

/** A visitor without an account: the calendar date of this device (an account uses its own time zone, lib/day-key.ts). */
function todayIso(): string {
  return deviceDayKey(new Date());
}

export function TopicOfDayCard() {
  const { dict, lang } = useApp();
  // the same seven topics in the same order as before AC-1 (all of them were safe for 16–17): the day's pick is unchanged
  const topics = LEGACY_TOPIC_IDS.map((id) => topicById(id)!);
  const dayNumber = Math.floor(Date.parse(todayIso()) / 86_400_000);
  const topic = topics[dayNumber % topics.length];
  if (!topic) return null;
  return (
    <div className="card space-y-2">
      <h4 className="h4 flex items-center gap-2">
        <BookOpen size={16} className="text-vi" aria-hidden="true" />
        <span>{dict.publicHome.topicTitle}</span>
      </h4>
      <div className="text-sm font-semibold text-tx">{loc(topic.title, lang)}</div>
      <p className="text-xs text-mu">{topic.summary && loc(topic.summary, lang)}</p>
      <Link href={topicHref(topic)} className="inline-block text-xs font-semibold text-vi hover:underline">
        {dict.publicHome.topicLink}
      </Link>
    </div>
  );
}

export function FinancialDisclaimer() {
  const { dict } = useApp();
  return (
    <p className="flex items-center gap-2 text-[11px] text-mu">
      <ShieldAlert size={14} className="shrink-0" aria-hidden="true" />
      <span>{dict.publicHome.disclaimer}</span>
    </p>
  );
}

export function PublicWelcomeCard() {
  const { dict } = useApp();
  return (
    <div className="card bg-gradient-to-r from-s1 via-[#1c1b28] to-s1 space-y-2">
      <Logo variant="full" height={120} priority />
      <div className="text-[11px] font-semibold uppercase tracking-wider text-vi">{dict.brand.slogan}</div>
      <h1 className="font-serif text-2xl font-bold text-tx md:text-3xl">{dict.publicHome.title}</h1>
      <p className="text-sm text-mu max-w-2xl">{dict.publicHome.description}</p>
    </div>
  );
}

export function SignInPromptCard({ onContinueAsGuest }: { onContinueAsGuest: () => void }) {
  const { dict } = useApp();
  return (
    <div className="card border-vi/40 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-tx">{dict.publicHome.signInTitle}</h2>
        <p className="text-xs text-mu">{dict.publicHome.signInText}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/login"
          className="btn inline-flex min-h-[44px] items-center gap-2 px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
        >
          <LogIn size={16} aria-hidden="true" />
          <span>{dict.publicHome.signInBtn}</span>
        </Link>
        <button
          type="button"
          onClick={onContinueAsGuest}
          className="min-h-[44px] px-2 text-xs font-semibold text-mu underline-offset-4 hover:text-tx hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi rounded"
        >
          {dict.publicHome.continueGuestLink}
        </button>
      </div>
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { formatString } from "@/lib/i18n";
import { useJournal } from "@/lib/journal/context";
import { insightMessages } from "@/lib/companion/insight-messages";
import { calculateKpis, filterTradesByPeriod, summarizeToday, type KpiPeriod } from "@/lib/journal/overview";
import { defaultAccountId } from "@/lib/journal/preferences";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { calculateEquityCurve, calculateJournalAnalytics, calculateReportSlice } from "@/lib/journal/stats";
import { block, cash, chip, ChipButton, Gauge, Head, Pick, signed, type PageProps } from "./parts";

const PERIODS: KpiPeriod[] = ["day", "week", "month", "all"];
const SLICES = ["instrument", "session", "dayOfWeek"] as const;
const tone = (v: number | null) => (!v ? "text-tx" : v > 0 ? "text-success" : "text-danger");

/** The journal in short: the same trades and the same formulas as the Journal section, nothing of its own is stored. */
export function DiaryPage({ t, w, facts, go, leave }: PageProps) {
  const { lang, setAddTradeModalOpen } = useApp();
  const { gameState } = useGame();
  const { accounts, trades, preferences, lastSelectedAccountId, getTradingPlan } = useJournal();
  const d = w.diary, zone = gameState.profile?.timezone;
  const active = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const [picked, setPicked] = useState(() => defaultAccountId(preferences, lastSelectedAccountId, active));
  const [period, setPeriod] = useState<KpiPeriod>("month");
  const [slice, setSlice] = useState<(typeof SLICES)[number]>("instrument");
  const account = picked === "all" ? null : active.find((a) => a.id === picked) ?? active[0];
  const day = Math.floor(facts.now / 60_000);
  const v = useMemo(() => {
    const now = new Date(day * 60_000);
    const mine = trades.filter((x) => (account ? x.accountId === account.id : active.some((a) => a.id === x.accountId)));
    const part = filterTradesByPeriod(mine, period, zone, now).filter((x) => x.status === "closed"), used = account ? [account] : active;
    return {
      today: summarizeToday(mine, null, zone, now), kpis: calculateKpis(part, mine, used, zone), all: calculateJournalAnalytics(part, used, { timeZone: zone }), curve: calculateEquityCurve(part, used, { timeZone: zone }).map((p) => p.rMultipleCum),
      rows: calculateReportSlice(slice, part, used, { timeZone: zone }).slice(0, 6), last: [...mine].sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 6), prop: account ? calculatePropMetrics(account, trades, now) : null,
    };
  }, [trades, account, active, period, slice, zone, day]);

  if (!active.length) return <div className={cn(block, "space-y-3")} data-testid="companion-diary"><p>{d.none}</p><Link href="/journal?tab=accounts" onClick={leave} className={chip(true)}>{d.create}</Link></div>;

  const cur = account?.currency, daily = v.prop?.dailyLoss, used = daily ? Math.min(1, daily.usedPct / 100) : null, n = v.today.closed.length > v.today.unknownR;
  const peak = Math.max(1e-9, ...v.rows.map((r) => Math.abs(r.totalR)));
  const none = "–";
  const cells: [string, string, string?][] = [
    [v.kpis.totalMoney === null ? none : cash(v.kpis.totalMoney, v.kpis.currency, lang), d.total, tone(v.kpis.totalMoney)], [signed(v.kpis.totalR), d.inR, tone(v.kpis.totalR)], [v.kpis.winRate === null ? none : `${Math.round(v.kpis.winRate * 100)}%`, d.rate], [String(v.kpis.tradesCount), d.n],
    [v.all.profitFactorR === null ? none : String(Math.round(v.all.profitFactorR * 100) / 100), d.factor], [v.kpis.avgR === null ? none : signed(v.kpis.avgR), d.average], [v.all.maxDrawdownR ? String(Math.round(Math.abs(v.all.maxDrawdownR) * 100) / 100) : "0", d.dip], [String(v.kpis.cleanDays), d.streak],
  ];
  const name = (key: string) => (slice === "session" ? t.sessions[key] ?? d.other : slice === "dayOfWeek" ? t.weekdays[(Number(key) + 6) % 7] ?? key : key);
  const line = [0, ...v.curve], low = Math.min(...line), high = Math.max(...line, low + 1e-6), px = (i: number) => (i / (line.length - 1)) * 100, py = (y: number) => 4 + 52 * ((high - y) / (high - low));
  return (
    <div className="space-y-2" data-testid="companion-diary">
      {active.length > 1 && <div className="flex flex-wrap gap-1.5">{active.map((a) => <Pick key={a.id} on={account?.id === a.id} onClick={() => setPicked(a.id)}>{a.name || t.gate.mainAccount}</Pick>)}<Pick on={!account} onClick={() => setPicked("all")}>{d.all}</Pick></div>}
      <div className={cn(block, "flex items-center gap-4")}>
        {used !== null && <Gauge value={1 - used} text={`${Math.round((1 - used) * 100)}%`} tone={used >= 0.8 ? "danger" : used >= 0.5 ? "vi" : "success"} size={66} />}
        <div className="min-w-0 flex-1">
          <p className={cn("text-lg font-semibold tabular-nums", tone(n ? v.today.netR : null))}>{n ? `${signed(v.today.netR)} R` : v.today.trades.length || v.today.closed.length ? none : d.noTrades}</p>
          <p className="text-xs text-mu">{[v.prop && formatString(d.balance, { money: cash(v.prop.currentBalance, cur, lang) }), daily ? formatString(d.left, { money: cash(Math.max(0, daily.remainingMoney), cur, lang) }) : d.noLimit].filter(Boolean).join(", ")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <ChipButton strong onClick={() => go("gate")}>{d.gate}</ChipButton>
        <ChipButton strong onClick={() => { leave(); setAddTradeModalOpen(true); }}>{d.add}</ChipButton>
        <ChipButton onClick={() => go("week")} data-testid="companion-week-open">{insightMessages(lang).title}</ChipButton>
        <Link href="/journal?tab=reports" onClick={leave} className={chip()}>{d.stats}</Link>
      </div>
      <div className="flex flex-wrap gap-1.5">{PERIODS.map((p) => <Pick key={p} on={period === p} onClick={() => setPeriod(p)}>{d.periods[p]}</Pick>)}</div>
      <dl className={cn(block, "grid grid-cols-4 gap-x-2 gap-y-2.5")}>
        {cells.map(([value, label, color]) => <div key={label} className="flex min-w-0 flex-col-reverse justify-end"><dt className="text-[11px] leading-tight text-mu">{label}</dt><dd className={cn("truncate text-sm font-semibold tabular-nums", color)}>{value}</dd></div>)}
      </dl>
      {line.length > 2 ? (
        <div className={block} role="img" aria-label={`${d.curve}: ${signed(line[line.length - 1])}`}>
          <p className="mb-1.5 text-xs text-mu" aria-hidden="true">{d.curve}</p>
          <svg viewBox="0 0 100 60" preserveAspectRatio="none" className={cn("h-[72px] w-full", line[line.length - 1] < 0 ? "text-danger" : "text-success")} aria-hidden="true">
            <path d={`M 0 ${py(0)} H 100`} stroke="rgb(var(--c-line))" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <path d={line.map((y, i) => `${i ? "L" : "M"} ${px(i).toFixed(2)} ${py(y).toFixed(2)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      ) : v.kpis.tradesCount === 0 && <p className="px-1 text-xs text-mu">{d.empty}</p>}
      {v.rows.length > 0 && (
        <div className={block}>
          <div className="mb-2 flex flex-wrap gap-1.5">{SLICES.map((x) => <Pick key={x} on={slice === x} onClick={() => setSlice(x)} className={slice === x ? "" : "bg-s2"}>{d.slices[x]}</Pick>)}</div>
          <ul className="space-y-1.5">
            {v.rows.map((r) => (
              <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_90px_44px_36px] items-center gap-2 text-xs">
                <span className="truncate">{name(r.key)}</span>
                <span className={cn("h-2 rounded-full", r.totalR < 0 ? "bg-danger" : "bg-success")} style={{ width: `${Math.max(3, (Math.abs(r.totalR) / peak) * 100)}%` }} aria-hidden="true" />
                <span className={cn("text-right tabular-nums", tone(r.totalR))}>{signed(r.totalR)}</span><span className="text-right tabular-nums text-mu">{Math.round(r.winRate * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.last.length > 0 && <Head>{d.last}</Head>}
      <ul className="space-y-1">
        {v.last.map((x) => (
          <li key={x.id}>
            <Link href="/journal?tab=trades" onClick={leave} className="flex min-h-[44px] items-center gap-2.5 rounded-[10px] bg-s1 px-3 transition-colors hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi md:min-h-[34px]">
              <i aria-hidden="true" className={cn("h-4 w-1 rounded-full", x.status === "open" ? "bg-vi" : x.result === "win" ? "bg-success" : x.result === "loss" ? "bg-danger" : "bg-line")} />
              <span className="text-xs tabular-nums text-mu">{new Date(x.openedAt).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", { day: "2-digit", month: "2-digit", timeZone: facts.zone })}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{x.instrument}</span>
              {x.direction === "long" ? <ArrowUp size={14} className="text-success" aria-label={t.gate.long} /> : <ArrowDown size={14} className="text-danger" aria-label={t.gate.short} />}
              <span className={cn("w-16 text-right text-xs tabular-nums", x.status === "open" ? "text-vi" : tone(x.rMultiple ?? null))}>{x.status === "open" ? d.open : typeof x.rMultiple === "number" ? `${signed(x.rMultiple)} R` : ""}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

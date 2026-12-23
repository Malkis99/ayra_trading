"use client";

import React from "react";
import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { formatString } from "@/lib/i18n";
import { clockOf, dayBounds, MAIN_SESSIONS, occurrences, sessionDefs, statusFromList, type MainSessionId } from "@/lib/market/sessions";
import { useMarketSettings } from "@/lib/market/settings-store";
import { spanText } from "@/lib/companion/window-messages";
import { block, chip, Head, type PageProps } from "./parts";

const TINT: Record<MainSessionId, string> = { asia: "#5AA9E6", london: "#6FCF97", newyork: "#F2B84B" };

/** The day of the market: sessions on one line, how long each lasts, the important events. Facts only, no forecasts. */
export function MarketPage({ t, w, facts, leave }: PageProps) {
  const [market] = useMarketSettings();
  const m = w.market, now = facts.now, defs = sessionDefs(market.sessions), day = dayBounds(now, facts.zone), span = day.to - day.from;
  const rows = MAIN_SESSIONS.map((id) => { const list = occurrences(defs[id], now); return { id, list, status: statusFromList(id, list, now) }; });
  const x = (at: number) => ((at - day.from) / span) * 100;
  const news = (facts.newsList ?? []).slice(0, 5);
  return (
    <div className="space-y-2" data-testid="companion-market">
      <div className={block}>
        <div className="flex justify-between gap-2 text-xs text-mu"><span>{formatString(m.line, { zone: facts.zone.split("/").pop()!.replace(/_/g, " ") })}</span><span className="tabular-nums text-tx">{formatString(m.now, { time: clockOf(now, facts.zone) })}</span></div>
        <div className="relative mt-3 h-[52px]" aria-hidden="true">
          {rows.map((r, i) => (
            <div key={r.id} className="absolute inset-x-0 h-2 rounded-full bg-line/60" style={{ top: i * 13 }}>
              {r.list.filter((o) => o.end > day.from && o.start < day.to).map((o) => {
                const from = Math.max(0, x(o.start)), to = Math.min(100, x(o.end));
                return <span key={o.start} className="absolute inset-y-0 rounded-full" style={{ left: `${from}%`, width: `${to - from}%`, background: TINT[r.id], opacity: r.status.state === "open" ? 1 : 0.45 }} />;
              })}
            </div>
          ))}
          <span className="absolute -top-1 h-10 w-0.5 rounded-full bg-tx" style={{ left: `${x(now)}%` }} />
          {[0, 6, 12, 18, 24].map((h) => <span key={h} className={cn("absolute bottom-0 text-[10px] tabular-nums text-mu", h === 24 ? "-translate-x-full" : h > 0 && "-translate-x-1/2")} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, "0")}</span>)}
        </div>
      </div>
      <ul className="grid grid-cols-3 gap-2">
        {rows.map(({ id, status }) => (
          <li key={id} className={cn("min-w-0 rounded-[11px] bg-s1 p-2.5", status.state === "open" && "ring-1 ring-inset")} style={status.state === "open" ? { "--tw-ring-color": TINT[id] } as React.CSSProperties : undefined} data-session={id} data-state={status.state}>
            <span className="flex items-center gap-1.5 font-semibold"><i aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: TINT[id], opacity: status.state === "open" ? 1 : 0.4 }} /><span className="truncate">{t.sessions[id]}</span></span>
            <span className="mt-1 block text-xs text-mu">{status.state === "open" ? formatString(m.open, { left: spanText(w, status.end - now) }) : status.next ? formatString(m.next, { left: spanText(w, status.next.start - now) }) : "–"}</span>
          </li>
        ))}
      </ul>
      {rows.every((r) => r.status.state === "closed" && r.status.weekend) && <p className="px-1 text-xs text-mu">{m.weekend}</p>}
      <Head>{m.news}</Head>
      {news.length === 0 ? <p className={cn(block, "text-mu")}>{facts.newsStatus === "ready" ? m.none : facts.newsStatus === "unknown" ? m.unknown : m.loading}</p> : (
        <ul className="space-y-1.5" data-testid="companion-news">
          {news.map((e) => (
            <li key={e.id} className={cn("flex gap-3 rounded-[10px] bg-s1 px-3 py-2", e.at < now && "opacity-60")}>
              <span className="w-11 shrink-0 font-semibold tabular-nums">{clockOf(e.at, facts.zone)}</span>
              <span className="min-w-0 flex-1"><span className="block break-words">{e.title}</span><span className="block text-xs text-mu">{[m.countries[e.country], e.previous && formatString(m.before, { value: e.previous })].filter(Boolean).join(", ")}</span></span>
              <span className="shrink-0 text-xs text-mu">{e.at < now ? m.passed : formatString(m.next, { left: spanText(w, e.at - now) })}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1.5"><Link href="/market" onClick={leave} className={chip(true)}>{m.toMarket}</Link><Link href="/market?tab=calendar" onClick={leave} className={chip()}>{m.all}</Link></div>
    </div>
  );
}

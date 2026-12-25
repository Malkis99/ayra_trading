"use client";

import React, { useEffect, useState } from "react";
import { Input } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { useJournal } from "@/lib/journal/context";
import { defaultAccountId } from "@/lib/journal/preferences";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { parseNumber, riskMoney } from "@/lib/companion/gate";
import { runs, stopsBefore } from "@/lib/companion/reserve";
import { block, cash, ChipButton, Pick, type PageProps } from "./parts";
import { useReducedMotion } from "./screen";

const share = (v: number) => `${Math.round(v * 10) / 10}%`;

/** How many stops the limits hold and what a run of losses costs. A calculation, never advice. */
export function ReserveTool({ w, facts }: PageProps) {
  const { lang } = useApp();
  const { accounts, trades, plans, preferences, lastSelectedAccountId } = useJournal();
  const r = w.reserve, active = accounts.filter((a) => !a.archivedAt);
  const own = plans.find((p) => p.date === facts.journalDay)?.limits?.maxRiskPerTrade;
  const [picked, setPicked] = useState(() => defaultAccountId(preferences, lastSelectedAccountId, active));
  const [text, setText] = useState(own?.type === "percent" ? String(own.value) : "1");
  const account = active.find((a) => a.id === picked) ?? active[0], risk = parseNumber(text), list = runs(risk);
  const stop = account && list.length ? riskMoney(account, trades, risk) : undefined, prop = account?.type === "prop" ? calculatePropMetrics(account, trades, new Date(facts.now)) : null;
  const limits = ([[r.day, prop?.dailyLoss?.remainingMoney], [r.all, prop?.totalDrawdown?.remainingMoney]] as const).map(([label, left]) => [label, stopsBefore(left, stop)] as const).filter(([, n]) => n !== null);
  return (
    <div className="space-y-2.5" data-testid="companion-reserve">
      {active.length > 1 && <div className="flex flex-wrap gap-1.5">{active.map((a) => <Pick key={a.id} on={account?.id === a.id} onClick={() => setPicked(a.id)}>{a.name}</Pick>)}</div>}
      <div className="flex flex-wrap items-end gap-2.5">
        <Input label={r.risk} inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} containerClassName="w-32" data-testid="companion-reserve-risk" />
        <div className="flex flex-wrap gap-1.5">{[0.25, 0.5, 1, 2].map((v) => <Pick key={v} on={risk === v} onClick={() => setText(String(v))}>{v}%</Pick>)}</div>
      </div>
      {limits.length > 0 && <dl className={cn(block, "grid grid-cols-2 gap-3")} data-testid="companion-reserve-limits">{limits.map(([label, n]) => <div key={label} className="flex flex-col-reverse justify-end"><dt className="text-xs text-mu">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{n}</dd></div>)}<p className="col-span-2 text-[11px] text-mu">{r.openToo}</p></dl>}
      {!list.length ? <p className={cn(block, "text-mu")}>{r.fill}</p> : (
        <table className={cn(block, "w-full border-separate border-spacing-y-1 text-left")}>
          <thead><tr className="text-[11px] text-mu">{[r.run, r.lost, r.back].map((x) => <th key={x} scope="col" className="px-1 align-bottom font-normal">{x}</th>)}</tr></thead>
          <tbody>{list.map((x) => <tr key={x.n} className="tabular-nums"><th scope="row" className="px-1 text-base font-semibold">{x.n}</th><td className="px-1">{share(x.lost)}{account && stop !== undefined && <span className="block text-[11px] text-mu">{cash((stop / risk!) * x.lost, account.currency, lang)}</span>}</td><td className="px-1">{share(x.back)}</td></tr>)}</tbody>
        </table>
      )}
      <p className="px-1 text-[11px] text-mu">{r.note}</p>
    </div>
  );
}

const IN_MS = 4000, OUT_MS = 6000, ROUND_MS = IN_MS + OUT_MS, ROUNDS = 6;
/** A minute of even breathing between two decisions. */
export function BreathTool({ w, go }: PageProps) {
  const b = w.breath, calm = useReducedMotion();
  const [start, setStart] = useState<number | null>(null), [now, setNow] = useState(0);
  useEffect(() => {
    if (start === null) return;
    const x = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(x);
  }, [start]);
  const spent = start === null ? 0 : Math.max(0, now - start), over = spent >= ROUND_MS * ROUNDS, on = start !== null && !over;
  const at = spent % ROUND_MS, inhale = at < IN_MS, left = Math.ceil((inhale ? IN_MS - at : ROUND_MS - at) / 1000);
  return (
    <div className={cn(block, "flex flex-col items-center gap-4 py-6 text-center")} data-testid="companion-breath" data-state={on ? (inhale ? "in" : "out") : over ? "over" : "wait"}>
      <div className="relative grid h-44 w-44 place-items-center">
        <span aria-hidden="true" className="absolute inset-0 rounded-full border border-line" />
        <span aria-hidden="true" className="absolute inset-0 rounded-full bg-vi/25" style={{ transform: `scale(${on && inhale && !calm ? 1 : 0.5})`, transition: calm ? "none" : `transform ${inhale ? IN_MS : OUT_MS}ms ease-in-out` }} />
        <span className="relative"><span role="status" className="block text-lg font-semibold">{on ? (inhale ? b.in : b.out) : over ? b.over : b.ready}</span>{on && <span aria-hidden="true" className="block text-2xl font-semibold tabular-nums text-vi">{left}</span>}</span>
      </div>
      {on ? <p className="text-xs text-mu">{formatString(b.round, { n: Math.floor(spent / ROUND_MS) + 1, all: ROUNDS })}</p> : <p className="max-w-[300px] text-mu">{over ? b.after : b.hint}</p>}
      <div className="flex flex-wrap justify-center gap-1.5">
        {on ? <ChipButton onClick={() => setStart(null)}>{b.stop}</ChipButton> : <ChipButton strong onClick={() => { const t = Date.now(); setNow(t); setStart(t); }} data-testid="companion-breath-start">{over ? b.again : b.start}</ChipButton>}
        {over && <ChipButton onClick={() => go("day")}>{b.toDay}</ChipButton>}
      </div>
    </div>
  );
}

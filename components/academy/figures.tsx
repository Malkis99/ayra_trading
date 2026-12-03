"use client";

import React from "react";
import type { Language } from "@/lib/i18n/types";
import type { FigureId } from "@/lib/academy/figures";
import type { Localized } from "@/content/academy/types";
import { FIGURE_LABELS as F } from "@/content/academy/figure-labels";

/**
 * Explanatory figures of the Academy materials: plain SVG in AYRA's tokens, labels in the reader's language, no data
 * library. Each is a teaching sketch drawn to its own stated scale; numbers on it match the material's worked example.
 */

type Props = { lang: Language };
const T = (lang: Language, text: Localized) => text[lang];
const label = "fill-mu text-[11px]";
const strong = "fill-tx text-[11px] font-semibold";

function OrderBook({ lang }: Props) {
  // offers (asks) above, bids below; a 4-lot market buy takes 2 @ 1.1002 and 2 of 3 @ 1.1003
  const rows = [
    { price: "1.1005", size: 5, side: "ask", taken: 0 },
    { price: "1.1003", size: 3, side: "ask", taken: 2 },
    { price: "1.1002", size: 2, side: "ask", taken: 2 },
    { price: "1.1000", size: 4, side: "bid", taken: 0 },
    { price: "1.0999", size: 3, side: "bid", taken: 0 },
  ] as const;
  const fmt = (p: string) => (lang === "ru" ? p.replace(".", ",") : p);
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.orderBook1)}>
      <text x="20" y="16" className={label}>{T(lang, F.orderBook2)}</text>
      <text x="100" y="16" className={label}>{T(lang, F.orderBook3)}</text>
      {rows.map((r, i) => {
        const y = 28 + i * 30;
        const ask = r.side === "ask";
        return (
          <g key={r.price}>
            <text x="20" y={y + 15} className={ask ? "fill-short text-[12px] font-semibold" : "fill-long text-[12px] font-semibold"}>{fmt(r.price)}</text>
            {Array.from({ length: r.size }, (_, k) => (
              <rect key={k} x={100 + k * 26} y={y + 2} width="22" height="18" rx="3"
                className={k < r.taken ? "fill-vi" : ask ? "fill-short/25" : "fill-long/25"} />
            ))}
          </g>
        );
      })}
      <line x1="16" y1="117" x2="250" y2="117" className="stroke-line" strokeDasharray="4 3" />
      <text x="255" y="121" className={label}>{T(lang, F.orderBook4)}</text>
      <text x="255" y="73" className={strong}>{T(lang, F.orderBook5)}</text>
      <text x="255" y="103" className={strong}>{T(lang, F.orderBook6)}</text>
      <text x="20" y="182" className={label}>{T(lang, F.orderBook7)}</text>
    </svg>
  );
}

function MarketStructure({ lang }: Props) {
  // price path: L 1.0800 → H 1.0900 → HL 1.0850 → HH 1.0950 → HL 1.0880 → HH 1.0990 → break 1.0840 (1.0800 = y 160, 1 pip = 0.7 px)
  const y = (p: number) => 160 - (p - 1.08) * 7000;
  const pts = [[30, 1.08], [85, 1.09], [130, 1.085], [190, 1.095], [235, 1.088], [295, 1.099], [380, 1.084]] as const;
  const path = pts.map(([x, p]) => `${x},${y(p)}`).join(" ");
  const tags = [
    { i: 1, t: "H", up: true }, { i: 2, t: "HL", up: false }, { i: 3, t: "HH", up: true }, { i: 4, t: "HL", up: false }, { i: 5, t: "HH", up: true },
  ];
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.marketStructure1)}>
      <line x1="235" y1={y(1.088)} x2="400" y2={y(1.088)} className="stroke-danger" strokeDasharray="5 4" />
      <polyline points={path} fill="none" className="stroke-tx" strokeWidth="2" />
      {tags.map(({ i, t, up }) => (
        <g key={i}>
          <circle cx={pts[i][0]} cy={y(pts[i][1])} r="4" className={up ? "fill-long" : "fill-vi"} />
          <text x={pts[i][0]} y={y(pts[i][1]) + (up ? -10 : 18)} textAnchor="middle" className={strong}>{t}</text>
        </g>
      ))}
      <circle cx="380" cy={y(1.084)} r="4" className="fill-danger" />
      <text x="330" y={y(1.088) - 8} className="fill-danger text-[11px] font-semibold">{T(lang, F.marketStructure2)}</text>
      <text x="20" y="184" className={label}>{T(lang, F.marketStructure3)}</text>
    </svg>
  );
}

function LiquiditySweep({ lang }: Props) {
  // previous high 1.1050 (y 70); the wick reaches 1.1062 (y 46) and the close is back at 1.1040 (y 90)
  const candles = [
    { x: 60, o: 130, c: 105, h: 98, l: 138 }, { x: 100, o: 105, c: 74, h: 70, l: 110 }, { x: 140, o: 74, c: 100, h: 72, l: 104 },
    { x: 180, o: 100, c: 85, h: 80, l: 106 }, { x: 220, o: 85, c: 78, h: 46, l: 88 }, { x: 260, o: 78, c: 90, h: 74, l: 96 },
  ];
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.liquiditySweep1)}>
      <line x1="40" y1="70" x2="300" y2="70" className="stroke-mu" strokeDasharray="5 4" />
      {/* two short lines so the label stays inside the 420-wide view box in both languages */}
      <text x="306" y="68" className={label}>{T(lang, F.liquiditySweep2)}</text>
      <text x="306" y="82" className={label}>1{lang === "ru" ? "," : "."}1050</text>
      {candles.map((k) => {
        const up = k.c < k.o;
        return (
          <g key={k.x}>
            <line x1={k.x} y1={k.h} x2={k.x} y2={k.l} className="stroke-mu" />
            <rect x={k.x - 8} y={Math.min(k.o, k.c)} width="16" height={Math.max(2, Math.abs(k.o - k.c))} className={up ? "fill-long" : "fill-short"} />
          </g>
        );
      })}
      <text x="228" y="40" className={strong}>1{lang === "ru" ? "," : "."}1062</text>
      <rect x="20" y="148" width="185" height="34" rx="6" className="fill-success/10" />
      <text x="30" y="163" className="fill-success text-[11px] font-semibold">{T(lang, F.liquiditySweep3)}</text>
      <text x="30" y="177" className={label}>{T(lang, F.liquiditySweep4)}</text>
      <rect x="215" y="148" width="185" height="34" rx="6" className="fill-mu/10" />
      <text x="225" y="163" className="fill-tx text-[11px] font-semibold">{T(lang, F.liquiditySweep5)}</text>
      <text x="225" y="177" className={label}>{T(lang, F.liquiditySweep6)}</text>
    </svg>
  );
}

function ReleaseSurprise({ lang }: Props) {
  // expectation 0.3%, actual 0.5%; scale 0.1 pp = 24 px from the baseline at y 150
  const base = 150;
  const h = (v: number) => v * 240;
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.releaseSurprise1)}>
      <line x1="40" y1={base} x2="380" y2={base} className="stroke-line" />
      <rect x="80" y={base - h(0.3)} width="70" height={h(0.3)} rx="4" className="fill-mu/40" />
      <rect x="200" y={base - h(0.5)} width="70" height={h(0.5)} rx="4" className="fill-vi" />
      <text x="115" y={base - h(0.3) - 8} textAnchor="middle" className={strong}>{T(lang, F.releaseSurprise2)}</text>
      <text x="235" y={base - h(0.5) - 8} textAnchor="middle" className={strong}>{T(lang, F.releaseSurprise3)}</text>
      <text x="115" y={base + 16} textAnchor="middle" className={label}>{T(lang, F.releaseSurprise4)}</text>
      <text x="235" y={base + 16} textAnchor="middle" className={label}>{T(lang, F.releaseSurprise5)}</text>
      <line x1="285" y1={base - h(0.3)} x2="285" y2={base - h(0.5)} className="stroke-vi" strokeWidth="2" />
      <line x1="150" y1={base - h(0.3)} x2="290" y2={base - h(0.3)} className="stroke-mu" strokeDasharray="4 3" />
      <text x="295" y={base - h(0.4) + 4} className="fill-vi text-[12px] font-semibold">{T(lang, F.releaseSurprise6)}</text>
      <text x="40" y="184" className={label}>{T(lang, F.releaseSurprise7)}</text>
    </svg>
  );
}

function RateTransmission({ lang }: Props) {
  const boxes = [
    { x: 10, t: T(lang, F.rateTransmission1) },
    { x: 115, t: T(lang, F.rateTransmission2) },
    { x: 220, t: T(lang, F.rateTransmission3) },
    { x: 325, t: T(lang, F.rateTransmission4) },
  ];
  return (
    <svg viewBox="0 0 420 170" role="img" aria-label={T(lang, F.rateTransmission5)}>
      {boxes.map((b, i) => (
        <g key={b.x}>
          <rect x={b.x} y="20" width="88" height="44" rx="8" className={i === 0 ? "fill-pri" : "fill-s2 stroke-line"} />
          <foreignObject x={b.x + 4} y="22" width="80" height="40">
            <div className="flex h-full items-center justify-center text-center text-[11px] font-semibold leading-tight text-tx">{b.t}</div>
          </foreignObject>
          {i < boxes.length - 1 && <path d={`M${b.x + 90} 42 L${b.x + 112} 42`} className="stroke-mu" strokeWidth="1.5" markerEnd="url(#arrow)" />}
        </g>
      ))}
      <rect x="115" y="96" width="193" height="44" rx="8" className="fill-s2 stroke-line" />
      <foreignObject x="119" y="98" width="185" height="40">
        <div className="flex h-full items-center justify-center text-center text-[11px] font-semibold leading-tight text-tx">{T(lang, F.rateTransmission6)}</div>
      </foreignObject>
      <path d="M54 66 L54 118 L112 118" fill="none" className="stroke-mu" strokeWidth="1.5" markerEnd="url(#arrow)" />
      <text x="10" y="162" className={label}>{T(lang, F.rateTransmission7)}</text>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-mu" />
        </marker>
      </defs>
    </svg>
  );
}

function ValueFunction({ lang }: Props) {
  // qualitative: concave for gains, convex and steeper for losses (no scale)
  const gains = Array.from({ length: 21 }, (_, i) => { const x = i * 8; return `${210 + x},${95 - 55 * (1 - Math.exp(-x / 70))}`; }).join(" ");
  const losses = Array.from({ length: 21 }, (_, i) => { const x = i * 8; return `${210 - x},${95 + 80 * (1 - Math.exp(-x / 55))}`; }).join(" ");
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.valueFunction1)}>
      <line x1="30" y1="95" x2="400" y2="95" className="stroke-line" />
      <line x1="210" y1="10" x2="210" y2="180" className="stroke-line" />
      <polyline points={gains} fill="none" className="stroke-long" strokeWidth="2.5" />
      <polyline points={losses} fill="none" className="stroke-short" strokeWidth="2.5" />
      <text x="395" y="88" textAnchor="end" className={label}>{T(lang, F.valueFunction2)}</text>
      <text x="35" y="88" className={label}>{T(lang, F.valueFunction3)}</text>
      <text x="216" y="18" className={label}>{T(lang, F.valueFunction4)}</text>
      <text x="300" y="40" className="fill-long text-[11px] font-semibold">{T(lang, F.valueFunction5)}</text>
      <text x="60" y="160" className="fill-short text-[11px] font-semibold">{T(lang, F.valueFunction6)}</text>
    </svg>
  );
}

function BreakevenWinRate({ lang }: Props) {
  // x: R from 0.5 to 4 (40 + (R − 0.5) · 96 px), y: win rate 0–70% (160 − p · 200 px)
  const xr = (r: number) => 40 + (r - 0.5) * 96;
  const yp = (p: number) => 160 - p * 200;
  const curve = Array.from({ length: 36 }, (_, i) => { const r = 0.5 + i * 0.1; return `${xr(r)},${yp(1 / (1 + r))}`; }).join(" ");
  const marks = [1, 2, 3].map((r) => ({ r, p: 1 / (1 + r) }));
  const pctText = (p: number) => `${(p * 100).toFixed(p === 0.5 || p === 0.25 ? 0 : 1)}%`.replace(".", lang === "ru" ? "," : ".");
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.breakevenWinRate1)}>
      <line x1="40" y1="160" x2="390" y2="160" className="stroke-line" />
      <line x1="40" y1="20" x2="40" y2="160" className="stroke-line" />
      {[0, 0.25, 0.5].map((p) => <text key={p} x="34" y={yp(p) + 4} textAnchor="end" className={label}>{`${p * 100}%`}</text>)}
      {[1, 2, 3, 4].map((r) => <text key={r} x={xr(r)} y="174" textAnchor="middle" className={label}>{`${r}R`}</text>)}
      <polyline points={curve} fill="none" className="stroke-vi" strokeWidth="2.5" />
      {marks.map(({ r, p }) => (
        <g key={r}>
          <circle cx={xr(r)} cy={yp(p)} r="4" className="fill-tx" />
          <text x={xr(r) + 8} y={yp(p) - 6} className={strong}>{pctText(p)}</text>
        </g>
      ))}
      <text x="390" y="186" textAnchor="end" className={label}>{T(lang, F.breakevenWinRate2)}</text>
    </svg>
  );
}

function DrawdownRecovery({ lang }: Props) {
  // bars: drawdown d and gain needed d/(1−d) for 10/20/30/50%; y scale 100% = 100 px
  const ds = [0.1, 0.2, 0.3, 0.5];
  const base = 160;
  const fmt = (v: number) => `${(v * 100).toFixed(v * 100 % 1 ? 1 : 0)}%`.replace(".", lang === "ru" ? "," : ".");
  return (
    <svg viewBox="0 0 420 190" role="img" aria-label={T(lang, F.drawdownRecovery1)}>
      <line x1="30" y1={base} x2="400" y2={base} className="stroke-line" />
      {ds.map((d, i) => {
        const x = 50 + i * 88;
        const g = d / (1 - d);
        return (
          <g key={d}>
            <rect x={x} y={base - d * 100} width="26" height={d * 100} rx="3" className="fill-short/70" />
            <rect x={x + 30} y={base - g * 100} width="26" height={g * 100} rx="3" className="fill-vi" />
            <text x={x + 13} y={base - d * 100 - 5} textAnchor="middle" className={label}>{fmt(d)}</text>
            <text x={x + 43} y={base - g * 100 - 5} textAnchor="middle" className={strong}>{fmt(g)}</text>
          </g>
        );
      })}
      <rect x="40" y="172" width="10" height="10" rx="2" className="fill-short/70" />
      <text x="56" y="181" className={label}>{T(lang, F.drawdownRecovery2)}</text>
      <rect x="150" y="172" width="10" height="10" rx="2" className="fill-vi" />
      <text x="166" y="181" className={label}>{T(lang, F.drawdownRecovery3)}</text>
    </svg>
  );
}

function PlanFlow({ lang }: Props) {
  const steps = [T(lang, F.planFlow1), T(lang, F.planFlow2), T(lang, F.planFlow3), T(lang, F.planFlow4)];
  return (
    <svg viewBox="0 0 420 200" role="img" aria-label={T(lang, F.planFlow5)}>
      {steps.map((s, i) => {
        const y = 10 + i * 40;
        return (
          <g key={s}>
            <rect x="20" y={y} width="200" height="30" rx="8" className="fill-s2 stroke-line" />
            <text x="120" y={y + 19} textAnchor="middle" className={strong}>{s}</text>
            <path d={`M222 ${y + 15} L282 ${y + 15}`} className="stroke-danger" strokeWidth="1.5" />
            <text x="250" y={y + 11} textAnchor="middle" className="fill-danger text-[10px] font-semibold">{T(lang, F.planFlow6)}</text>
            {i < steps.length - 1 && <text x="128" y={y + 37} className="fill-success text-[10px] font-semibold">{T(lang, F.planFlow7)}</text>}
          </g>
        );
      })}
      <rect x="286" y="10" width="114" height="150" rx="8" className="fill-danger/10" />
      <text x="343" y="82" textAnchor="middle" className="fill-danger text-[12px] font-semibold">{T(lang, F.planFlow8)}</text>
      <text x="343" y="98" textAnchor="middle" className={label}>{T(lang, F.planFlow9)}</text>
      <rect x="20" y="168" width="200" height="28" rx="8" className="fill-pri" />
      <text x="120" y="186" textAnchor="middle" className="fill-tx text-[12px] font-semibold">{T(lang, F.planFlow10)}</text>
    </svg>
  );
}

const FIGURES: Record<FigureId, (p: Props) => React.ReactElement> = {
  "order-book": OrderBook,
  "market-structure": MarketStructure,
  "liquidity-sweep": LiquiditySweep,
  "release-surprise": ReleaseSurprise,
  "rate-transmission": RateTransmission,
  "value-function": ValueFunction,
  "breakeven-winrate": BreakevenWinRate,
  "drawdown-recovery": DrawdownRecovery,
  "plan-flow": PlanFlow,
};

export function Figure({ id, lang }: { id: string; lang: Language }) {
  const Draw = FIGURES[id as FigureId];
  return Draw ? <Draw lang={lang} /> : null;
}

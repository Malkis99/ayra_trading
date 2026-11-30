"use client";
import React, { useState } from "react";
import type { Dictionary } from "@/lib/i18n/types";
import { financeContext } from "@/lib/journal/dashboard-finance-messages";
import { formatFinance, type DashboardFinance, type FinancePoint } from "@/lib/journal/dashboard-finance";
import styles from "./Dashboard.module.css";

/** Null observations and the first point after a gap always start a new segment. */
export function financeCoordinates(points: FinancePoint[], width: number, height: number, padding=0) {
  const values=points.flatMap(point=>point.value === null ? [] : [point.value]);
  const scale=Math.max(...values.map(Math.abs)) || 1;
  const normalized=values.map(value=>value/scale);
  const min=Math.min(0,...normalized), max=Math.max(0,...normalized), range=max-min || 1;
  return points.map((point,index)=>({...point,x:padding+index/Math.max(1,points.length-1)*(width-padding*2), y:point.value===null ? null : padding+(height-padding*2)*(1-(point.value/scale-min)/range)}));
}
export function financePath(points: ReturnType<typeof financeCoordinates>) {
  let previous=false;
  return points.map(point=>{
    if(point.y===null){previous=false;return "";}
    const command=previous&&!point.gap ? "L" : "M"; previous=true;
    return `${command}${point.x},${point.y}`;
  }).join(" ");
}

export function DashboardCurve({ finance, dict, lang }: { finance:DashboardFinance; dict:Dictionary; lang:string }) {
  const t=dict.journal.dashboard2, format=(value:number|null)=>formatFinance(value,finance.unit,finance.basis.currency,lang);
  const points=financeCoordinates(finance.points,440,112,10), usable=finance.known>0 && finance.reason!=="invalid-values";
  const [activeIndex,setActiveIndex]=useState<number|null>(null);
  const active=activeIndex===null ? null : points[activeIndex];
  return <div className={styles.curveContent}>
    <div className="flex items-center justify-between gap-2"><h3>{t.cumulative}</h3><span className={styles.note}>{finance.known}/{finance.total}</span></div>
    <p className={styles.curveCaption} title={financeContext(finance,dict)}>{finance.partial ? dict.journal.dashboardFinance.partial.replace("{known}",String(finance.known)).replace("{total}",String(finance.total)) : finance.total === 1 ? t.single : t.curveNote}</p>
    <div data-testid="dashboard-plot" className={styles.plot} onMouseLeave={()=>setActiveIndex(null)}>
      {usable ? <svg viewBox="0 0 440 112" role="img" aria-label={`${t.cumulative}: ${format(finance.result)}. ${financeContext(finance,dict)}`}>
        <path d={financePath(points)} fill="none" stroke="#a38ad1" strokeWidth="1.25" vectorEffect="non-scaling-stroke" data-testid="dashboard-finance-path"/>
        {points.map((point,index)=>point.y===null ? null : <g key={point.id ?? "baseline"} tabIndex={point.id ? 0 : undefined} aria-label={`${point.date}: ${format(point.value)}`} onFocus={()=>setActiveIndex(index)} onBlur={()=>setActiveIndex(null)} onMouseEnter={()=>setActiveIndex(index)} onTouchStart={()=>setActiveIndex(index)}>
          <circle cx={point.x} cy={point.y} r={activeIndex===index ? 4 : 2} fill="#a38ad1"><title>{point.date}: {format(point.value)}</title></circle>
          <rect x={point.x-8} y="0" width="16" height="112" fill="transparent"/>
        </g>)}
      </svg> : <p className="text-xs text-mu text-center">{financeContext(finance,dict)}</p>}
      {usable && active && active.value !== null && <div className={styles.curveTooltip} role="status">{active.date} · {format(active.value)}</div>}
    </div>
    <div className={styles.curveAxis} aria-hidden="true"><span>{usable ? finance.points[0]?.date : "—"}</span><span>{usable ? format(finance.result) : "—"}</span><span>{usable ? finance.points.at(-1)?.date : "—"}</span></div>
  </div>;
}

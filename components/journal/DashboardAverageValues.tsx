"use client";
import React, { useEffect, useRef, useState } from "react";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import styles from "./Dashboard.module.css";

/** Presentation only. The exact, unshortened value remains in title and the accessible name. */
export function averageDisplay(value:number|null, unit:DashboardUnit, currency:string|null, lang:string, mode:"full"|"compact"|"scientific") {
  if(value===null || !Number.isFinite(value)) return "—";
  if(mode==="full") return formatFinance(value,unit,currency,lang);
  const number=mode==="scientific" ? new Intl.NumberFormat(lang,{notation:"scientific",maximumFractionDigits:2}).format(value) : new Intl.NumberFormat(lang,{notation:"compact",maximumFractionDigits:2}).format(value);
  let symbol=currency;
  if(currency) { try { symbol=new Intl.NumberFormat(lang,{style:"currency",currency,currencyDisplay:"narrowSymbol"}).formatToParts(0).find(part=>part.type==="currency")?.value ?? currency; } catch { /* Non-ISO account units such as USDT remain explicitly labelled. */ } }
  const suffix=unit==="R" ? " R" : unit==="percent" ? "%" : symbol ? ` ${symbol}` : "";
  return `${value>0 ? "+":""}${number}${suffix}`;
}

export function DashboardAverageValues({win,loss,unit,currency,lang}:{win:number|null;loss:number|null;unit:DashboardUnit;currency:string|null;lang:string}) {
  const ref=useRef<HTMLSpanElement>(null);
  const [fit,setFit]=useState<{mode:"full"|"compact"|"scientific";size:number}>({mode:"full",size:14});
  useEffect(()=>{
    const element=ref.current;if(!element) return;
    let active=true;
    const measure=()=>{
      if(!active) return;
      const context=document.createElement("canvas").getContext("2d");if(!context) return;
      const style=getComputedStyle(element), gap=parseFloat(style.columnGap)||8;
      const candidates=[{mode:"full",size:14},{mode:"full",size:12},{mode:"compact",size:14},{mode:"compact",size:12},{mode:"scientific",size:12}] as const;
      const next=candidates.find(candidate=>{
        context.font=`${style.fontWeight} ${candidate.size}px ${style.fontFamily}`;
        return context.measureText(averageDisplay(win,unit,currency,lang,candidate.mode)).width+context.measureText(averageDisplay(loss,unit,currency,lang,candidate.mode)).width+gap+2<=element.clientWidth;
      }) ?? candidates[candidates.length-1];
      setFit(previous=>previous.mode===next.mode && previous.size===next.size ? previous : next);
    };
    measure();void document.fonts?.ready.then(measure);
    const observer=typeof ResizeObserver==="undefined" ? null : new ResizeObserver(measure);observer?.observe(element);
    return ()=>{active=false;observer?.disconnect();};
  },[win,loss,unit,currency,lang]);
  return <span ref={ref} className={styles.averagePair} style={{fontSize:fit.size}} data-format={fit.mode}>
    {[win,loss].map((value,index)=><span key={index} tabIndex={fit.mode === "full" ? undefined : 0} className={value===null ? "text-mu" : index===0 ? "text-long":"text-short"} title={formatFinance(value,unit,currency,lang)} aria-label={formatFinance(value,unit,currency,lang)}>{averageDisplay(value,unit,currency,lang,fit.mode)}</span>)}
  </span>;
}

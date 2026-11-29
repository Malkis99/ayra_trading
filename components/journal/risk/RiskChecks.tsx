"use client";
import { useApp } from "@/lib/context";
import type { RiskCheck, RiskRule } from "@/lib/journal/risk/types";
import styles from "./RiskManagement.module.css";
export function RiskChecks({checks,rules}:{checks:RiskCheck[];rules:RiskRule[]}){
 const {dict}=useApp(),t=dict.risk;
 return <ul className={styles.stack}>{checks.map(check=>{
  const rule=rules.find(rule=>rule.id===check.ruleId);if(!rule)return null;
  return <li key={check.ruleId} className={styles.check} data-risk-state={check.state}>
   <div><b className={styles.name}>{rule.name||t.kinds[rule.kind]}</b><small className={styles.muted}>{t.reasons[check.reason]??t.reasons.invalid} · {t.reactions[rule.reaction]}</small></div>
   <span className={`${styles.status} ${check.state==="violated"?styles.bad:check.state==="passed"?styles.good:""}`}>{t.states[check.state]}{check.actual!==undefined&&<> · {check.actual}{check.limit!==undefined?` / ${check.limit}`:""} {check.unit?t.units[check.unit]:""}</>}</span>
  </li>;
 })}</ul>;
}

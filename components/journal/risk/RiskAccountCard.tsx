"use client";
import { useApp } from "@/lib/context";
import { assignedRisk } from "@/lib/journal/risk/model";
import { useRisk } from "@/lib/journal/risk/use-risk";
import styles from "./RiskManagement.module.css";
export function RiskAccountCard({accountId,onConfigure}:{accountId:string;onConfigure:()=>void}){
 const {dict}=useApp(),t=dict.risk,risk=useRisk(),selected=risk.row?assignedRisk(risk.row.bundle,accountId,new Date().toISOString()):null;
 const rules=selected?.version.rules.filter(rule=>rule.enabled)??[];
 return <section className="space-y-2 border-t border-line pt-3" aria-label={t.title}><div className={styles.bar}><b className="text-xs">{t.title}</b><button className="btn-ghost px-3 py-2 text-xs" onClick={onConfigure}>{t.configure}</button></div><p className={styles.muted}>{risk.error?t.error:!risk.row?t.loading:selected?`${selected.version.name} · ${t.pinned} ${selected.version.number} · ${rules.length} ${t.ruleCount}`:t.noSystem}</p>{rules.filter(rule=>rule.mode==="automatic").slice(0,3).map(rule=><p key={rule.id} className={styles.muted}>{rule.name||t.kinds[rule.kind]} · {rule.value??"—"} {rule.unit?t.units[rule.unit]:""}</p>)}{risk.row?.pending.length?<p className={styles.muted}>{t.pending}</p>:null}</section>;
}

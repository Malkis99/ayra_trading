"use client";
import { useApp } from "@/lib/context";
import { useRisk } from "@/lib/journal/risk/use-risk";
import { assignedRisk } from "@/lib/journal/risk/model";
import { dayForEntry } from "@/lib/journal/risk/daily";
import { evaluateRisk,type RiskContext } from "@/lib/journal/risk/engine";
import { RiskChecks } from "./RiskChecks";
import styles from "./RiskManagement.module.css";
export function RiskTradePreview({context}:{context:RiskContext|null}){
 const {dict}=useApp(),t=dict.risk,risk=useRisk();
 if(!risk.row?.bundle.systems.length||!context)return null;
 const selected=assignedRisk(risk.row.bundle,context.account.id,context.trade.openedAt);
 return <details className={styles.panel} data-testid="risk-trade-preview"><summary>{t.previewTitle} · {selected?.version.name??t.noSystem}</summary><p className={styles.muted}>{t.previewHelp}</p>{selected?<RiskChecks checks={evaluateRisk(selected.version,{...context,daily:dayForEntry(risk.row.bundle,context.account.id,context.trade.openedAt)})} rules={selected.version.rules}/>:<p className={styles.muted}>{t.noHistorical}</p>}</details>;
}

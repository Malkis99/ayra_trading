"use client";
import React from "react";
import { Segmented } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/types";
import type { RuleCheckValue, StrategyRule } from "@/lib/journal/types";
import styles from "./TradesPresentation.module.css";

/** Presentation only: the existing three-state radio/keyboard contract is unchanged. */
export function TradeRuleStatus({ name, value, onChange, disabled, dict }: {
  name: string; value: RuleCheckValue | null; onChange: (value: RuleCheckValue) => void; disabled?: boolean; dict: Dictionary;
}) {
  const full = dict.journal.addTradeModal;
  const short = dict.journal.polish.ruleStates;
  return <Segmented name={name} className={styles.ruleStatus} value={value} onChange={onChange} disabled={disabled} options={[
    { value: "passed", label: <span aria-label={full.rulePassed} title={full.rulePassed}>{short.yes}</span> },
    { value: "failed", label: <span aria-label={full.ruleFailed} title={full.ruleFailed}>{short.no}</span> },
    { value: "na", label: <span aria-label={full.ruleNA} title={full.ruleNA}>{short.na}</span> },
  ]} />;
}

export function TradeRuleName({ rule, dict }: { rule: StrategyRule; dict: Dictionary }) {
  const labels = dict.journal.strategiesTab;
  const group = { entry: labels.groupEntry, exit: labels.groupExit, risk: labels.groupRisk, management: labels.groupManagement }[rule.group];
  return <div className={styles.ruleName}><small>{group}</small><span>{rule.text}{rule.weight === "required" && <span className="ml-1 text-mu" aria-hidden="true">*</span>}</span></div>;
}

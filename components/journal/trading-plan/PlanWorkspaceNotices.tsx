"use client";

import React from "react";
import { useApp } from "@/lib/context";
import { Button } from "@/components/ui";
import type { PlanDraft, PlanWriteState as PlanSaveState } from "@/lib/journal/plan-persistence";
import type { useJournal } from "@/lib/journal/context";
import { PlanBackupTools } from "../PlanBackupTools";

type Props = {
  invalid: boolean;
  saveStatus: PlanSaveState;
  onExportDraft: () => void;
  compare: { draft: unknown; saved: unknown };
  onLoadSaved: () => void;
  cloudActive: boolean;
  cloudStatus: ReturnType<typeof useJournal>["cloudStatus"];
  recoverable: PlanDraft[];
  onRecover: (row: PlanDraft) => void;
};

/** Validation, backup, write error/conflict, cloud status and draft recovery of the current day or week. */
export function PlanWorkspaceNotices({ invalid, saveStatus, onExportDraft, compare, onLoadSaved, cloudActive, cloudStatus, recoverable, onRecover }: Props) {
  const { dict } = useApp();
  return (
    <>
      {invalid && <p role="alert" className="text-xs text-danger">{dict.journal.planWorkspace.invalidLimits}</p>}
      <PlanBackupTools/>
      {saveStatus === 'error' && <Button size="sm" onClick={onExportDraft}>{dict.journal.planWorkspace.exportDraft}</Button>}
      {saveStatus === 'conflict' && <div className="space-y-2">
        <p role="alert" className="text-sm text-danger">{dict.journal.planWorkspace.conflict}</p>
        <details><summary>{dict.journal.planWorkspace.compare}</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(compare, null, 2)}</pre></details>
        <Button size="sm" onClick={onExportDraft}>{dict.journal.planWorkspace.exportDraft}</Button>
        <Button size="sm" onClick={onLoadSaved}>{dict.journal.planWorkspace.loadSaved}</Button>
      </div>}
      {cloudActive && <p role="status" className="text-xs text-mu">{dict.journal.planWorkspace[cloudStatus.conflicts ? 'cloudConflict' : cloudStatus.state === 'error' || cloudStatus.blocked > 0 ? 'cloudFailed' : cloudStatus.state === 'synced' && !cloudStatus.pending && !cloudStatus.blocked ? 'cloudSynced' : 'cloudPending']}</p>}
      {recoverable.map(row => <div key={row.id} className="flex flex-wrap gap-2 text-xs">
        <Button size="sm" onClick={() => onRecover(row)}>{dict.journal.planWorkspace.recover} · {row.key}</Button>
      </div>)}
    </>
  );
}

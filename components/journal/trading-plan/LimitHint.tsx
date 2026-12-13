"use client";

import { useApp } from "@/lib/context";
import type { LimitProblem } from "@/lib/journal/limit-problems";

/** Accessible attributes of a limit input that has a problem: the hint below it describes what to fix. */
export const limitFieldProps = (id: string, problem?: LimitProblem) =>
  problem ? { "aria-invalid": true as const, "aria-describedby": id } : {};

/** One short localized line under a plan limit field saying what to fix; nothing when the value is fine. */
export function LimitHint({ id, problem }: { id: string; problem?: LimitProblem }) {
  const { dict } = useApp();
  if (!problem) return null;
  return <p id={id} className="mt-1 text-[11px] text-danger">{dict.journal.planWorkspace.limitProblems[problem]}</p>;
}

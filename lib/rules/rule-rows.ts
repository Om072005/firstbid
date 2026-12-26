import { ruleKey } from "@/lib/facts";
import type { Assessment, Extraction, Requirement, Status } from "@/lib/schema";

export type RowStatus = Status | "needs_checking";
export type RuleRow = { requirement: Requirement; assessment: Assessment; status: RowStatus };

/** Pairs each rule with its result. A quote we couldn't find stays "needs checking" until the user confirms it. */
export function ruleRows(extraction: Extraction, assessments: Assessment[], confirmed: string[]): RuleRow[] {
  const byId = new Map(extraction.requirements.map((item) => [item.id, item]));
  return assessments.flatMap((assessment) => {
    const requirement = byId.get(assessment.requirementId);
    if (!requirement) return [];
    const unchecked = requirement.citation === "unverified" && !confirmed.includes(ruleKey(extraction.fileHash, requirement.id));
    return [{ requirement, assessment, status: unchecked ? "needs_checking" as const : assessment.status }];
  });
}

/** Papers and declarations nearly every tender asks for, unless one of them needs attention. */
export const isRoutine = (row: RuleRow) =>
  (row.requirement.standard || row.requirement.rule.kind === "document") && row.status !== "not_met" && row.status !== "needs_checking";

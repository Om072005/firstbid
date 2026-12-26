import { ruleKey } from "@/lib/facts";
import type { Assessment, Extraction, Requirement, Status } from "@/lib/schema";

export type RuleGroup = "deciding" | "to_check" | "routine";

/**
 * Which list a rule belongs to. It depends on the rule alone, never on its result, so no count moves when an answer comes in.
 * Routine: papers, declarations nearly every tender asks for, and optional rules.
 */
export function groupOf(requirement: Requirement, isConfirmed: boolean): RuleGroup {
  if (!requirement.mandatory || requirement.standard || requirement.rule.kind === "document") return "routine";
  return requirement.citation === "unverified" && !isConfirmed ? "to_check" : "deciding";
}

const GROUP_WORDS: [RuleGroup, string][] = [["deciding", "deciding"], ["routine", "routine"], ["to_check", "to check"]];

/** "10 rules: 5 deciding, 5 routine" */
export function describeRules(requirements: Requirement[]): string {
  const parts = GROUP_WORDS.map(([group, word]) => [requirements.filter((item) => groupOf(item, false) === group).length, word] as const);
  const total = `${requirements.length} ${requirements.length === 1 ? "rule" : "rules"}`;
  return requirements.length ? `${total}: ${parts.filter(([count]) => count).map(([count, word]) => `${count} ${word}`).join(", ")}` : total;
}

export type RowStatus = Status | "needs_checking";
export type RuleRow = { requirement: Requirement; assessment: Assessment; status: RowStatus; group: RuleGroup };

/** Pairs each rule with its result. A quote we couldn't find stays "needs checking" until the user confirms it. */
export function ruleRows(extraction: Extraction, assessments: Assessment[], confirmed: string[]): RuleRow[] {
  const byId = new Map(extraction.requirements.map((item) => [item.id, item]));
  return assessments.flatMap((assessment) => {
    const requirement = byId.get(assessment.requirementId);
    if (!requirement) return [];
    const isConfirmed = confirmed.includes(ruleKey(extraction.fileHash, requirement.id));
    const unchecked = requirement.citation === "unverified" && !isConfirmed;
    return [{ requirement, assessment, group: groupOf(requirement, isConfirmed), status: unchecked ? "needs_checking" as const : assessment.status }];
  });
}

export const isRoutine = (row: RuleRow) => row.group === "routine";

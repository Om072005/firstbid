import type { Assessment, Evaluation, Requirement, Verdict } from "@/lib/schema";

/** The verdict, decided in this order by code alone. */
export function decideVerdict(requirements: Requirement[], assessments: Assessment[], hasGaps: boolean): Verdict {
  if (!requirements.length) return "no_criteria_found";
  const counted = assessments.filter((item) => item.counts);
  if (counted.some(isBlocker)) return "not_eligible";
  if (counted.some((item) => ["missing_info", "unclear", "not_met"].includes(item.status))) return "cannot_determine";
  const needsChecking = requirements.some((item) => item.mandatory && item.citation === "unverified" && !assessments.find((a) => a.requirementId === item.id)?.counts);
  return hasGaps || needsChecking ? "eligible_with_gaps" : "eligible";
}

/** Not met, with no unanswered exemption that could still cover it. */
export const isBlocker = (item: Assessment) => item.counts && item.status === "not_met" && !item.exemptionPending;

export function scoreOf(assessments: Assessment[], routine: number): Evaluation["score"] {
  const counted = assessments.filter((item) => item.counts);
  const deciding = assessments.filter((item) => item.deciding);
  return {
    met: deciding.filter((item) => item.status === "met" || item.status === "met_by_exemption").length,
    deciding: deciding.length,
    routine,
    shortOnPaper: counted.filter((item) => item.status === "not_met" && item.exemptionPending).length,
    blockers: counted.filter(isBlocker).map((item) => item.requirementId),
    exemptionsUsed: counted.filter((item) => item.status === "met_by_exemption").map((item) => item.requirementId),
    exemptionsPossible: counted.filter((item) => item.exemptionPending).map((item) => item.requirementId),
  };
}

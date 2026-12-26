import type { Evaluation, Requirement } from "@/lib/schema";
import { EVIDENCE_PREFIX, HOLDER } from "./assess";

export type VerdictReason = { text: string; page?: number; quote: string };

/** The one rule that explains the verdict best, in a sentence, with the clause behind it. Built from checked rules, never by the model. */
export function verdictReason(requirements: Requirement[], evaluation: Evaluation): VerdictReason | undefined {
  if (evaluation.needsLot || evaluation.verdict === "no_criteria_found") return undefined;
  const { blockers, exemptionsPossible, exemptionsUsed } = evaluation.score;
  const assessmentOf = (id: string) => evaluation.assessments.find((item) => item.requirementId === id);
  const requirementOf = (id: string) => requirements.find((item) => item.id === id);
  const cite = (text: string, source?: { pages: number[]; quote: string }): VerdictReason => ({ text, page: source?.pages[0], quote: source?.quote ?? "" });

  if (blockers.length) {
    const blocker = assessmentOf(blockers[0]);
    return blocker && cite(blocker.reason, requirementOf(blockers[0]));
  }

  const pending = exemptionsPossible.map(assessmentOf).find((item) => item?.status === "not_met");
  if (pending) {
    const exemption = requirementOf(pending.requirementId)?.exemptions[pending.exemptionIndex ?? 0];
    if (exemption) return cite(`${pending.reason} But the tender ${exemption.effect === "waived" ? "exempts" : "relaxes this for"} ${HOLDER[exemption.who]}.`, exemption);
  }

  const used = exemptionsUsed.map(assessmentOf);
  const saved = used.find((item) => item?.evidence?.startsWith(EVIDENCE_PREFIX)) ?? used[0];
  if (saved) {
    const exemption = requirementOf(saved.requirementId)?.exemptions[saved.exemptionIndex ?? 0];
    const shortfall = saved.evidence?.startsWith(EVIDENCE_PREFIX) ? `${saved.evidence.slice(EVIDENCE_PREFIX.length)} ` : "";
    return cite(`${shortfall}${saved.reason}`, exemption);
  }

  if (evaluation.verdict !== "eligible" && evaluation.verdict !== "eligible_with_gaps") return undefined;
  const figure = requirements.find((item) => item.rule.kind === "min_amount" && assessmentOf(item.id)?.status === "met");
  return figure && cite(assessmentOf(figure.id)!.reason, figure);
}

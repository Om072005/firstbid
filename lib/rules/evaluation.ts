import type { BusinessFacts, Evaluation, Extraction, Judgements } from "@/lib/schema";
import { assessRequirement } from "./assess";
import { buildChecklist } from "./checklist";
import { closingTime, computeDeadlines } from "./deadlines";
import { planQuestions } from "./questions";
import { groupOf } from "./rule-rows";
import { decideVerdict, scoreOf } from "./verdict";

type Input = { extraction: Extraction; facts: BusinessFacts; lotId?: string; judgements?: Judgements; now?: Date };

/** Stages 6 to 9: lots, assessment, question planning, verdict. No model, no I/O. */
export function evaluate({ extraction, facts, lotId, judgements = {}, now = new Date() }: Input): Evaluation {
  const { meta, fileHash } = extraction;
  const lots = meta.lots;
  const chosen = lots.some((lot) => lot.id === lotId) ? lotId : undefined;
  const needsLot = lots.length > 1 && !chosen;
  const requirements = extraction.requirements.filter((item) => item.lotId === "all" || lots.length <= 1 || item.lotId === chosen);
  const closing = closingTime(meta) ?? now.toISOString();

  const assessments = requirements.map((item) => assessRequirement(item, facts, { hash: fileHash, meta, closing, judgements }));
  const checklist = buildChecklist(requirements, assessments, facts, closing, fileHash);
  const hasGaps = checklist.some((item) => item.state !== "have");
  const verdict = decideVerdict(requirements, assessments, hasGaps);

  return {
    lotId: chosen,
    needsLot,
    assessments,
    questions: needsLot ? [] : planQuestions({ extraction, requirements, assessments, facts, closing }),
    verdict: needsLot && verdict !== "not_eligible" ? "cannot_determine" : verdict,
    score: scoreOf(assessments, requirements.filter((item) => groupOf(item, false) === "routine").length),
    checklist,
    deadlines: computeDeadlines(meta, now),
  };
}

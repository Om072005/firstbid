import { judgeSimilarWorks } from "./agent/judge";
import { config } from "./config";
import type { BusinessFacts, Evaluation, Extraction, Judgements } from "./schema";
import { evaluate } from "./rules/evaluation";

export type RecheckResult = { evaluation: Evaluation; judgements: Judgements };

/** Stages 6 to 9 for one set of facts. The model is used only for past works it hasn't judged yet. */
export async function recheck(extraction: Extraction, facts: BusinessFacts, lotId?: string, known: Judgements = {}): Promise<RecheckResult> {
  const canJudge = config.hasModel && !config.demoMode && Boolean(facts.pastWorks?.length);
  const judgements = canJudge ? await judgeSimilarWorks(extraction.requirements, facts, known, extraction.meta.title) : known;
  return { judgements, evaluation: evaluate({ extraction, facts, lotId, judgements }) };
}

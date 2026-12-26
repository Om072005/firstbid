import { generateText, Output } from "ai";
import { z } from "zod";
import type { BusinessFacts, Judgements, Requirement } from "@/lib/schema";
import { judgementKey } from "@/lib/rules/evaluate";
import { withLadder } from "./model";
import { JUDGE_SYSTEM } from "./prompts";

const JudgeSchema = z.object({
  works: z.array(z.object({ index: z.number(), similar: z.boolean(), confidence: z.number(), reason: z.string() })),
});

const MAX_DEFINITIONS = 3;
const MAX_TEXT = 1000;

/** Works not judged yet, grouped by what each rule calls similar. */
export function pendingWorks(requirements: Requirement[], facts: BusinessFacts, known: Judgements) {
  const works = facts.pastWorks ?? [];
  return requirements.flatMap(({ rule }) => {
    if (rule.kind !== "similar_works") return [];
    const open = works.filter((work) => !known[judgementKey(rule.similarDefinition, work.title)]);
    return open.length ? [{ definition: rule.similarDefinition, open }] : [];
  }).slice(0, MAX_DEFINITIONS);
}

/** Asks the model only about works it has not judged yet. If it can't answer, the user's own listing stands. */
export async function judgeSimilarWorks(requirements: Requirement[], facts: BusinessFacts, known: Judgements, tenderTitle: string): Promise<Judgements> {
  let judgements = known;
  for (const { definition, open } of pendingWorks(requirements, facts, known)) {
    try {
      const { value } = await withLadder(({ choice, signal }) => generateText({
        model: choice.model, instructions: JUDGE_SYSTEM, temperature: 0, maxRetries: 0, abortSignal: signal,
        output: Output.object({ schema: JudgeSchema }),
        prompt: `Tender: ${tenderTitle.slice(0, MAX_TEXT)}\nSimilar work means: ${definition?.slice(0, MAX_TEXT) ?? "work of a similar nature to this tender"}\nWorks:\n${open.map((work, i) => `${i}. ${work.title}`).join("\n")}`,
      }));
      const fresh = value.output.works.filter((item) => open[item.index]).map((item) => [
        judgementKey(definition, open[item.index].title),
        { similar: item.similar, confidence: Math.min(1, Math.max(0, item.confidence)), reason: item.reason.slice(0, 400) },
      ] as const);
      judgements = { ...judgements, ...Object.fromEntries(fresh) };
    } catch {
      return judgements;
    }
  }
  return judgements;
}

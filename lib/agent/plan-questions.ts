import { generateText, Output } from "ai";
import { z } from "zod";
import type { Extraction, Requirement } from "@/lib/schema";
import { withLadder } from "./model";
import { WORDING_SYSTEM } from "./prompts";

const WordingSchema = z.object({ items: z.array(z.object({ id: z.string(), prompt: z.string(), why: z.string() })) });

/** Rules only the user can judge: their questions need wording specific to this tender. */
export const needsWording = (item: Requirement) =>
  item.mandatory && !item.standard && item.citation !== "unverified" &&
  (item.rule.kind === "freeform" || item.rule.kind === "similar_works" || (item.rule.kind === "min_amount" && item.rule.pctOfEstimate !== undefined));

/** The model words the questions once per tender; which ones to ask, and when, is ranked in code. */
export async function writeQuestions(requirements: Requirement[], signal?: AbortSignal): Promise<Extraction["wording"]> {
  const wanted = requirements.filter(needsWording);
  if (!wanted.length) return {};
  const list = wanted.map((item) => `${item.id}: ${item.summary}\n  clause: "${item.quote}"`).join("\n");
  const { value } = await withLadder(({ choice, signal: attemptSignal }) => generateText({
    model: choice.model, instructions: WORDING_SYSTEM, temperature: 0, maxRetries: 0, abortSignal: attemptSignal,
    output: Output.object({ schema: WordingSchema }), prompt: `Write one yes/no question for each rule:\n${list}`,
  }), signal);
  const known = new Set(wanted.map((item) => item.id));
  return Object.fromEntries(value.output.items.filter((item) => known.has(item.id)).map(({ id, prompt, why }) => [id, { prompt, why }]));
}

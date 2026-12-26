import type { Exemption, Rule } from "@/lib/schema";
import { RawRequirementSchema, type RawRequirement } from "./raw-schema";

/**
 * GeM bids print their exemptions as form fields, such as "MSE Exemption for Years of Experience and Turnover: No"
 * or "Startup Relaxation for Turnover: Yes | Complete". The fields are read in code and overrule the model.
 */
export type GemField = { who: "mse" | "startup"; experience: boolean; turnover: boolean; answer: "yes" | "no" | "complete" };

const LABEL = /\b(MSE|Startup)\s+(?:Exemption|Relaxation)\s+for\b/gi;
const MAX_FIELD_CHARS = 300;

export function readGemFields(pageTexts: string[]): GemField[] {
  return pageTexts.flatMap((text) => {
    const labels = [...text.matchAll(LABEL)];
    return labels.flatMap((label, i): GemField[] => {
      const from = label.index + label[0].length;
      const body = text.slice(from, Math.min(labels[i + 1]?.index ?? Infinity, from + MAX_FIELD_CHARS));
      const answer = /\b(Yes(\s*\|\s*Complete)?|No)\b/.exec(body);
      if (!answer) return [];
      const subject = body.slice(0, answer.index);
      const [experience, turnover] = [/experience/i.test(subject), /turnover/i.test(subject)];
      if (!experience && !turnover) return [];
      return [{ who: label[1].toLowerCase() as GemField["who"], experience, turnover, answer: answer[2] ? "complete" : answer[1] === "No" ? "no" : "yes" }];
    });
  });
}

const covers = (field: GemField, rule: Rule) =>
  (field.turnover && rule.kind === "min_amount" && rule.field === "turnover") ||
  (field.experience && (rule.kind === "min_years_experience" || rule.kind === "similar_works"));

/** Drops an exemption the form refuses, and treats a complete relaxation as the waiver it is. */
export function applyGemFields(rule: Rule, exemptions: Exemption[], fields: GemField[]): Exemption[] {
  return exemptions.flatMap((item) => {
    const answers = fields.filter((field) => field.who === item.who && covers(field, rule)).map((field) => field.answer);
    if (answers.includes("no") && !answers.some((answer) => answer !== "no")) return [];
    return [answers.includes("complete") && item.effect === "relaxed" && !item.relaxedTo ? { ...item, effect: "waived" as const } : item];
  });
}

const RESERVED = /(?:procurement under this bid|this bid|this tender) is reserved for (?:purchase from |participation (?:by|of) )?(?:micro and small enterprises|MSEs?\b)/i;

/** The one line that shuts out everyone else is printed deep in the terms, so it isn't left to the model to notice. */
export function readReservation(pageTexts: string[]): RawRequirement[] {
  const pages = pageTexts.map((text) => text.replace(/\s+/g, " ").match(RESERVED)?.[0]);
  const at = pages.findIndex(Boolean);
  if (at < 0) return [];
  return [RawRequirementSchema.parse({
    category: "registration", summary: "Bid reserved for micro and small enterprises.", quote: pages[at], page: at + 1, rule: { kind: "boolean", field: "isMse", expected: true },
  })];
}

import type { Exemption, Rule } from "@/lib/schema";
import { RawRequirementSchema, type RawRequirement } from "./raw-schema";

/**
 * GeM bids print their exemptions as form fields, such as "MSE Exemption for Years of Experience and Turnover: No"
 * or "Startup Relaxation for Turnover: Yes | Complete". The fields are read in code and overrule the model.
 */
export type GemField = { who: "mse" | "startup"; experience: boolean; turnover: boolean; answer: "yes" | "no" | "complete"; quote: string; page: number };

const LABEL = /\b(MSE|Startup)\s+(?:Exemption|Relaxation)\s+for\b/gi;
const MAX_FIELD_CHARS = 300;

export function readGemFields(pageTexts: string[]): GemField[] {
  return pageTexts.flatMap((text, pageIndex) => {
    const labels = [...text.matchAll(LABEL)];
    return labels.flatMap((label, i): GemField[] => {
      const from = label.index + label[0].length;
      const body = text.slice(from, Math.min(labels[i + 1]?.index ?? Infinity, from + MAX_FIELD_CHARS));
      const answer = /\b(Yes(\s*\|\s*Complete)?|No)\b/.exec(body);
      if (!answer) return [];
      const subject = body.slice(0, answer.index);
      const [experience, turnover] = [/experience/i.test(subject), /turnover/i.test(subject)];
      if (!experience && !turnover) return [];
      return [{ who: label[1].toLowerCase() as GemField["who"], experience, turnover, answer: answer[2] ? "complete" : answer[1] === "No" ? "no" : "yes",
        quote: `${label[0]}${subject.split("/")[0]}`.replace(/\s+/g, " ").trim(), page: pageIndex + 1 }];
    });
  });
}

const covers = (field: GemField, rule: Rule) =>
  (field.turnover && rule.kind === "min_amount" && rule.field === "turnover") ||
  (field.experience && (rule.kind === "min_years_experience" || rule.kind === "similar_works"));

/** Drops an exemption the form refuses, and treats a complete relaxation as the waiver it is. */
export function applyGemFields(rule: Rule, exemptions: Exemption[], fields: GemField[]): Exemption[] {
  return exemptions.flatMap((item) => {
    // The quote can be the refusal itself. On a scan there is no page text, so this is the only check.
    if (readGemFields([item.quote]).some((field) => field.answer === "no")) return [];
    const answers = fields.filter((field) => field.who === item.who && covers(field, rule)).map((field) => field.answer);
    if (answers.includes("no") && !answers.some((answer) => answer !== "no")) return [];
    return [answers.includes("complete") && item.effect === "relaxed" && !item.relaxedTo ? { ...item, effect: "waived" as const } : item];
  });
}

/** "Yes | Complete" waives every rule its label names, including one the model listed without its exemption. */
export function grantGemFields(rule: Rule, exemptions: Exemption[], fields: GemField[]): Exemption[] {
  const missing = fields.filter((field, i) =>
    field.answer === "complete" && covers(field, rule) && !exemptions.some((item) => item.who === field.who) && fields.findIndex((other) => other.who === field.who && other.answer === "complete" && covers(other, rule)) === i);
  return [...exemptions, ...missing.map((field): Exemption => ({
    who: field.who, effect: "waived", quote: field.quote, pages: [field.page], citation: "verified", proofDoc: field.who === "mse" ? "udyam_certificate" : "startup_certificate",
  }))];
}

const EMD_WAIVER = /Under MSE category, only manufacturers for goods and Service Providers for Services are eligible for exemption from EMD\. Traders are excluded/i;

/** GeM prints the same bid security waiver in every bid. It is read in code, so it never depends on the model noticing. */
export function grantEmdWaiver(rule: Rule, exemptions: Exemption[], pageTexts: string[]): Exemption[] {
  if (rule.kind !== "document" || rule.docType !== "emd_proof" || exemptions.some((item) => item.who === "mse" && item.effect === "waived")) return exemptions;
  const pages = pageTexts.map((text) => text.replace(/\s+/g, " ").match(EMD_WAIVER)?.[0]);
  const at = pages.findIndex(Boolean);
  if (at < 0) return exemptions;
  // The model sometimes files the same sentence as a partial relaxation.
  return [...exemptions.filter((item) => item.who !== "mse"), { who: "mse", effect: "waived", quote: pages[at]!, pages: [at + 1], citation: "verified", excludedRoles: ["reseller", "authorised_dealer"], proofDoc: "udyam_certificate" }];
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

import { describeFact, questionFor } from "./fact-text";
import { isRoutine, type RuleRow } from "./rules/rule-rows";
import type { BusinessFacts, Extraction } from "./schema";

export type NumberedRow = RuleRow & { no: number };

/** Deciding rules first, then routine ones, numbered so the quotes and papers can point back to them. */
export function numberRows(rows: RuleRow[]): NumberedRow[] {
  return [...rows.filter((row) => !isRoutine(row)), ...rows.filter(isRoutine)].map((row, i) => ({ ...row, no: i + 1 }));
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Answers that aren't tied to some other tender. */
export function reportFacts(facts: BusinessFacts): { prompt: string; answer: string[] }[] {
  return Object.keys(facts.answeredAt)
    .filter((field) => !field.startsWith("custom:"))
    .map((field) => ({ prompt: questionFor(field, facts).prompt, answer: sentence(describeFact(field, facts)).split(" · ").filter(Boolean) }))
    .filter(({ answer }) => answer.length);
}

/** The name a browser suggests for the saved PDF. */
export function reportFileName({ tenderRef, title }: Extraction["meta"]): string {
  const name = (tenderRef || title).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `TenderLens-report-${name || "tender"}`;
}

/** Text read from a PDF is untrusted, so only plain characters reach the stylesheet's page footer. */
export const footerText = (text: string) => text.replace(/[^\p{L}\p{N} /.,()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);

import { docField, isAnswered } from "@/lib/facts";
import type { Assessment, BusinessFacts, DocType, Extraction, InputType, Question, Requirement } from "@/lib/schema";
import { DOC_LABELS } from "./checklist";
import { roleLabel } from "./evaluate";
import { lastFinancialYears } from "./fiscal-years";
import { isBlocker } from "./verdict";

export const MAX_QUESTIONS_PER_ROUND = 5;
/** Yes/no questions about clauses code cannot measure, per tender. The rest stay listed as unknown. */
export const MAX_CUSTOM_ANSWERS = 10;

type Template = { prompt: string; inputType: InputType; choices?: Question["choices"]; effort: number };

const choice = (value: string) => ({ value, label: roleLabel(value).replace(/^./, (c) => c.toUpperCase()) });

export const TEMPLATES: Record<string, Template> = {
  msme: {
    prompt: "Is your business Udyam-registered, and in which category?", inputType: "choice", effort: 1,
    choices: [
      { value: "micro", label: "Micro" }, { value: "small", label: "Small" },
      { value: "medium", label: "Medium" }, { value: "none", label: "Not registered" },
    ],
  },
  startupRecognised: { prompt: "Is your business a DPIIT-recognised startup?", inputType: "boolean", effort: 1 },
  supplierRole: { prompt: "How do you supply this?", inputType: "choice", effort: 1, choices: ["oem", "authorised_dealer", "reseller", "service_provider"].map(choice) },
  entityType: { prompt: "What type of business are you?", inputType: "choice", effort: 1, choices: ["proprietorship", "partnership", "llp", "pvt_ltd", "public_ltd", "other"].map(choice) },
  gstRegistered: { prompt: "Do you have GST registration?", inputType: "boolean", effort: 1 },
  panAvailable: { prompt: "Does your business have a PAN?", inputType: "boolean", effort: 1 },
  registeredInIndia: { prompt: "Is your business registered in India?", inputType: "boolean", effort: 1 },
  isJointVenture: { prompt: "Will you bid as a joint venture or consortium?", inputType: "boolean", effort: 1 },
  notBlacklisted: { prompt: "Is your business free of any government blacklisting?", inputType: "boolean", effort: 1 },
  noPendingLitigation: { prompt: "Is your business free of pending litigation?", inputType: "boolean", effort: 1 },
  notInsolvent: { prompt: "Is your business free of liquidation or insolvency proceedings?", inputType: "boolean", effort: 1 },
  incorporatedOn: { prompt: "When was your business registered?", inputType: "date", effort: 2 },
  experienceYears: { prompt: "How many years have you done this kind of work?", inputType: "number", effort: 2 },
  netWorthInr: { prompt: "What is your net worth?", inputType: "inr", effort: 3 },
  turnover: { prompt: "What was your turnover in these years?", inputType: "turnover_years", effort: 4 },
  pastWorks: { prompt: "Which similar works have you completed?", inputType: "works", effort: 5 },
};

const PROOF_PROMPTS: Partial<Record<DocType, string>> = {
  udyam_certificate: "Do you have your Udyam certificate ready to upload?",
  startup_certificate: "Do you have your DPIIT recognition certificate ready to upload?",
};

type PlanInput = {
  extraction: Pick<Extraction, "wording" | "fileHash">;
  requirements: Requirement[];
  assessments: Assessment[];
  facts: BusinessFacts;
  closing: string;
};

/** Ranks the open facts by how many verdict rules each would settle, then by how easy it is to answer. */
export function planQuestions({ extraction, requirements, assessments, facts, closing }: PlanInput): Question[] {
  const customLeft = MAX_CUSTOM_ANSWERS - customAnswers(facts, extraction.fileHash);
  const byId = new Map(requirements.map((item) => [item.id, item]));
  const unlocks = new Map<string, string[]>();
  const add = (field: string, id: string) => {
    if (field.startsWith("custom:") && customLeft <= 0) return;
    if (!isAnswered(facts, field) || field === "turnover") unlocks.set(field, [...(unlocks.get(field) ?? []), id]);
  };

  // Once a blocker is certain, no answer can change the verdict.
  if (!assessments.some(isBlocker)) {
    for (const item of assessments) if (item.counts) item.needs.forEach((field) => add(field, item.requirementId));
  }
  for (const item of assessments) {
    if (item.status !== "met_by_exemption" || !item.counts) continue;
    const exemption = byId.get(item.requirementId)!.exemptions[item.exemptionIndex ?? 0];
    add(docField(exemption.proofDoc ?? (exemption.who === "startup" ? "startup_certificate" : "udyam_certificate")), item.requirementId);
  }

  return [...unlocks.entries()]
    .map(([field, ids]) => ({ field, ids, effort: TEMPLATES[field]?.effort ?? 2 }))
    .sort((a, b) => Number(a.field.startsWith("doc:")) - Number(b.field.startsWith("doc:")) || b.ids.length - a.ids.length || a.effort - b.effort)
    .slice(0, MAX_QUESTIONS_PER_ROUND)
    .map(({ field, ids }) => toQuestion(field, ids, byId, extraction, closing));
}

function customAnswers(facts: BusinessFacts, hash: string): number {
  const prefix = `custom:${hash.slice(0, 8)}:`;
  return Object.keys(facts.answeredAt).filter((field) => field.startsWith(prefix)).length;
}

function toQuestion(field: string, ids: string[], byId: Map<string, Requirement>, extraction: PlanInput["extraction"], closing: string): Question {
  const first = byId.get(ids[0])!;
  const exemption = first.exemptions.find((item) => (field === "msme" && item.who === "mse") || (field === "startupRecognised" && item.who === "startup"));
  const source = exemption ?? first;
  const isCustom = field.startsWith("custom:");
  const template: Template = TEMPLATES[field] ?? {
    prompt: field.startsWith("doc:") ? PROOF_PROMPTS[field.slice(4) as DocType] ?? `Do you have this: ${DOC_LABELS[field.slice(4) as DocType]}?` : `Do you meet this? ${first.summary}`,
    inputType: "boolean", effort: 2,
  };
  const wording = extraction.wording[isCustom ? first.id : field];
  const names = ids.length === 1 ? first.summary.replace(/\.$/, "") : `${ids.length} rules`;
  const years = field === "turnover" ? turnoverYears(ids, byId, closing) : undefined;
  return {
    id: field, field, inputType: template.inputType, choices: template.choices, years, unlocks: ids,
    prompt: wording?.prompt ?? template.prompt,
    why: exemption ? `A yes could exempt you from ${ids.length === 1 ? "this rule" : names}.` : wording?.why ?? `Decides: ${names}.`,
    quote: source.quote, pages: source.pages,
  };
}

function turnoverYears(ids: string[], byId: Map<string, Requirement>, closing: string): string[] {
  const count = Math.max(...ids.map((id) => {
    const rule = byId.get(id)!.rule;
    return rule.kind === "min_amount" ? rule.years : 1;
  }));
  return lastFinancialYears(closing, count);
}

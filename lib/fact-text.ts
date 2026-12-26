import { isUnknown, readBoolean } from "./facts";
import { BOOLEAN_FIELDS, type BusinessFacts, type DocType, type Question } from "./schema";
import { DOC_LABELS } from "./rules/checklist";
import { roleLabel } from "./rules/evaluate";
import { formatInr } from "./rules/normalize-inr";
import { TEMPLATES } from "./rules/questions";

/** The question behind a stored answer, for the Facts page. */
export function questionFor(field: string, facts: BusinessFacts): Pick<Question, "field" | "inputType" | "choices" | "years" | "prompt"> {
  const template = TEMPLATES[field];
  if (template) return { field, ...template, years: field === "turnover" ? facts.turnover?.map((year) => year.fy) : undefined };
  const prompt = field.startsWith("doc:") ? `Do you have this: ${DOC_LABELS[field.slice(4) as DocType] ?? "document"}?` : field.startsWith("custom:paper:") ? "A paper one tender asks for" : "A rule in one tender, answered by you";
  return { field, prompt, inputType: "boolean" };
}

export function describeFact(field: string, facts: BusinessFacts): string {
  if (isUnknown(facts, field) && !(field === "turnover" && facts.turnover?.length)) return "Not sure";
  if (field.startsWith("doc:")) return facts.documents?.find((doc) => `doc:${doc.type}` === field)?.have ? "Yes" : "No";
  if (field.startsWith("custom:")) return facts.custom?.[field] ? "Yes" : "No";
  const known = BOOLEAN_FIELDS.find((name) => name === field);
  if (known) return readBoolean(facts, known) ? "Yes" : "No";
  switch (field) {
    case "msme": return facts.msme?.udyamRegistered ? `Yes, ${facts.msme.category}` : "Not registered";
    case "turnover": return facts.turnover?.map((year) => `${year.fy}: ${year.notStarted ? "not started" : formatInr(year.amountInr)}`).join(" · ") ?? "";
    case "netWorthInr": return formatInr(facts.netWorthInr ?? 0);
    case "experienceYears": return `${facts.experienceYears} ${facts.experienceYears === 1 ? "year" : "years"}`;
    case "incorporatedOn": return facts.incorporatedOn ? new Date(facts.incorporatedOn).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }) : "";
    case "pastWorks": return facts.pastWorks?.length ? facts.pastWorks.map((work) => `${work.title} (${formatInr(work.valueInr)})`).join(" · ") : "None";
    case "supplierRole": return roleLabel(facts.supplierRole ?? "");
    case "entityType": return roleLabel(facts.entityType ?? "");
    default: return String(facts[field as keyof BusinessFacts] ?? "");
  }
}

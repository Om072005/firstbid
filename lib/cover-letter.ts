import type { BusinessFacts, Evaluation, Extraction } from "./schema";

/** A cover letter built only from the tender and the user's own answers. Anything unknown stays a [placeholder]. */
export function draftCoverLetter(extraction: Extraction, evaluation: Evaluation, facts: BusinessFacts): string {
  const { meta, requirements } = extraction;
  const exempt = evaluation.assessments.filter((item) => item.status === "met_by_exemption");
  const viaMse = exempt.some((item) => requirements.find((r) => r.id === item.requirementId)?.exemptions[item.exemptionIndex ?? 0]?.who === "mse");
  const enclosures = evaluation.checklist.map((item, i) => `${i + 1}. ${item.doc}`);

  return [
    "[Your business name]\n[Address]\n[Date]",
    `To\n${meta.authority ?? "[Name of the authority]"}`,
    `Subject: Bid for ${meta.title}${meta.tenderRef ? ` (${meta.tenderRef})` : ""}`,
    "Dear Sir or Madam,",
    `We submit our bid for the tender named above. We have read the tender document and accept its terms and conditions.`,
    exempt.length
      ? `We are ${viaMse ? `a ${facts.msme?.category ?? ""} enterprise registered on Udyam (registration number [Udyam number])` : "a startup recognised by DPIIT (recognition number [DPIIT number])"} and claim the exemption your tender allows for: ${exempt.map((item) => requirements.find((r) => r.id === item.requirementId)?.summary.replace(/\.$/, "")).join("; ")}. Our certificate is enclosed.`
      : "",
    enclosures.length ? `We enclose:\n${enclosures.join("\n")}` : "",
    "Please contact [contact name] on [phone number] for any clarification.",
    "Yours faithfully,\n[Signatory name]\n[Designation]",
  ].filter(Boolean).join("\n\n");
}

export const findPlaceholders = (letter: string) => letter.match(/\[[^\]\n]+\]/g) ?? [];

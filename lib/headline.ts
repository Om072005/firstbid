import type { Evaluation } from "./schema";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The verdict in plain words, shown beside the headline. */
export const VERDICT_WORDS: Record<Evaluation["verdict"], string> = {
  eligible: "Eligible",
  eligible_with_gaps: "Eligible once your papers are ready",
  not_eligible: "Not eligible",
  cannot_determine: "Can't tell yet",
  no_criteria_found: "No criteria found",
};

/** The two-tone verdict: grey sets it up, black is the news. */
/** The headline as one line of text. */
export function headlineText(evaluation: Evaluation): string {
  const { lead, punch } = verdictHeadline(evaluation);
  return `${lead} ${punch}`;
}

export function verdictHeadline(evaluation: Evaluation): { lead: string; punch: string } {
  const { score, verdict, questions, assessments, checklist } = evaluation;
  const exempt = score.exemptionsUsed.length;
  const shortOnPaper = score.shortOnPaper > 0 ||
    assessments.some((item) => item.status === "met_by_exemption" && item.evidence);
  const papers = checklist.filter((item) => item.state !== "have").length;

  if (evaluation.needsLot) return { lead: "This tender has several lots.", punch: "Which one do you want?" };
  switch (verdict) {
    case "no_criteria_found": return { lead: "No rules found.", punch: "Check the PDF yourself." };
    case "not_eligible": return { lead: "Not eligible.", punch: `${plural(score.blockers.length, "rule blocks", "rules block")} this bid.` };
    case "cannot_determine":
      if (score.exemptionsPossible.length) return { lead: shortOnPaper ? "Not eligible on paper." : "Not settled yet.", punch: `${shortOnPaper ? "But " : ""}${plural(score.exemptionsPossible.length, "rule has an exemption", "rules have exemptions")}.` };
      if (questions.length) return { lead: exempt ? `Exempt from ${plural(exempt, "rule")}.` : "Not settled yet.", punch: `${plural(questions.length, "answer")} to go.` };
      return { lead: "We can't be sure.", punch: "Some rules stay unclear." };
    case "eligible_with_gaps":
    case "eligible":
      if (exempt) return { lead: shortOnPaper ? "Not eligible on paper." : "You look eligible.", punch: `You may be exempt from ${plural(exempt, "rule")}.` };
      return { lead: "You look eligible.", punch: papers ? `${plural(papers, "paper")} to get ready.` : "Your papers are ready." };
  }
}

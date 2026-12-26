import { applyAnswer, EMPTY_FACTS } from "./facts";
import { assessRequirement } from "./rules/assess";
import { lastFinancialYears } from "./rules/fiscal-years";
import { formatInr } from "./rules/normalize-inr";
import type { Requirement, Status } from "./schema";

const LAKH = 100_000;
/** Average yearly turnovers to pick from: close together where small firms are, wider apart above. */
export const TURNOVER_STEPS = [5, 10, 15, 20, 25, 30, 38, 50, 65, 80, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 800].map((lakh) => lakh * LAKH);
export const FIRST_STEP = TURNOVER_STEPS.indexOf(38 * LAKH);

/** The one tender rule the home page lets a visitor try. */
export type TurnoverRule = { hash: string; closing: string; requirement: Requirement; needInr: number; years: number };
export type TurnoverResult = { status: Status; lead: string; punch: string; quote: string; page?: number };

/** Runs the same rule engine as a full check on one turnover rule. */
export function checkTurnover({ hash, closing, requirement, needInr, years }: TurnoverRule, averageInr: number, isSmall: boolean): TurnoverResult {
  const turnover = lastFinancialYears(closing, years).map((fy) => ({ fy, amountInr: averageInr, audited: true }));
  const facts = applyAnswer({ ...EMPTY_FACTS, turnover, startupRecognised: false }, "msme", isSmall ? "micro" : "none");
  const { status, exemptionIndex = 0 } = assessRequirement(requirement, facts, { hash, closing, meta: {}, judgements: {} });
  const rule = { status, quote: requirement.quote, page: requirement.pages[0] };
  const short = `${formatInr(needInr - averageInr)} short`;

  if (status === "met") return { ...rule, lead: "You have enough.", punch: "This rule is met." };
  if (status !== "met_by_exemption") return { ...rule, lead: `${short}.`, punch: "This rule blocks you." };
  const { quote, pages } = requirement.exemptions[exemptionIndex];
  return { status, lead: `${short} on paper.`, punch: "But you're exempt.", quote, page: pages[0] };
}

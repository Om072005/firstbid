import type { Evaluation } from "./schema";

const SELLER = String.raw`\b(?:you|your (?:firm|company|business|startup|enterprise))\b[^.?!]{0,60}?`;
const SAYS_EXEMPT = new RegExp(`${SELLER}\\b(?:exempt(?:ed)?|relaxed|waived)\\b`, "i");
const SAYS_NOT_APPLICABLE = /\b(?:does|do)(?:n['’]?t| not) apply to you\b/i;
const SUPPOSED = /\b(?:if|whether|unless|once|may|might|could)\b/i;
const SAYS_ELIGIBLE = new RegExp(`${SELLER}\\b(?:eligible|qualif(?:y|ied)|can bid|allowed to bid)\\b`, "i");
/** "if you are exempt", "you are not exempt", "to check whether you qualify": no yes is being given. */
const NO_YES_GIVEN = /\b(?:if|whether|unless|once|may|might|could|not|cannot|can['’]?t|isn['’]?t|aren['’]?t|to be)\b/i;
const ABOUT_RESULT = /exempt|eligib|qualif|relax|waive|appl(?:y|ies)|can bid/i;
const OPENING = /^\s*(?:yes|no)\b[\s,.:;!–—-]*/i;
const FROM_THE_CHECK = "Your result comes from the rules check on this page, not from chat.";

const ASKS_TO_WIN = /\b(?:will|would|could|can|do) (?:i|we)\b[^.?!]{0,25}\bwin\b|\bchances?\b[^.?!]{0,30}\bwin/i;
/** Nobody can answer "will I win?" from a tender, so code says so and gives what is known. */
export const winReply = (question: string, headline: string): string | undefined =>
  ASKS_TO_WIN.test(question) ? `I can't predict that. It depends on the other bids and how the buyer evaluates them.\n\nWhat the rules check says about bidding at all: ${headline}` : undefined;

/** A model that skipped its lookup sometimes leaves a slot such as "[Insert result here]". */
const EMPTY_SLOT = /\[\s*insert\b[^\]]*\]/i;

/**
 * The last word on a model's chat answer: it can't tell the seller they are exempt or eligible unless the rules check
 * found it, and an answer about eligibility doesn't open with a bare yes or no.
 */
export function decisionGuard({ verdict, assessments }: Pick<Evaluation, "verdict" | "assessments">) {
  const isExempt = assessments.some((item) => item.status === "met_by_exemption");
  const isEligible = verdict === "eligible" || verdict === "eligible_with_gaps";
  let isFirst = true;
  let hasReplaced = false;

  const review = (sentence: string): string => {
    const isWaiver = SAYS_NOT_APPLICABLE.test(sentence) ? !SUPPOSED.test(sentence) : SAYS_EXEMPT.test(sentence) && !NO_YES_GIVEN.test(sentence);
    const isYes = SAYS_ELIGIBLE.test(sentence) && !NO_YES_GIVEN.test(sentence);
    if (!(isWaiver && !isExempt) && !(isYes && !isEligible)) return sentence;
    if (hasReplaced) return "";
    hasReplaced = true;
    return FROM_THE_CHECK;
  };

  return (line: string): string => {
    if (EMPTY_SLOT.test(line)) return `${FROM_THE_CHECK}${line.endsWith("\n") ? "\n" : ""}`;
    const opened = isFirst && ABOUT_RESULT.test(line) ? line.replace(OPENING, "").replace(/^[a-z]/, (letter) => letter.toUpperCase()) : line;
    if (line.trim()) isFirst = false;
    return opened.split(/((?<=[.?!])\s+(?=[A-Z₹“"]))/).map((part, i) => (i % 2 ? part : review(part.trimEnd()) + part.slice(part.trimEnd().length))).join("");
  };
}

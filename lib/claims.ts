import { applyAnswer, isAnswered } from "./facts";
import { describeFact } from "./fact-text";
import type { BusinessFacts, Requirement } from "./schema";

/** Something the seller says about their business in chat. It changes nothing until they add it to their answers. */
export type Claim = { field: "startupRecognised" | "msme"; choices: { value: boolean | string; label: string }[] };

const SELF = String.raw`\b(?:i\s*['’]?\s*a?m|we\s*['’]?\s*a?re|my (?:firm|company|business) is|our (?:firm|company|business) is)\b`;
const NOT = String.raw`(?:not|no longer|isn['’]?t|aren['’]?t|neither|nor)\s+(?:an?\s+|a registered\s+)?`;
const MSE = String.raw`(?:msm?es?\b|micro\b|small (?:enterprise|business|firm))`;
const STARTUP = String.raw`start\s*-?\s*up\b`;
/** Words that make it a question or a supposition rather than a statement. */
const SUPPOSED = /\b(?:if|suppose|assuming|were|whether)\b/i;

const says = (text: string, words: string) => new RegExp(`${SELF}[^.?!;]{0,40}?${words}`, "i").test(text);
const denies = (text: string, words: string) => new RegExp(`${NOT}${words}`, "i").test(text);

const MSME_LABELS: Record<string, string> = { micro: "Micro enterprise, Udyam registered", small: "Small enterprise, Udyam registered", none: "Not a registered micro or small enterprise" };
const msme = (...values: string[]): Claim => ({ field: "msme", choices: values.map((value) => ({ value, label: MSME_LABELS[value] })) });
const startup = (value: boolean): Claim => ({ field: "startupRecognised", choices: [{ value, label: value ? "Startup, recognised by DPIIT" : "Not a recognised startup" }] });

function claimsIn(message: string): Claim[] {
  const statements = message.split(/(?<=[.?!;\n])/).filter((sentence) => !SUPPOSED.test(sentence) && new RegExp(SELF, "i").test(sentence));
  return statements.flatMap((text) => [
    ...(denies(text, STARTUP) ? [startup(false)] : says(text, STARTUP) ? [startup(true)] : []),
    ...(denies(text, MSE) ? [msme("none")] : says(text, String.raw`micro\b`) ? [msme("micro")] : says(text, String.raw`small[ -](?:scale|enterprise|business|firm|unit|company)`) ? [msme("small")] : says(text, MSE) ? [msme("micro", "small")] : []),
  ]);
}

/** Whether the saved answers already say this. */
export function isSaved(claim: Claim, facts: BusinessFacts): boolean {
  if (!isAnswered(facts, claim.field)) return false;
  return claim.choices.some(({ value }) => describeFact(claim.field, facts) === describeFact(claim.field, applyAnswer(facts, claim.field, value)));
}

/** What the seller said that their saved answers don't say. A later message overrides an earlier one. */
export function newClaims(messages: string[], facts: BusinessFacts): Claim[] {
  const latest = new Map(messages.flatMap(claimsIn).map((claim) => [claim.field, claim]));
  return [...latest.values()].filter((claim) => !isSaved(claim, facts));
}

/** Whether a message asks what the claim would decide, rather than about something else in the tender. */
const ASKS_RESULT = /exempt|eligib|relax|qualif|waive|free|allowed|\b(?:can|do|should|must|may) (?:i|we)\b|turnover|experience|\bemd\b|bid security/i;
export const asksForResult = (message: string) => ASKS_RESULT.test(message);

const GROUPS = { startupRecognised: { who: "startup", name: "startups" }, msme: { who: "mse", name: "micro and small enterprises" } } as const;

/** The clauses that grant this group an exemption, each once, with the rules it covers. Only quotes code has located count. */
function clausesFor(who: "startup" | "mse", requirements: Requirement[]) {
  const clauses = new Map<string, { quote: string; pages: number[]; rules: string[] }>();
  // The papers that prove a waived rule are waived with it. Bid security is the one paper that is a rule in itself.
  for (const { summary, exemptions } of requirements.filter(({ rule }) => rule.kind !== "document" || rule.docType === "emd_proof")) {
    for (const item of exemptions.filter((exemption) => exemption.who === who && exemption.citation !== "unverified")) {
      const known = clauses.get(item.quote);
      clauses.set(item.quote, { quote: item.quote, pages: item.pages, rules: [...(known?.rules ?? []), summary.replace(/(?::\s.*|\.)$/, "")] });
    }
  }
  return [...clauses.values()];
}

/**
 * The whole reply when a seller claims something new and asks what it means for them. Code writes it from located clauses:
 * a model asked to quote here was seen inventing the wording.
 */
export function claimReply(claims: Claim[], facts: BusinessFacts, requirements: Requirement[]): string {
  const parts = claims.map((claim) => {
    const { who, name } = GROUPS[claim.field];
    const saved = `Your saved answer: ${isAnswered(facts, claim.field) ? describeFact(claim.field, facts) : "none yet"}.`;
    const isDenial = claim.choices.every(({ value }) => value === false || value === "none");
    if (isDenial) return `You say you're not one of the ${name}. ${saved}`;
    const clauses = clausesFor(who, requirements);
    const said = clauses.length
      ? `What this tender says about ${name}:\n${clauses.map(({ quote, pages, rules }) => `“${quote}”${pages[0] ? ` [p. ${pages[0]}]` : ""}\nIt covers: ${rules.join("; ")}.`).join("\n\n")}`
      : `I found no exemption for ${name} in this tender.`;
    return `${said}\n\n${saved}`;
  });
  return `${parts.join("\n\n")}\n\n${CLAIM_CLOSING}`;
}

/** Added to the model's instructions when a claim comes with a question about something else. */
export const CLAIM_NOTE = "The seller just mentioned something about their business that is not in their saved answers, so code has not checked it. Answer their question, but don't say whether they are eligible or exempt.";

/** Written by code above the buttons. */
export const CLAIM_CLOSING = "I can't decide your result in chat. Add what you told me to your answers and the rules are checked again.";

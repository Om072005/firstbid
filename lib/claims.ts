import { applyAnswer, isAnswered } from "./facts";
import { describeFact } from "./fact-text";
import type { Assessment, BusinessFacts, Requirement, Status } from "./schema";

/** Something the seller says about their business in chat. It changes nothing until they add it to their answers. */
export type Claim = { field: "startupRecognised" | "msme"; choices: { value: boolean | string; label: string }[] };

const STARTUP = String.raw`\b(?:start\s*-?\s*ups?|dpiit)\b`;
const MSE = String.raw`\b(?:msm?es?|smes?|micro|udyam|udyog|nsic|(?:small|medium)[ -](?:scale|sized|enterprises?|business(?:es)?|firms?|units?|compan(?:y|ies)))\b`;
/** "not a startup", "don't have Udyam", "never got DPIIT recognition": a no, then only filler words, then the subject. */
const NO = String.raw`\b(?:not|no|no longer|never|neither|nor|without|isn['’]?t|aren['’]?t|don['’]?t have|do not have|haven['’]?t|hasn['’]?t)\s+(?:(?:an?|any|the|our|yet|got|have|been|received|registered|recogni[sz]ed|certified|as|under|with|for)\s+){0,4}`;
/** The seller is talking about themselves, as a fact rather than a question or a "what if". */
const FIRST_PERSON = /\b(?:i|i['’]?m|we|we['’]?re|my|our|us)\b/i;
const SUPPOSED = /\b(?:if|suppose|assuming|were|whether)\b/i;
const QUESTION = /^\W*(?:am|are|is|do|does|can|could|will|would|should|what|which|how|when|where|why)\b/i;

const has = (text: string, words: string) => new RegExp(words, "i").test(text);

const MSME_LABELS: Record<string, string> = {
  micro: "Micro enterprise, Udyam registered", small: "Small enterprise, Udyam registered", medium: "Medium enterprise, Udyam registered", none: "Not a registered micro or small enterprise",
};
const msme = (...values: string[]): Claim => ({ field: "msme", choices: values.map((value) => ({ value, label: MSME_LABELS[value] })) });
const startup = (value: boolean): Claim => ({ field: "startupRecognised", choices: [{ value, label: value ? "Startup, recognised by DPIIT" : "Not a recognised startup" }] });

function sizeOf(text: string): Claim {
  if (has(text, NO + MSE)) return msme("none");
  if (has(text, String.raw`\bmicro\b`)) return msme("micro");
  if (has(text, String.raw`\bsmall[ -](?!and\b)`)) return msme("small");
  return has(text, String.raw`\bmedium[ -]`) ? msme("medium") : msme("micro", "small");
}

/** What a piece of text says or asks about being a startup or a small enterprise, however it is worded. */
const mentionsIn = (text: string): Claim[] => [
  ...(has(text, STARTUP) ? [startup(!has(text, NO + STARTUP))] : []),
  ...(has(text, MSE) ? [sizeOf(text)] : []),
];

const statementsIn = (message: string) =>
  message.split(/(?<=[.?!;\n])/).filter((sentence) => FIRST_PERSON.test(sentence) && !SUPPOSED.test(sentence) && !QUESTION.test(sentence)).flatMap(mentionsIn);

/** Whether the saved answers already say this. */
export function isSaved(claim: Claim, facts: BusinessFacts): boolean {
  if (!isAnswered(facts, claim.field)) return false;
  return claim.choices.some(({ value }) => describeFact(claim.field, facts) === describeFact(claim.field, applyAnswer(facts, claim.field, value)));
}

/** The last message's mentions, plus earlier statements. A later message overrides an earlier one. */
function claimsIn(messages: string[]): Claim[] {
  const all = [...messages.slice(0, -1).flatMap(statementsIn), ...mentionsIn(messages.at(-1) ?? "")];
  return [...new Map(all.map((claim) => [claim.field, claim])).values()];
}

/** What the seller brought up that their saved answers don't say. */
export const newClaims = (messages: string[], facts: BusinessFacts): Claim[] => claimsIn(messages).filter((claim) => !isSaved(claim, facts));

const ASKS_OUTCOME = /exempt|eligib|relax|qualif|waive|\bfree\b|allowed|appl(?:y|ies)|\bskip|\bcan (?:i|we)\b|\bbid(?:ding)? (?:for|on|in)\b/i;
/** Broader words that count only next to a mention of startups or small enterprises. */
const ASKS_RESULT = /turnover|experience|\bemd\b|bid security|deposit|\b(?:do|should|must|may|need) (?:i|we|to)\b|\bright\s*\?|\bcount/i;
const ASKS_PAPERS = /certificate|document|\bpapers?\b|upload|proof/i;

/** The groups to answer about in code: any eligibility question that touches being a startup or a small enterprise. */
export function claimsToAnswer(messages: string[], facts: BusinessFacts): Claim[] {
  const last = messages.at(-1) ?? "";
  const isMentioned = mentionsIn(last).length > 0;
  if (ASKS_OUTCOME.test(last)) return isMentioned ? claimsIn(messages) : newClaims(messages, facts);
  return isMentioned && ASKS_RESULT.test(last) && !ASKS_PAPERS.test(last) ? claimsIn(messages) : [];
}

const GROUPS = { startupRecognised: { who: "startup", name: "startups" }, msme: { who: "mse", name: "micro and small enterprises" } } as const;

type Clause = { quote: string; pages: number[]; rules: Requirement[] };

/** The clauses that grant this group an exemption, each once, with the rules it covers. Only quotes code has located count. */
function clausesFor(who: "startup" | "mse", requirements: Requirement[]): Clause[] {
  const clauses = new Map<string, Clause>();
  // The papers that prove a waived rule are waived with it. Bid security is the one paper that is a rule in itself.
  for (const requirement of requirements.filter(({ rule }) => rule.kind !== "document" || rule.docType === "emd_proof")) {
    for (const item of requirement.exemptions.filter((exemption) => exemption.who === who && exemption.citation !== "unverified")) {
      clauses.set(item.quote, { quote: item.quote, pages: item.pages, rules: [...(clauses.get(item.quote)?.rules ?? []), requirement] });
    }
  }
  return [...clauses.values()];
}

const nameOf = ({ summary }: Requirement) => summary.replace(/(?::\s.*|\.)$/, "");
const RESULT_WORDS: Record<Status, string> = { met_by_exemption: "exempt", met: "met", not_met: "not met", missing_info: "not settled yet", unclear: "unclear", not_applicable: "not needed" };

/**
 * The whole reply when a seller's question turns on being a startup or a small enterprise. Code writes it from located
 * clauses and its own results: a model asked to do this was seen inventing the wording, and saying yes to an unchecked claim.
 */
export function claimReply(claims: Claim[], facts: BusinessFacts, requirements: Requirement[], assessments: Assessment[]): string {
  const parts = claims.map((claim) => {
    const { who, name } = GROUPS[claim.field];
    const saved = `Your saved answer: ${isAnswered(facts, claim.field) ? describeFact(claim.field, facts) : "none yet"}.`;
    const isDenial = claim.choices.every(({ value }) => value === false || value === "none" || value === "medium");
    if (isDenial) return `The exemptions for ${name} count only if you are one. ${saved}`;
    const clauses = clausesFor(who, requirements);
    const said = clauses.length
      ? `What this tender says about ${name}:\n${clauses.map(({ quote, pages, rules }) => `“${quote}”${pages[0] ? ` [p. ${pages[0]}]` : ""}\nIt covers: ${rules.map(nameOf).join("; ")}.`).join("\n\n")}`
      : `I found no exemption for ${name} in this tender.`;
    const covered = [...new Set(clauses.flatMap(({ rules }) => rules))];
    const results = covered.map((rule) => `${nameOf(rule)}: ${RESULT_WORDS[assessments.find((item) => item.requirementId === rule.id)?.status ?? "missing_info"]}`);
    return `${said}\n\n${saved}${isSaved(claim, facts) && results.length ? ` The rules check used it:\n${results.join("\n")}` : ""}`;
  });
  return `${parts.join("\n\n")}${claims.every((claim) => isSaved(claim, facts)) ? "" : `\n\n${CLAIM_CLOSING}`}`;
}

/** Added to the model's instructions when a claim comes with a question about something else. */
export const CLAIM_NOTE = "The seller just mentioned something about their business that is not in their saved answers, so code has not checked it. Answer their question, but don't say whether they are eligible or exempt.";

/** Written by code above the buttons. */
export const CLAIM_CLOSING = "I can't decide your result in chat. Add it to your answers below if it's true, and the rules are checked again.";

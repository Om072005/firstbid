import { booleanSource, customField, isUnknown, readBoolean } from "@/lib/facts";
import type { BooleanField, BusinessFacts, Judgements, Requirement, Rule, Status, TenderMeta } from "@/lib/schema";
import { lastFinancialYears } from "./fiscal-years";
import { formatInr } from "./normalize-inr";

/** Compares one rule with the facts. Every number and date comparison in the product happens here. */

export const SIMILARITY_THRESHOLD = 0.7;

export type RuleResult = {
  status: Status;
  reason: string;
  evidence?: string;
  fix?: string;
  needs: string[];
  decidedBy: "code" | "model" | "user";
  confidence: number;
};

export type EvalContext = {
  hash: string;
  meta: Pick<TenderMeta, "estimatedValueInr">;
  /** Bid closing time, or now when the tender gives none. */
  closing: string;
  judgements: Judgements;
};

type Partial_ = Partial<RuleResult> & Pick<RuleResult, "status" | "reason">;
const result = (value: Partial_): RuleResult => ({ needs: [], decidedBy: "code", confidence: 1, ...value });

const TIPS: Record<string, string> = {
  turnover: "Your audited balance sheet or a CA certificate shows this.",
  netWorthInr: "Your CA can certify net worth from the latest balance sheet.",
  experienceYears: "Count from your first completed work order.",
  pastWorks: "Look for completion certificates or work orders with values.",
  incorporatedOn: "It is on your incorporation or registration certificate.",
};

function ask(facts: BusinessFacts, field: string, what: string): RuleResult {
  if (isUnknown(facts, field)) {
    return result({ status: "unclear", reason: `You weren't sure about ${what}.`, fix: TIPS[field] ?? "Find this out before you bid.", confidence: 0.5 });
  }
  return result({ status: "missing_info", reason: `Depends on ${what}.`, needs: [field] });
}

export function evaluateRule(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext, rule: Rule = requirement.rule): RuleResult {
  switch (rule.kind) {
    case "min_amount": return minAmount(rule, facts, ctx, requirement);
    case "similar_works": return similarWorks(rule, facts, ctx, requirement);
    case "min_years_in_business": return yearsInBusiness(rule.years, facts, ctx);
    case "min_years_experience": return yearsOfExperience(rule.years, facts);
    case "boolean": return yesNo(rule.field, rule.expected, facts);
    case "one_of": return oneOf(rule, facts);
    case "document": return documentHeld(rule, facts, ctx);
    case "freeform": return userDecides(requirement, facts, ctx);
  }
}

type Of<K extends Rule["kind"]> = Extract<Rule, { kind: K }>;

/** The rupee threshold, computed from the estimate when the tender gives a percentage. */
export function threshold(part: { amountInr?: number; minInr?: number; pctOfEstimate?: number }, estimate?: number): number | undefined {
  const fixed = part.amountInr ?? part.minInr;
  if (fixed !== undefined) return fixed;
  if (part.pctOfEstimate !== undefined && estimate !== undefined) return Math.round((part.pctOfEstimate / 100) * estimate);
  return undefined;
}

function minAmount(rule: Of<"min_amount">, facts: BusinessFacts, ctx: EvalContext, requirement: Requirement): RuleResult {
  const need = threshold(rule, ctx.meta.estimatedValueInr);
  if (need === undefined) return userDecides(requirement, facts, ctx);

  if (rule.field === "net_worth") {
    if (facts.netWorthInr === undefined) return ask(facts, "netWorthInr", "your net worth");
    return compare(facts.netWorthInr, need, "net worth");
  }

  const years = lastFinancialYears(ctx.closing, rule.years);
  const known = new Map((facts.turnover ?? []).map((year) => [year.fy, year]));
  const missing = years.filter((fy) => !known.has(fy));
  if (missing.length) return ask(facts, "turnover", `your turnover for ${missing.join(", ")}`);

  const rows = years.map((fy) => known.get(fy)!);
  const active = rule.averageSinceIncorporation ? rows.filter((row) => !row.notStarted) : rows;
  const amounts = active.map((row) => (row.notStarted ? 0 : row.amountInr));
  const sum = amounts.reduce((total, amount) => total + amount, 0);
  const span = `${years[0]}${years.length > 1 ? ` to ${years.at(-1)}` : ""}`;
  const unaudited = active.filter((row) => !row.audited).map((row) => row.fy);
  const evidence = unaudited.length ? `Assumes the unaudited figure for ${unaudited.join(", ")} holds.` : undefined;

  switch (rule.aggregate) {
    case "average": {
      const average = amounts.length ? sum / amounts.length : 0;
      return { ...compare(average, need, `average turnover over ${span}`), evidence };
    }
    case "sum": return { ...compare(sum, need, `total turnover over ${span}`), evidence };
    case "each": return { ...compare(amounts.length ? Math.min(...amounts) : 0, need, `turnover in every year of ${span}`), evidence };
    case "best_of": return { ...compare(Math.max(0, ...amounts), need, `turnover in any one year of ${span}`), evidence };
  }
}

function compare(have: number, need: number, what: string): RuleResult {
  const met = have >= need;
  return result({
    status: met ? "met" : "not_met",
    reason: `You need ${formatInr(need)} ${what}; you have ${formatInr(have)}.`,
    fix: met ? undefined : `You are ${formatInr(need - have)} short. Look for a smaller tender or an exemption.`,
  });
}

function similarWorks(rule: Of<"similar_works">, facts: BusinessFacts, ctx: EvalContext, requirement: Requirement): RuleResult {
  const options = rule.options.map((option) => ({
    count: option.count,
    min: threshold(option, ctx.meta.estimatedValueInr) ?? (option.pctOfEstimate === undefined ? 0 : undefined),
  }));
  if (options.some((option) => option.min === undefined)) return userDecides(requirement, facts, ctx);
  if (!facts.pastWorks) return ask(facts, "pastWorks", "similar work you've completed");

  const from = windowStart(ctx.closing, rule.withinYears);
  const recent = facts.pastWorks.filter((work) => {
    const done = new Date(work.completedOn).getTime();
    return done >= from && done <= new Date(ctx.closing).getTime();
  });
  const judged = recent.map((work) => ({ work, judgement: ctx.judgements[judgementKey(rule.similarDefinition, work.title)] }));
  const similar = judged.filter(({ judgement }) => !judgement || (judgement.similar && judgement.confidence >= SIMILARITY_THRESHOLD));
  const unsure = judged.filter(({ judgement }) => judgement && judgement.confidence < SIMILARITY_THRESHOLD);
  const usedModel = judged.some(({ judgement }) => judgement);

  const describe = (option: { count: number; min?: number }) =>
    `${option.count} work${option.count > 1 ? "s" : ""}${option.min ? ` of at least ${formatInr(option.min)}${option.count > 1 ? " each" : ""}` : ""}`;
  const passes = (works: typeof judged) => options.find((option) => works.filter(({ work }) => work.valueInr >= option.min!).length >= option.count);

  const base = { decidedBy: usedModel ? ("model" as const) : ("code" as const), confidence: usedModel ? SIMILARITY_THRESHOLD : 1 };
  const match = passes(similar);
  if (match) return result({ ...base, status: "met", reason: `You have ${describe(match)} in the last ${rule.withinYears} years.` });
  if (passes([...similar, ...unsure])) {
    return result({ ...base, status: "unclear", confidence: 0.5, reason: `"${unsure[0].work.title}" may not count as similar work.`, fix: "Ask the buyer whether it qualifies before you bid." });
  }
  return result({
    ...base,
    status: "not_met",
    reason: `You need ${options.map(describe).join(", or ")} in the last ${rule.withinYears} years; you listed ${similar.length || "none"} that count${similar.length === 1 ? "s" : ""}.`,
    fix: "Add any other completed work, or look for an exemption.",
  });
}

export const judgementKey = (definition: string | undefined, title: string) =>
  `${hashText(definition ?? "")}:${hashText(title.trim().toLowerCase())}`;

function hashText(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

/** Start of the earliest financial year that still counts. */
function windowStart(closing: string, years: number): number {
  const first = lastFinancialYears(closing, years)[0];
  return new Date(`${first.slice(0, 4)}-04-01T00:00:00+05:30`).getTime();
}

function yearsInBusiness(years: number, facts: BusinessFacts, ctx: EvalContext): RuleResult {
  if (!facts.incorporatedOn) return ask(facts, "incorporatedOn", "when your business started");
  const started = new Date(facts.incorporatedOn);
  const due = new Date(started);
  due.setUTCFullYear(due.getUTCFullYear() + years);
  const met = due.getTime() <= new Date(ctx.closing).getTime();
  const age = Math.max(0, (new Date(ctx.closing).getTime() - started.getTime()) / (365.25 * 86_400_000));
  return result({
    status: met ? "met" : "not_met",
    reason: `You need ${years} years in business; you'll have ${age.toFixed(1)} when bidding closes.`,
    fix: met ? undefined : "Look for an exemption or a tender with a lower age limit.",
  });
}

function yearsOfExperience(years: number, facts: BusinessFacts): RuleResult {
  if (facts.experienceYears === undefined) return ask(facts, "experienceYears", "your years of similar experience");
  const met = facts.experienceYears >= years;
  return result({
    status: met ? "met" : "not_met",
    reason: `You need ${years} years of similar experience; you have ${facts.experienceYears}.`,
    fix: met ? undefined : "Look for an exemption or a tender that asks for less experience.",
  });
}

const BOOLEAN_TEXT: Record<BooleanField, { yes: string; no: string; what: string; fix: string }> = {
  gstRegistered: { yes: "You have GST registration.", no: "You don't have GST registration.", what: "your GST registration", fix: "Register for GST at gst.gov.in." },
  panAvailable: { yes: "You have a PAN.", no: "You don't have a PAN.", what: "your PAN", fix: "Apply for a business PAN." },
  udyamRegistered: { yes: "You have Udyam registration.", no: "You don't have Udyam registration.", what: "your Udyam registration", fix: "Register free at udyamregistration.gov.in if your business qualifies." },
  isMse: { yes: "You are a micro or small enterprise.", no: "You aren't a registered micro or small enterprise.", what: "whether you are a micro or small enterprise", fix: "Register free at udyamregistration.gov.in if your business qualifies as micro or small." },
  startupRecognised: { yes: "You are a DPIIT-recognised startup.", no: "You aren't a DPIIT-recognised startup.", what: "your startup recognition", fix: "Apply for DPIIT recognition at startupindia.gov.in." },
  notBlacklisted: { yes: "You haven't been blacklisted.", no: "You have been blacklisted.", what: "any past blacklisting", fix: "Ask the issuing authority whether your debarment still applies." },
  noPendingLitigation: { yes: "You have no pending litigation.", no: "You have pending litigation.", what: "any pending litigation", fix: "Ask the issuing authority how to disclose it." },
  notInsolvent: { yes: "You aren't in liquidation or insolvency.", no: "You are in liquidation or insolvency.", what: "any insolvency proceedings", fix: "Ask the issuing authority before you bid." },
  isJointVenture: { yes: "You are bidding as a joint venture.", no: "You are bidding on your own.", what: "whether you bid as a joint venture", fix: "Bid as a single business instead." },
  registeredInIndia: { yes: "Your business is registered in India.", no: "Your business isn't registered in India.", what: "where your business is registered", fix: "Only businesses registered in India can bid." },
};

function yesNo(field: BooleanField, expected: boolean, facts: BusinessFacts): RuleResult {
  const text = BOOLEAN_TEXT[field];
  const value = readBoolean(facts, field);
  if (value === undefined) return ask(facts, booleanSource(field), text.what);
  const met = value === expected;
  return result({ status: met ? "met" : "not_met", reason: value ? text.yes : text.no, fix: met ? undefined : text.fix });
}

const ROLE_LABELS: Record<string, string> = {
  oem: "manufacturer (OEM)", authorised_dealer: "authorised dealer", reseller: "reseller", service_provider: "service provider",
  proprietorship: "proprietorship", partnership: "partnership", llp: "LLP", pvt_ltd: "private limited company",
  public_ltd: "public limited company", other: "other entity",
};
export const roleLabel = (value: string) => ROLE_LABELS[value] ?? value;

function oneOf(rule: Of<"one_of">, facts: BusinessFacts): RuleResult {
  const value = facts[rule.field];
  if (!value) return ask(facts, rule.field, rule.field === "supplierRole" ? "how you supply this" : "your type of business");
  const met = rule.allowed.includes(value);
  return result({
    status: met ? "met" : "not_met",
    reason: `Open to: ${rule.allowed.map(roleLabel).join(", ")}. You are a ${roleLabel(value)}.`,
    fix: met ? undefined : rule.field === "supplierRole" ? "Get an authorisation letter from the manufacturer." : "This tender is not open to your type of business.",
  });
}

function documentHeld(rule: Of<"document">, facts: BusinessFacts, ctx: EvalContext): RuleResult {
  const doc = facts.documents?.find((item) => item.type === rule.docType);
  if (!doc) return result({ status: "missing_info", reason: "Tick this on the checklist once you have it." });
  if (!doc.have) return result({ status: "not_met", reason: "You don't have this document yet.", fix: "Get it before bidding closes." });
  const closing = new Date(ctx.closing);
  if (doc.validUntil && new Date(doc.validUntil) < closing) {
    return result({ status: "not_met", reason: `Your copy expires on ${doc.validUntil}, before bidding closes.`, fix: "Renew it before you bid." });
  }
  if (rule.maxAgeMonths && doc.issuedOn) {
    const oldest = new Date(closing);
    oldest.setUTCMonth(oldest.getUTCMonth() - rule.maxAgeMonths);
    if (new Date(doc.issuedOn) < oldest) {
      return result({ status: "not_met", reason: `Your copy is older than ${rule.maxAgeMonths} months.`, fix: "Get a fresh one." });
    }
  }
  return result({ status: "met", reason: "You have this document." });
}

/** Rules code cannot measure: the user answers, and the row says so. */
function userDecides(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext): RuleResult {
  const field = customField(ctx.hash, requirement.id);
  const answer = facts.custom?.[field];
  if (answer === undefined) return ask(facts, field, "a detail only you can confirm");
  return result({
    status: answer ? "met" : "not_met",
    decidedBy: "user",
    confidence: 0.8,
    reason: answer ? "You said you meet this." : "You said you don't meet this.",
    fix: answer ? undefined : "Read the clause and ask the buyer if there is another way to qualify.",
  });
}

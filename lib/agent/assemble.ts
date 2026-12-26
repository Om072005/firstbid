import { locateQuote } from "@/lib/pdf/locate-quote";
import type { Inspection } from "@/lib/pdf/inspect";
import type { BooleanField, Exemption, Requirement, Rule, TenderMeta, Warning } from "@/lib/schema";
import { closingTime } from "@/lib/rules/deadlines";
import { parseTenderDate } from "@/lib/rules/dates";
import { formatInr, parseInr } from "@/lib/rules/normalize-inr";
import { applyGemFields, grantEmdWaiver, grantGemFields, readGemFields } from "./gem-fields";
import { toRule, type RawExtraction, type RawRequirement } from "./raw-schema";

/** Stage 4: everything between the model's raw reply and rules the verdict can use. All code. */

const POINTER = /\bas (?:mentioned|specified|given|detailed|defined|indicated) in\b|\bas per (?:the )?(?:annexure|schedule|clause|section|appendix)\b|\b(?:see|refer(?: to)?) (?:the )?(?:annexure|schedule|clause|section|appendix)\b/i;

type Pages = Pick<Inspection, "pageTexts" | "scannedPages">;

export function toRequirement(raw: RawRequirement, index: number, pages: Pages, lotIds: string[]): Requirement {
  const hint = validPage(raw.page, pages);
  const located = locateQuote(raw.quote, pages.pageTexts, pages.scannedPages, hint);
  const pointsTo = raw.pointsTo?.trim() || (POINTER.test(raw.quote) && raw.rule.kind === "freeform" ? raw.quote.match(POINTER)?.[0] : undefined);
  const typed = toRule(raw.rule, raw.summary);
  const rule = fitsWords(typed, `${raw.quote} ${raw.summary}`) && !isMakersFigure(typed, raw.summary) ? typed : { kind: "freeform" as const, text: raw.summary };
  return {
    id: `R${String(index + 1).padStart(2, "0")}`,
    lotId: lotIds.includes(raw.lot) ? raw.lot : "all",
    category: raw.category, summary: raw.summary, quote: raw.quote,
    pages: located.pages, citation: located.citation, pageHint: hint,
    mandatory: raw.mandatory, standard: raw.standard,
    rule,
    exemptions: applyGemFields(rule, raw.exemptions.map((item) => toExemption(item, pages)), readGemFields(pages.pageTexts)),
    ...(pointsTo ? { pointsTo } : contradictsItself(rule) ? { pointsTo: "the table of similar works and their values" } : {}),
  };
}

/** Words a yes/no rule's text has to contain, so a stray clause can't pass as, say, a blacklisting rule. */
const FIELD_WORDS: Partial<Record<BooleanField, RegExp>> = {
  registeredInIndia: /india|registered|incorporated/i, notBlacklisted: /black\s*-?list|debar|banned|suspend/i, notInsolvent: /liquidat|insolv|bankrupt|receiver|winding/i, noPendingLitigation: /litigat|legal|court|dispute|arbitrat/i,
  isJointVenture: /joint|consorti/i, gstRegistered: /gst|goods and services tax/i, panAvailable: /\bpan\b|permanent account/i, isMse: /micro|small|\bmsm?es?\b/i, udyamRegistered: /ud+yam|udyog|\bmsm?es?\b|micro/i, startupRecognised: /start\s*-?up/i,
};
function fitsWords(rule: Rule, text: string): boolean {
  // Having an office in the buyer's state decides the bid. Filed as a paper, it would pass for routine.
  if (rule.kind === "document") return !(rule.docType === "office_proof" && /\b(?:located|situated|presence)\b/i.test(text));
  // "50% of bid quantity" is a share of units supplied, not of the estimated value.
  if (rule.kind === "similar_works") return !(/bid quantity/i.test(text) && rule.options.some((option) => option.pctOfEstimate !== undefined));
  return rule.kind !== "boolean" || (FIELD_WORDS[rule.field]?.test(text) ?? true);
}

/** The manufacturer's turnover or years can't be checked against the bidder's own, so they become a question. */
const isMakersFigure = (rule: Rule, summary: string) =>
  ["min_amount", "min_years_experience", "min_years_in_business"].includes(rule.kind) && /\boem\b|manufacturer/i.test(summary) && !/\bbidder\b/i.test(summary);

/** "3 works of ₹30 lakh, or 1 of ₹30 lakh" can't be right: more works always means a lower value each. */
export function contradictsItself(rule: Rule): boolean {
  if (rule.kind !== "similar_works") return false;
  const options = [...rule.options].sort((a, b) => b.count - a.count);
  return options.some((option, i) => i > 0 && (option.minInr === undefined) === (options[i - 1].minInr === undefined) && sizeOf(option) <= sizeOf(options[i - 1]));
}

function toExemption(raw: RawRequirement["exemptions"][number], pages: Pages): Exemption {
  const located = locateQuote(raw.quote, pages.pageTexts, pages.scannedPages, validPage(raw.page, pages));
  const relaxedTo = raw.effect === "relaxed" && raw.relaxedTo ? toRule(raw.relaxedTo, "") : undefined;
  return {
    who: raw.who, effect: raw.effect, quote: raw.quote, pages: located.pages, citation: located.citation,
    ...(relaxedTo ? { relaxedTo } : {}),
    ...(raw.excludedRoles?.length ? { excludedRoles: raw.excludedRoles } : {}),
    ...(raw.who === "mse" ? { proofDoc: "udyam_certificate" as const } : raw.who === "startup" ? { proofDoc: "startup_certificate" as const } : {}),
  };
}

const validPage = (page: number | undefined, { pageTexts }: Pages) =>
  page !== undefined && page >= 1 && page <= pageTexts.length ? Math.round(page) : undefined;

/** Models sometimes list "MSEs are exempt" or a ranking preference as if it were a condition. Neither is a rule. */
export function isRealRule(raw: RawRequirement): boolean {
  const { kind, field } = raw.rule;
  // GeM prints these notes in every bid: one for bidders from other countries, one for sellers who opt in to invoice discounting.
  if (/land border|\bTReDS\b/i.test(`${raw.summary} ${raw.quote}`)) return false;
  if (!["boolean", "freeform", "one_of"].includes(kind) || field === "isMse") return true;
  if (/\b(exempt(?:ed|ion)?|relax(?:ed|ation)|purchase preference)\b/i.test(raw.summary)) return false;
  return !/traders are excluded|purchase preference|to qualify as a class/i.test(raw.quote);
}

const ANNOUNCES_WORKS = /past experience of similar services (?:is )?required/i;
/** GeM prints "office required in the consignee's State: Yes" and "Name of states: Uttar Pradesh" as two fields of one rule. */
const OFFICE_FIELD = /geographic(?:al)? presence/i;

/** Folds repeats of one rule into a single row, and marks disagreeing numbers as a conflict. */
export function mergeRequirements(requirements: Requirement[], pageTexts: string[] = []): Requirement[] {
  const merged: Requirement[] = [];
  for (const next of requirements) {
    const at = merged.findIndex((item) => item.lotId === next.lotId && sameSubject(item, next));
    if (at < 0) merged.push(next);
    else merged[at] = combine(merged[at], next);
  }
  const fields = readGemFields(pageTexts);
  // GeM's "Past Experience of Similar Services required: Yes" only announces the works rule printed further on.
  const rules = merged.some((item) => item.rule.kind === "similar_works") ? merged.filter((item) => !(item.rule.kind === "freeform" && ANNOUNCES_WORKS.test(`${item.quote} ${item.summary}`))) : merged;
  const granted = (item: Requirement) => {
    const printed = applyGemFields(item.rule, item.exemptions, fields);
    return grantEmdWaiver(item.rule, isOem(item) ? printed : grantGemFields(item.rule, printed, fields), pageTexts);
  };
  return spreadExemptions(rules).map((item, i) => ({ ...item, exemptions: granted(item), id: `R${String(i + 1).padStart(2, "0")}` }));
}

/** Rules a waiver covers when its own words name a whole group, such as "Experience Criteria". */
const NAMED_GROUPS: { words: RegExp; covers: (rule: Rule) => boolean }[] = [
  { words: /experience criteria/i, covers: (rule) => rule.kind === "min_years_experience" || rule.kind === "similar_works" },
  { words: /bidder turnover/i, covers: (rule) => rule.kind === "min_amount" && rule.field === "turnover" },
];

/** Models tend to attach such a waiver to one rule of the group. The tender's wording covers them all. */
function spreadExemptions(requirements: Requirement[]): Requirement[] {
  const waivers = requirements.flatMap(({ lotId, exemptions }) => exemptions.filter((item) => item.effect === "waived" && item.citation === "verified").map((item) => ({ lotId, item })));
  return requirements.map((requirement) => {
    if (isOem(requirement)) return requirement;
    const missing = waivers
      .filter(({ lotId, item }) => (lotId === "all" || lotId === requirement.lotId) && NAMED_GROUPS.some(({ words, covers }) => words.test(item.quote) && covers(requirement.rule)))
      .map(({ item }) => item)
      .filter((item, i, all) => all.findIndex((other) => other.who === item.who) === i && !requirement.exemptions.some((own) => own.who === item.who));
    return missing.length ? { ...requirement, exemptions: [...requirement.exemptions, ...missing] } : requirement;
  });
}

function sameSubject(a: Requirement, b: Requirement): boolean {
  if (a.rule.kind !== b.rule.kind) return false;
  switch (a.rule.kind) {
    case "min_amount": return a.rule.field === (b.rule as typeof a.rule).field && a.rule.aggregate === (b.rule as typeof a.rule).aggregate && isOem(a) === isOem(b);
    case "min_years_experience":
    case "min_years_in_business": return isOem(a) === isOem(b);
    case "boolean": return a.rule.field === (b.rule as typeof a.rule).field;
    case "one_of": return JSON.stringify(a.rule) === JSON.stringify(b.rule);
    case "document": return a.rule.docType === (b.rule as typeof a.rule).docType && !["other", "undertaking", "quality_certificate"].includes(a.rule.docType);
    case "similar_works": return JSON.stringify(a.rule.options) === JSON.stringify((b.rule as typeof a.rule).options) || areAlternatives(a, b);
    case "freeform": return (OFFICE_FIELD.test(a.quote) && OFFICE_FIELD.test(b.quote)) || plain(a.quote) === plain(b.quote) || plain(a.summary) === plain(b.summary);
  }
}

type Works = Extract<Rule, { kind: "similar_works" }>;
const sizeOf = (option: Works["options"][number]) => option.minInr ?? option.pctOfEstimate ?? 0;

/**
 * "3 works of 40%, or 2 of 50%, or 1 of 80%" sometimes arrives as separate rules, which would demand all of them.
 * Fewer works of a higher value, printed on the same page, are alternatives.
 */
function areAlternatives(a: Requirement, b: Requirement): boolean {
  const [x, y] = [a.rule as Works, b.rule as Works];
  if (x.withinYears !== y.withinYears || !a.pages.some((page) => b.pages.includes(page))) return false;
  // An option without a value isn't an alternative: joining it would let any small job pass.
  if ([...x.options, ...y.options].some((option) => sizeOf(option) <= 0)) return false;
  if ([...x.options, ...y.options].some((option) => (option.minInr === undefined) !== (x.options[0].minInr === undefined))) return false;
  const options = [...x.options, ...y.options].sort((p, q) => q.count - p.count);
  return options.every((option, i) => i === 0 || (option.count < options[i - 1].count && sizeOf(option) > sizeOf(options[i - 1])));
}

function joinAlternatives(a: Requirement, b: Requirement): Requirement {
  const rule: Works = { ...(a.rule as Works), options: [...(a.rule as Works).options, ...(b.rule as Works).options].sort((p, q) => q.count - p.count) };
  const each = rule.options.map((option) => `${option.count} worth ${option.minInr !== undefined ? formatInr(option.minInr) : `${option.pctOfEstimate}% of the estimate`}`);
  return { ...a, rule, summary: `Similar works in the last ${rule.withinYears} years: ${each.join(", or ")}.` };
}

/** The manufacturer's turnover is a different rule from the bidder's. */
const isOem = (item: Requirement) => /\boem\b|manufacturer/i.test(item.summary);
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

function combine(a: Requirement, b: Requirement): Requirement {
  if (a.rule.kind === "similar_works" && areAlternatives(a, b)) return joinAlternatives(a, b);
  // Of the two office fields, keep the one that names the state.
  if (a.rule.kind === "freeform" && OFFICE_FIELD.test(a.quote) && OFFICE_FIELD.test(b.quote)) {
    const named = /name of states/i.test(b.quote) ? b : a;
    return { ...named, pages: [...new Set([...a.pages, ...b.pages])] };
  }
  const [strict, loose] = strictness(b.rule) > strictness(a.rule) ? [b, a] : [a, b];
  // A rupee figure and a share of the estimate can't be ranked, so they always count as a disagreement.
  const differs = strictness(a.rule) !== strictness(b.rule) || isShare(a.rule) !== isShare(b.rule);
  const bothCited = a.citation !== "unverified" && b.citation !== "unverified";
  const primary = bothCited ? strict : a.citation !== "unverified" ? a : b.citation !== "unverified" ? b : strict;
  const exemptions = [...a.exemptions];
  for (const item of b.exemptions) if (!exemptions.some((known) => known.who === item.who && known.effect === item.effect)) exemptions.push(item);
  return {
    ...primary,
    exemptions,
    pages: [...new Set([...primary.pages, ...a.pages, ...b.pages])],
    mandatory: a.mandatory || b.mandatory,
    standard: a.standard && b.standard,
    ...(differs && bothCited ? { conflict: { rule: loose.rule, quote: loose.quote, pages: loose.pages } } : {}),
  };
}

const isShare = (rule: Rule) => rule.kind === "min_amount" && rule.amountInr === undefined;
const strictness = (rule: Rule): number => {
  if (rule.kind === "min_amount") return rule.amountInr ?? rule.pctOfEstimate ?? 0;
  if (rule.kind === "min_years_experience" || rule.kind === "min_years_in_business") return rule.years;
  return 0;
};

export function toMeta(raw: Omit<RawExtraction, "requirements">, inspection: Inspection): TenderMeta {
  const { pageTexts, scannedPages } = inspection;
  const optional = <T>(value: T | undefined, key: string) => (value === undefined || value === "" ? {} : { [key]: value });
  return {
    title: raw.title, kind: raw.kind,
    ...optional(raw.authority, "authority"), ...optional(raw.tenderRef, "tenderRef"),
    ...optional(parseInr(raw.estimatedValue, raw.estimatedValueUnit), "estimatedValueInr"), ...optional(raw.estimatedValue, "estimatedValueRaw"),
    ...optional(parseInr(raw.emd, raw.emdUnit), "emdInr"), ...optional(raw.emd, "emdRaw"),
    lots: raw.lots,
    dates: raw.dates.map((date) => {
      const located = locateQuote(date.raw, pageTexts, scannedPages, date.page);
      return { label: date.label, kind: date.kind, raw: date.raw, ...optional(parseTenderDate(date.raw), "at"), ...optional(located.pages[0] ?? date.page, "page") };
    }),
    referencedAttachments: raw.referencedAttachments,
    pageCount: pageTexts.length,
    pageLabels: inspection.pageLabels,
    languages: inspection.languages,
    scannedPages,
  };
}

export function collectWarnings(meta: TenderMeta, requirements: Requirement[], now: Date): Warning[] {
  const closings = [...new Set(meta.dates.filter((date) => date.kind === "bid_closing" && date.at).map((date) => date.at!))];
  const closing = closingTime(meta);
  const when = (at: string) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const unverified = requirements.filter((item) => item.citation === "unverified").length;
  const unread = meta.dates.filter((date) => !date.at);
  const list: (Warning | false)[] = [
    closing && new Date(closing) < now ? { code: "closed", message: `This tender closed on ${when(closing)}. The check below still shows how it would have gone.` } : false,
    closings.length > 1 && { code: "closing_conflict", message: `The tender prints ${closings.length} closing times. We use the earliest, ${when(closing!)}.` },
    meta.referencedAttachments.length > 0 && {
      code: "attachments",
      message: `This tender refers to files we haven't read: ${meta.referencedAttachments.map((item) => item.name).join(", ")}. They can add rules.`,
      pages: meta.referencedAttachments.flatMap((item) => (item.page ? [item.page] : [])),
    },
    meta.scannedPages.length > 0 && { code: "scanned", message: `${meta.scannedPages.length} page(s) are scans, so quotes there can't be checked against text.`, pages: meta.scannedPages },
    unverified > 0 && { code: "unverified", message: `${unverified} rule(s) couldn't be matched to a page. They stay out of the verdict until you confirm them.` },
    unread.length > 0 && { code: "dates", message: `We couldn't read these dates: ${unread.map((date) => date.raw).join("; ")}.` },
    requirements.some((item) => item.conflict) && { code: "conflict", message: `The tender gives two different figures for ${requirements.filter((item) => item.conflict).map((item) => item.summary.replace(/\.$/, "")).map((s) => `"${s}"`).join(", ")}. You pass only if you meet both.` },
  ];
  return list.filter((item): item is Warning => Boolean(item));
}

export const describeRule = (rule: Rule): string => {
  if (rule.kind === "min_amount") return `${rule.aggregate} ${rule.field} ${rule.amountInr !== undefined ? formatInr(rule.amountInr) : `${rule.pctOfEstimate}% of estimate`} over ${rule.years} years`;
  if (rule.kind === "similar_works") return rule.options.map((o) => `${o.count} × ${o.minInr !== undefined ? formatInr(o.minInr) : `${o.pctOfEstimate ?? 0}% of estimate`}`).join(" or ");
  return rule.kind;
};

import { locateQuote } from "@/lib/pdf/locate-quote";
import type { Inspection } from "@/lib/pdf/inspect";
import type { Exemption, Requirement, Rule, TenderMeta, Warning } from "@/lib/schema";
import { closingTime } from "@/lib/rules/deadlines";
import { parseTenderDate } from "@/lib/rules/dates";
import { formatInr, parseInr } from "@/lib/rules/normalize-inr";
import { toRule, type RawExtraction, type RawRequirement } from "./raw-schema";

/** Stage 4: everything between the model's raw reply and rules the verdict can use. All code. */

const POINTER = /\bas (?:mentioned|specified|given|detailed|defined|indicated) in\b|\bas per (?:the )?(?:annexure|schedule|clause|section|appendix)\b|\b(?:see|refer(?: to)?) (?:the )?(?:annexure|schedule|clause|section|appendix)\b/i;

type Pages = Pick<Inspection, "pageTexts" | "scannedPages">;

export function toRequirement(raw: RawRequirement, index: number, pages: Pages, lotIds: string[]): Requirement {
  const hint = validPage(raw.page, pages);
  const located = locateQuote(raw.quote, pages.pageTexts, pages.scannedPages, hint);
  const pointsTo = raw.pointsTo?.trim() || (POINTER.test(raw.quote) && raw.rule.kind === "freeform" ? raw.quote.match(POINTER)?.[0] : undefined);
  return {
    id: `R${String(index + 1).padStart(2, "0")}`,
    lotId: lotIds.includes(raw.lot) ? raw.lot : "all",
    category: raw.category, summary: raw.summary, quote: raw.quote,
    pages: located.pages, citation: located.citation, pageHint: hint,
    mandatory: raw.mandatory, standard: raw.standard,
    rule: toRule(raw.rule, raw.summary),
    exemptions: raw.exemptions.map((item) => toExemption(item, pages)),
    ...(pointsTo ? { pointsTo } : {}),
  };
}

function toExemption(raw: RawRequirement["exemptions"][number], pages: Pages): Exemption {
  const located = locateQuote(raw.quote, pages.pageTexts, pages.scannedPages, validPage(raw.page, pages));
  return {
    who: raw.who, effect: raw.effect, quote: raw.quote, pages: located.pages, citation: located.citation,
    ...(raw.effect === "relaxed" && raw.relaxedTo ? { relaxedTo: toRule(raw.relaxedTo, "") } : {}),
    ...(raw.excludedRoles?.length ? { excludedRoles: raw.excludedRoles } : {}),
    ...(raw.who === "mse" ? { proofDoc: "udyam_certificate" as const } : raw.who === "startup" ? { proofDoc: "startup_certificate" as const } : {}),
  };
}

const validPage = (page: number | undefined, { pageTexts }: Pages) =>
  page !== undefined && page >= 1 && page <= pageTexts.length ? Math.round(page) : undefined;

/** Models sometimes list "MSEs are exempt" as if it were a condition. That is a benefit, never a rule. */
export const isRealRule = (raw: RawRequirement) =>
  !(/\b(exempt(?:ed|ion)?|relax(?:ed|ation)|purchase preference)\b/i.test(raw.summary) && ["boolean", "freeform"].includes(raw.rule.kind));

/** Folds repeats of one rule into a single row, and marks disagreeing numbers as a conflict. */
export function mergeRequirements(requirements: Requirement[]): Requirement[] {
  const merged: Requirement[] = [];
  for (const next of requirements) {
    const at = merged.findIndex((item) => item.lotId === next.lotId && sameSubject(item, next));
    if (at < 0) merged.push(next);
    else merged[at] = combine(merged[at], next);
  }
  return merged.map((item, i) => ({ ...item, id: `R${String(i + 1).padStart(2, "0")}` }));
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
    case "similar_works": return JSON.stringify(a.rule.options) === JSON.stringify((b.rule as typeof a.rule).options);
    case "freeform": return plain(a.quote) === plain(b.quote) || plain(a.summary) === plain(b.summary);
  }
}

/** The manufacturer's turnover is a different rule from the bidder's. */
const isOem = (item: Requirement) => /\boem\b|manufacturer/i.test(item.summary);
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

function combine(a: Requirement, b: Requirement): Requirement {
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

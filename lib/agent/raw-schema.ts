import { z } from "zod";
import { BOOLEAN_FIELDS, CATEGORIES, DATE_KINDS, DocTypeSchema, SUPPLIER_ROLES, type Rule } from "@/lib/schema";
import { parseInr } from "@/lib/rules/normalize-inr";

/** What the model returns: flat, amounts as printed text. `toRule` turns it into a typed rule in code. */

const Unit = z.enum(["rupees", "thousand", "lakh", "crore"]);

export const RawRuleSchema = z.object({
  kind: z.enum([
    "min_amount", "similar_works", "min_years_in_business", "min_years_experience",
    "boolean", "one_of", "document", "freeform",
  ]),
  field: z.enum(["turnover", "net_worth", "supplierRole", "entityType", ...BOOLEAN_FIELDS]).optional(),
  amount: z.string().optional().describe("The number exactly as printed"),
  unit: Unit.optional(),
  pctOfEstimate: z.number().optional(),
  aggregate: z.enum(["average", "each", "best_of", "sum"]).optional(),
  averageSinceIncorporation: z.boolean().optional(),
  years: z.number().optional(),
  options: z.array(z.object({
    count: z.number(),
    amount: z.string().optional(),
    unit: Unit.optional(),
    pctOfEstimate: z.number().optional(),
  })).optional(),
  similarDefinition: z.string().optional(),
  allowed: z.array(z.string()).optional(),
  expected: z.boolean().optional(),
  docType: DocTypeSchema.optional(),
  maxAgeMonths: z.number().optional(),
});
export type RawRule = z.infer<typeof RawRuleSchema>;

export const RawRequirementSchema = z.object({
  category: z.enum(CATEGORIES),
  summary: z.string(),
  quote: z.string(),
  page: z.number().optional(),
  lot: z.string().default("all"),
  mandatory: z.boolean().default(true),
  standard: z.boolean().default(false),
  pointsTo: z.string().optional(),
  rule: RawRuleSchema,
  exemptions: z.array(z.object({
    who: z.enum(["mse", "startup", "other"]),
    effect: z.enum(["waived", "relaxed"]),
    relaxedTo: RawRuleSchema.optional(),
    excludedRoles: z.array(z.enum(SUPPLIER_ROLES)).optional(),
    quote: z.string(),
    page: z.number().optional(),
  })).default([]),
});
export type RawRequirement = z.infer<typeof RawRequirementSchema>;

export const RawExtractionSchema = z.object({
  title: z.string(),
  authority: z.string().optional(),
  tenderRef: z.string().optional(),
  kind: z.enum(["goods", "services", "works", "unknown"]).default("unknown"),
  estimatedValue: z.string().optional(),
  estimatedValueUnit: Unit.optional(),
  emd: z.string().optional(),
  emdUnit: Unit.optional(),
  lots: z.array(z.object({ id: z.string(), title: z.string() })).default([]),
  dates: z.array(z.object({ label: z.string(), kind: z.enum(DATE_KINDS), raw: z.string(), page: z.number().optional() })).default([]),
  referencedAttachments: z.array(z.object({ name: z.string(), page: z.number().optional() })).default([]),
  requirements: z.array(RawRequirementSchema),
});
export type RawExtraction = z.infer<typeof RawExtractionSchema>;

const DEFAULT_YEARS = 3;
const wholeYears = (years: number | undefined, max: number) => Math.min(max, Math.max(1, Math.round(years ?? DEFAULT_YEARS)));

/** A rule missing the one thing that makes it checkable falls back to freeform, never to a guess. */
export function toRule(raw: RawRule, summary: string): Rule {
  const freeform: Rule = { kind: "freeform", text: summary };
  switch (raw.kind) {
    case "min_amount": {
      const amountInr = parseInr(raw.amount, raw.unit);
      const field = raw.field === "net_worth" ? "net_worth" : "turnover";
      if (amountInr === undefined && raw.pctOfEstimate === undefined) return freeform;
      return {
        kind: "min_amount", field, aggregate: raw.aggregate ?? "average", years: wholeYears(raw.years, 10),
        ...(amountInr !== undefined ? { amountInr } : { pctOfEstimate: raw.pctOfEstimate }),
        ...(raw.averageSinceIncorporation ? { averageSinceIncorporation: true } : {}),
      };
    }
    case "similar_works": {
      const options = (raw.options ?? []).filter((option) => option.count >= 1).map((option) => {
        const minInr = parseInr(option.amount, option.unit);
        return { count: Math.round(option.count), ...(minInr !== undefined ? { minInr } : { pctOfEstimate: option.pctOfEstimate }) };
      });
      if (!options.length) return freeform;
      return { kind: "similar_works", options, withinYears: wholeYears(raw.years, 20), similarDefinition: raw.similarDefinition };
    }
    case "min_years_in_business":
    case "min_years_experience":
      return raw.years ? { kind: raw.kind, years: raw.years } : freeform;
    case "boolean": {
      const field = BOOLEAN_FIELDS.find((name) => name === raw.field);
      return field ? { kind: "boolean", field, expected: raw.expected ?? field !== "isJointVenture" } : freeform;
    }
    case "one_of": {
      if ((raw.field !== "supplierRole" && raw.field !== "entityType") || !raw.allowed?.length) return freeform;
      return { kind: "one_of", field: raw.field, allowed: raw.allowed.map((value) => value.toLowerCase().trim().replace(/[\s-]+/g, "_")) };
    }
    case "document": return { kind: "document", docType: raw.docType ?? "other", maxAgeMonths: raw.maxAgeMonths };
    case "freeform": return freeform;
  }
}

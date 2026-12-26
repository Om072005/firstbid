import { z } from "zod";

/** Zod schemas are the single source of truth; the TypeScript types are derived from them. */

export const DOC_TYPES = [
  "udyam_certificate", "startup_certificate", "ca_turnover_certificate", "audited_balance_sheet",
  "itr", "experience_proof", "gst_certificate", "pan_card", "oem_authorisation",
  "incorporation_certificate", "undertaking", "solvency_certificate", "emd_proof",
  "office_proof", "quality_certificate", "local_content_certificate", "other",
] as const;
export const DocTypeSchema = z.enum(DOC_TYPES);
export type DocType = z.infer<typeof DocTypeSchema>;

export const ENTITY_TYPES = ["proprietorship", "partnership", "llp", "pvt_ltd", "public_ltd", "other"] as const;
export const SUPPLIER_ROLES = ["oem", "authorised_dealer", "reseller", "service_provider"] as const;
export const MSME_CATEGORIES = ["micro", "small", "medium"] as const;

export const BOOLEAN_FIELDS = [
  "gstRegistered", "panAvailable", "udyamRegistered", "isMse", "startupRecognised",
  "notBlacklisted", "noPendingLitigation", "notInsolvent", "isJointVenture", "registeredInIndia",
] as const;
export type BooleanField = (typeof BOOLEAN_FIELDS)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/);
const rupees = z.number().finite().min(0).max(1e14);

/* ---------- Business facts: live in the browser, travel only inside a request ---------- */

export const BusinessFactsSchema = z.object({
  entityType: z.enum(ENTITY_TYPES).optional(),
  incorporatedOn: isoDate.optional(),
  gstRegistered: z.boolean().optional(),
  panAvailable: z.boolean().optional(),
  registeredInIndia: z.boolean().optional(),
  isJointVenture: z.boolean().optional(),
  msme: z.object({ udyamRegistered: z.boolean(), category: z.enum(MSME_CATEGORIES).optional() }).optional(),
  startupRecognised: z.boolean().optional(),
  supplierRole: z.enum(SUPPLIER_ROLES).optional(),
  turnover: z.array(z.object({
    fy: z.string().regex(/^\d{4}-\d{2}$/),
    amountInr: rupees,
    audited: z.boolean(),
    /** The business did not exist in this year. */
    notStarted: z.boolean().optional(),
  })).max(12).optional(),
  netWorthInr: z.number().finite().optional(),
  experienceYears: z.number().min(0).max(100).optional(),
  pastWorks: z.array(z.object({
    title: z.string().max(200),
    client: z.string().max(200),
    valueInr: rupees,
    completedOn: isoDate,
    clientType: z.enum(["govt", "psu", "private"]),
  })).max(30).optional(),
  documents: z.array(z.object({
    type: DocTypeSchema,
    have: z.boolean(),
    issuedOn: isoDate.optional(),
    validUntil: isoDate.optional(),
  })).max(40).optional(),
  declarations: z.object({
    notBlacklisted: z.boolean().optional(),
    noPendingLitigation: z.boolean().optional(),
    notInsolvent: z.boolean().optional(),
  }).optional(),
  /** Yes/no answers to rules that only exist in one tender, keyed `custom:<hash8>:<ruleId>`. */
  custom: z.record(z.string().max(80), z.boolean()).optional(),
  /** Unverified rules the user has checked against the PDF, keyed `<hash8>:<ruleId>`. */
  confirmed: z.array(z.string().max(80)).max(200).optional(),
  /** Fields answered with "I don't know". */
  unknown: z.array(z.string().max(80)).max(200).optional(),
  answeredAt: z.record(z.string().max(80), z.string().max(40)).default({}),
});
export type BusinessFacts = z.infer<typeof BusinessFactsSchema>;

/* ---------- Extraction: public tender data, cached by file hash ---------- */

export const RuleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("min_amount"),
    field: z.enum(["turnover", "net_worth"]),
    amountInr: z.number().optional(),
    pctOfEstimate: z.number().optional(),
    aggregate: z.enum(["average", "each", "best_of", "sum"]),
    years: z.number().int().min(1).max(10),
    /** The tender says young firms are averaged only over the years they existed. */
    averageSinceIncorporation: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("similar_works"),
    options: z.array(z.object({
      count: z.number().int().min(1),
      minInr: z.number().optional(),
      pctOfEstimate: z.number().optional(),
    })).min(1),
    withinYears: z.number().int().min(1).max(20),
    similarDefinition: z.string().optional(),
  }),
  z.object({ kind: z.literal("min_years_in_business"), years: z.number() }),
  z.object({ kind: z.literal("min_years_experience"), years: z.number() }),
  z.object({ kind: z.literal("boolean"), field: z.enum(BOOLEAN_FIELDS), expected: z.boolean() }),
  z.object({ kind: z.literal("one_of"), field: z.enum(["supplierRole", "entityType"]), allowed: z.array(z.string()).min(1) }),
  z.object({ kind: z.literal("document"), docType: DocTypeSchema, maxAgeMonths: z.number().optional() }),
  z.object({ kind: z.literal("freeform"), text: z.string() }),
]);
export type Rule = z.infer<typeof RuleSchema>;

export const CATEGORIES = [
  "turnover", "experience", "financial", "registration", "certification", "supplier_role",
  "technical_capacity", "declaration", "emd", "local_content", "other",
] as const;

const CitationSchema = z.enum(["verified", "scanned", "unverified"]);
export type Citation = z.infer<typeof CitationSchema>;

export const ExemptionSchema = z.object({
  who: z.enum(["mse", "startup", "other"]),
  effect: z.enum(["waived", "relaxed"]),
  relaxedTo: RuleSchema.optional(),
  proofDoc: DocTypeSchema.optional(),
  /** Supplier roles the tender shuts out of this exemption, e.g. traders. */
  excludedRoles: z.array(z.enum(SUPPLIER_ROLES)).optional(),
  quote: z.string(),
  pages: z.array(z.number()),
  citation: CitationSchema,
});
export type Exemption = z.infer<typeof ExemptionSchema>;

export const RequirementSchema = z.object({
  id: z.string(),
  lotId: z.string(),
  category: z.enum(CATEGORIES),
  summary: z.string(),
  quote: z.string(),
  pages: z.array(z.number()),
  pageHint: z.number().optional(),
  citation: CitationSchema,
  mandatory: z.boolean(),
  standard: z.boolean(),
  rule: RuleSchema,
  exemptions: z.array(ExemptionSchema),
  /** A looser version of the same rule found elsewhere in the tender. */
  conflict: z.object({ rule: RuleSchema, quote: z.string(), pages: z.array(z.number()) }).optional(),
  /** Text of a pointer such as "as per Annexure-III". */
  pointsTo: z.string().optional(),
  resolvedFrom: z.object({ reference: z.string(), quote: z.string(), pages: z.array(z.number()) }).optional(),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const DATE_KINDS = ["bid_closing", "bid_opening", "pre_bid", "published", "other"] as const;

export const TenderMetaSchema = z.object({
  title: z.string(),
  authority: z.string().optional(),
  tenderRef: z.string().optional(),
  kind: z.enum(["goods", "services", "works", "unknown"]),
  estimatedValueInr: z.number().optional(),
  estimatedValueRaw: z.string().optional(),
  emdInr: z.number().optional(),
  emdRaw: z.string().optional(),
  lots: z.array(z.object({ id: z.string(), title: z.string() })),
  dates: z.array(z.object({
    label: z.string(),
    kind: z.enum(DATE_KINDS),
    at: z.string().optional(),
    raw: z.string(),
    page: z.number().optional(),
  })),
  referencedAttachments: z.array(z.object({ name: z.string(), page: z.number().optional() })),
  pageCount: z.number(),
  pageLabels: z.record(z.string(), z.string()).optional(),
  languages: z.array(z.enum(["en", "hi", "other"])),
  scannedPages: z.array(z.number()),
});
export type TenderMeta = z.infer<typeof TenderMetaSchema>;

export const TraceStepSchema = z.object({
  id: z.string(),
  tool: z.string(),
  decidedBy: z.enum(["code", "agent"]),
  why: z.string().optional(),
  input: z.string(),
  output: z.string(),
  status: z.enum(["ok", "retried", "failed", "skipped"]),
  ms: z.number(),
  tokens: z.number().optional(),
});
export type TraceStep = z.infer<typeof TraceStepSchema>;

export const WarningSchema = z.object({ code: z.string(), message: z.string(), pages: z.array(z.number()).optional() });
export type Warning = z.infer<typeof WarningSchema>;

export const ExtractionSchema = z.object({
  fileHash: z.string().regex(/^[a-f0-9]{64}$/),
  promptVersion: z.string(),
  model: z.string(),
  createdAt: z.string(),
  meta: TenderMetaSchema,
  requirements: z.array(RequirementSchema).max(200),
  warnings: z.array(WarningSchema),
  trace: z.array(TraceStepSchema),
  /** Question wording the agent wrote for this tender, by fact field. */
  wording: z.record(z.string(), z.object({ prompt: z.string(), why: z.string() })),
  partial: z.boolean(),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/* ---------- Evaluation: depends on the business, exists only in the browser ---------- */

export type Status = "met" | "met_by_exemption" | "not_met" | "missing_info" | "unclear" | "not_applicable";

export type Assessment = {
  requirementId: string;
  status: Status;
  decidedBy: "code" | "model" | "user";
  reason: string;
  evidence?: string;
  confidence: number;
  fix?: string;
  /** Fact fields that could still change this result, most useful first. */
  needs: string[];
  /** Falls short today, but an exemption the user has not answered yet would cover it. */
  exemptionPending?: boolean;
  exemptionIndex?: number;
  /** One of the rules the "deciding rules" total is made of. Fixed for a tender, whatever the answers. */
  deciding: boolean;
  /** Whether this row takes part in the verdict: every deciding rule, plus a routine declaration that fails. */
  counts: boolean;
};

export type InputType = "turnover_years" | "inr" | "boolean" | "date" | "choice" | "number" | "works";

export type Question = {
  id: string;
  field: string;
  prompt: string;
  why: string;
  inputType: InputType;
  choices?: { value: string; label: string }[];
  years?: string[];
  unlocks: string[];
  quote: string;
  pages: number[];
};

export type Verdict = "eligible" | "eligible_with_gaps" | "not_eligible" | "cannot_determine" | "no_criteria_found";

export type ChecklistItem = {
  doc: string;
  type: DocType;
  /** The fact that ticking this line answers. */
  field: string;
  for: string[];
  state: "have" | "missing" | "unknown" | "expired" | "expires_before_bid";
  note?: string;
};

export type Deadline = { label: string; kind: TenderMeta["dates"][number]["kind"]; at?: string; raw: string; daysLeft?: number; closed: boolean; page?: number };

export type Evaluation = {
  lotId?: string;
  assessments: Assessment[];
  questions: Question[];
  verdict: Verdict;
  score: { met: number; deciding: number; routine: number; shortOnPaper: number; blockers: string[]; exemptionsUsed: string[]; exemptionsPossible: string[] };
  checklist: ChecklistItem[];
  deadlines: Deadline[];
  needsLot: boolean;
};

/** Model judgements of "is this similar work", cached in the browser. */
export const JudgementsSchema = z.record(
  z.string().max(120),
  z.object({ similar: z.boolean(), confidence: z.number().min(0).max(1), reason: z.string().max(400) }),
);
export type Judgements = z.infer<typeof JudgementsSchema>;

/* ---------- Requests ---------- */

export const HashSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const RecheckRequestSchema = z.object({
  hash: HashSchema,
  facts: BusinessFactsSchema,
  lotId: z.string().max(80).optional(),
  judgements: JudgementsSchema.optional(),
});

export const ChatRequestSchema = z.object({
  hash: HashSchema,
  facts: BusinessFactsSchema.optional(),
  lotId: z.string().max(80).optional(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) })).min(1).max(30),
});

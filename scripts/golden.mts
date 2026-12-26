import { readFile } from "node:fs/promises";
import { collectWarnings, mergeRequirements, toMeta, toRequirement } from "@/lib/agent/assemble";
import { RawExtractionSchema } from "@/lib/agent/raw-schema";
import { createTracer } from "@/lib/agent/trace";
import { applyAnswer, customField, EMPTY_FACTS } from "@/lib/facts";
import { inspectDocument, type Inspection } from "@/lib/pdf/inspect";
import { locateQuote } from "@/lib/pdf/locate-quote";
import { closingTime } from "@/lib/rules/deadlines";
import { lastFinancialYears } from "@/lib/rules/fiscal-years";
import type { BusinessFacts, Extraction, Verdict } from "@/lib/schema";

/** Hand-checked labels for real tenders, shared by the sample builder and the eval. */
type CaseFacts = { msme?: string; startup?: boolean; turnover?: number[]; exp?: number; old?: boolean; works?: [string, number][]; yes?: string[]; no?: string[] };
export type Golden = {
  raw: unknown;
  resolved: Record<string, { reference: string; page: number; quote: string }>;
  wording: Extraction["wording"];
  cases: { name: string; facts: CaseFacts; verdict: Verdict }[];
};

export const loadGolden = async (slug: string) => JSON.parse(await readFile(`tests/golden/${slug}.json`, "utf8")) as Golden;
export const loadPdf = async (slug: string) => new Uint8Array(await readFile(`public/samples/${slug}.pdf`));

/** Turns labels into an extraction using the app's own code: quotes are located and rules typed exactly as in a live run. */
export async function extractionFromLabels(hash: string, bytes: Uint8Array, golden: Golden, now = new Date()): Promise<{ extraction: Extraction; inspection: Inspection }> {
  const tracer = createTracer();
  const inspection = await tracer.run({ tool: "inspect_document", decidedBy: "code", input: `${Math.round(bytes.byteLength / 1024)} KB PDF` },
    () => inspectDocument(bytes), (value) => ({ output: `${value.pageTexts.length} pages, ${value.scannedPages.length} scanned` }));
  const raw = RawExtractionSchema.parse(golden.raw);
  tracer.add({ tool: "hand_checked_labels", decidedBy: "code", why: "This sample's rules were read and checked by a person, so it opens without a model call", input: `${inspection.pageTexts.length} pages`, output: `${raw.requirements.length} rules`, ms: 0 });
  const meta = toMeta(raw, inspection);
  const requirements = await tracer.run({ tool: "locate_quote", decidedBy: "code", input: `${raw.requirements.length} quotes` },
    async () => mergeRequirements(raw.requirements.map((item, i) => toRequirement(item, i, inspection, []))).map((item) => {
      const found = golden.resolved[item.id];
      return found ? { ...item, resolvedFrom: { reference: found.reference, quote: found.quote, pages: locateQuote(found.quote, inspection.pageTexts, inspection.scannedPages, found.page).pages } } : item;
    }),
    (value) => ({ output: `${value.filter((item) => item.citation === "verified").length} of ${value.length} quotes found on their page` }));
  return {
    inspection,
    extraction: {
      fileHash: hash, promptVersion: "samples", model: "hand-checked labels", createdAt: now.toISOString(), meta, requirements,
      warnings: collectWarnings(meta, requirements, now), wording: golden.wording, partial: false, trace: tracer.steps(),
    },
  };
}

const LAKH = 100_000;

/** Fact sets name labelled rules by id; `match` maps those to the ids of the extraction being tested. */
export function caseFacts(extraction: Extraction, facts: CaseFacts, match: (id: string) => string | undefined = (id) => id): BusinessFacts {
  const years = lastFinancialYears(closingTime(extraction.meta)!, 3);
  const answers: [string, unknown][] = [
    ["entityType", "partnership"], ["supplierRole", "service_provider"], ["gstRegistered", true], ["panAvailable", true], ["registeredInIndia", true], ["isJointVenture", false],
    ["msme", facts.msme], ["startupRecognised", facts.startup ?? false],
    ...(facts.turnover ? [["turnover", facts.turnover.map((lakh, i) => ({ fy: years[i], amountInr: lakh * LAKH, audited: true }))] as [string, unknown]] : []),
    ...(facts.exp !== undefined ? [["experienceYears", facts.exp] as [string, unknown]] : []),
    ...(facts.old ? [["incorporatedOn", "2014-08-11"] as [string, unknown]] : []),
    ...(facts.works ? [["pastWorks", facts.works.map(([title, lakh]) => ({ title, client: "State tourism department", valueInr: lakh * LAKH, completedOn: "2024-11-20", clientType: "govt" }))] as [string, unknown]] : []),
    ...[...(facts.yes ?? []).map((id) => [id, true] as const), ...(facts.no ?? []).map((id) => [id, false] as const)].flatMap(([id, value]): [string, unknown][] => {
      const actual = match(id);
      return actual ? [[customField(extraction.fileHash, actual), value]] : [];
    }),
  ];
  return answers.reduce((all, [field, value]) => (value === undefined ? all : applyAnswer(all, field, value)), EMPTY_FACTS);
}

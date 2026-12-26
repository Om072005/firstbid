import { AppError } from "@/lib/errors";
import { config } from "@/lib/config";
import { inspectDocument, type Inspection } from "@/lib/pdf/inspect";
import type { Extraction, Requirement, TenderMeta, TraceStep, Warning } from "@/lib/schema";
import { closingTime } from "@/lib/rules/deadlines";
import { collectWarnings, isRealRule, mergeRequirements, toMeta, toRequirement } from "./assemble";
import { readReservation } from "./gem-fields";
import { extractTender, findMissed } from "./extract";
import { needsWording, writeQuestions } from "./plan-questions";
import { resolveReferences } from "./resolve-references";
import { createTracer, type StartedStep } from "./trace";

export const STAGES = ["validate", "inspect", "extract", "locate", "resolve", "assess", "plan"] as const;
export type Stage = (typeof STAGES)[number];

export type RunEvent =
  | { type: "step"; stage: Stage; status: "running" | "done" | "failed"; ms?: number; detail?: string }
  | { type: "meta"; meta: TenderMeta }
  | { type: "requirement"; requirement: Requirement }
  | { type: "doing"; step: StartedStep }
  | { type: "tool"; step: TraceStep }
  | { type: "warning"; warning: Warning };

const SECOND_LOOK_MS = 30_000;

type Input = { bytes: Uint8Array; hash: string; emit?: (event: RunEvent) => void; now?: Date };
export type PipelineResult = { extraction: Extraction; pageTexts: string[] };

/** Stages 1 to 5: from PDF bytes to a cached extraction. Knows nothing about the business. */
export async function runExtraction({ bytes, hash, emit = () => {}, now = new Date() }: Input): Promise<PipelineResult> {
  const tracer = createTracer((step) => emit({ type: "tool", step }), (step) => emit({ type: "doing", step }));
  const deadline = AbortSignal.timeout(config.runBudgetMs);
  const stage = <T>(name: Stage, action: () => Promise<T>, detail?: (value: T) => string) => timed(emit, name, action, detail);

  const inspection = await stage("inspect", () => tracer.run(
    { tool: "inspect_document", decidedBy: "code", input: `${Math.round(bytes.byteLength / 1024)} KB PDF` },
    () => inspectDocument(bytes),
    (value) => ({ output: `${value.pageTexts.length} pages, ${value.scannedPages.length} scanned, ${value.languages.join(" + ")}` }),
  ), (value) => `${value.pageTexts.length} pages`);
  if (!inspection.looksLikeTender) throw new AppError("not_a_tender");

  let streamed = 0;
  const extracted = await stage("extract", () => tracer.run(
    { tool: "extract_tender", decidedBy: "agent", why: "Reading the whole tender for rules, exemptions and dates", input: `${inspection.pageTexts.length} pages` },
    () => extractTender({
      bytes, inspection, signal: deadline,
      onRequirement: (raw) => isRealRule(raw) && emit({ type: "requirement", requirement: toRequirement(raw, streamed++, inspection, []) }),
    }),
    (value) => ({ output: `${value.raw.requirements.length} rules, ${value.raw.dates.length} dates, by ${value.modelId}`, tokens: value.tokens, retried: value.retried }),
  ), (value) => `${value.raw.requirements.length} rules`);

  const missed = await tracer.run(
    { tool: "second_look", decidedBy: "agent", why: "Rereading the later pages for conditions the first read skipped", input: `${extracted.raw.requirements.length} rules so far` },
    () => findMissed({ bytes, inspection, signal: AbortSignal.any([deadline, AbortSignal.timeout(SECOND_LOOK_MS)]) }, extracted.raw),
    (value) => ({ output: `${value.requirements.length} more rules, ${value.dates.length} more dates` }),
  ).catch(() => undefined);
  // An extra that can't be quoted from a page isn't worth a question.
  const extras = (missed?.requirements ?? []).filter((raw) => toRequirement(raw, 0, inspection, []).citation !== "unverified");
  const raw = { ...extracted.raw, requirements: [...extracted.raw.requirements, ...extras, ...readReservation(inspection.pageTexts)], dates: [...extracted.raw.dates, ...(missed?.dates ?? [])] };

  const meta = toMeta(raw, inspection);
  if (!raw.requirements.length && !raw.dates.length && !meta.tenderRef && !meta.emdRaw && !extracted.missingPages.length) throw new AppError("not_a_tender");
  emit({ type: "meta", meta });

  const located = await stage("locate", () => tracer.run(
    { tool: "locate_quote", decidedBy: "code", input: `${raw.requirements.length} quotes` },
    async () => mergeRequirements(raw.requirements.filter(isRealRule).map((item, i) => toRequirement(item, i, inspection, meta.lots.map((lot) => lot.id))), inspection.pageTexts),
    (value) => ({ output: describeLocated(value) }),
  ), describeLocated);

  const pointers = located.filter((item) => item.pointsTo && item.mandatory).length;
  const requirements = await stage("resolve",
    () => resolveReferences({ requirements: located, inspection, tracer, signal: deadline }),
    (value) => (pointers ? `${value.filter((item) => item.resolvedFrom).length} of ${pointers} followed` : "none to follow"));

  const wording = requirements.some(needsWording) && !deadline.aborted
    ? await tracer.run(
      { tool: "plan_questions", decidedBy: "agent", why: "Wording questions for the rules only you can confirm", input: `${requirements.filter(needsWording).length} rules` },
      () => writeQuestions(requirements, deadline),
      (value) => ({ output: `${Object.keys(value).length} questions written` }),
    ).catch(() => ({}))
    : {};

  const partial = extracted.missingPages.length > 0;
  const warnings: Warning[] = [
    ...(partial ? [{ code: "partial", message: `We couldn't read pages ${pageRanges(extracted.missingPages)}. Rules there are missing.`, pages: extracted.missingPages }] : []),
    ...collectWarnings(meta, requirements, now),
    ...(missed ? [] : [{ code: "single_read", message: "The agent couldn't reread this tender for anything it missed. Skim the later pages yourself." }]),
  ];
  warnings.forEach((warning) => emit({ type: "warning", warning }));

  return {
    pageTexts: inspection.pageTexts,
    extraction: {
      fileHash: hash, promptVersion: config.promptVersion, model: extracted.modelId, createdAt: now.toISOString(),
      meta, requirements, warnings, wording, partial, trace: tracer.steps(),
    },
  };
}

export async function timed<T>(emit: (event: RunEvent) => void, stage: Stage, action: () => Promise<T>, detail?: (value: T) => string): Promise<T> {
  const started = performance.now();
  emit({ type: "step", stage, status: "running" });
  try {
    const value = await action();
    emit({ type: "step", stage, status: "done", ms: Math.round(performance.now() - started), detail: detail?.(value) });
    return value;
  } catch (error) {
    emit({ type: "step", stage, status: "failed", ms: Math.round(performance.now() - started) });
    throw error;
  }
}

function describeLocated(requirements: Requirement[]): string {
  const found = requirements.filter((item) => item.citation === "verified").length;
  return `${found} of ${requirements.length} quotes found on their page`;
}

function pageRanges(pages: number[]): string {
  const ranges: [number, number][] = [];
  for (const page of [...pages].sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last && page === last[1] + 1) last[1] = page;
    else ranges.push([page, page]);
  }
  return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(", ");
}

/** Warnings that depend on today's date are refreshed whenever a cached tender is opened. */
export function refreshWarnings(extraction: Extraction, now = new Date()): Extraction {
  const closing = closingTime(extraction.meta);
  const isClosed = Boolean(closing && new Date(closing) < now);
  if (isClosed === extraction.warnings.some((item) => item.code === "closed")) return extraction;
  const closed = collectWarnings(extraction.meta, [], now).filter((item) => item.code === "closed");
  return { ...extraction, warnings: [...closed, ...extraction.warnings.filter((item) => item.code !== "closed")] };
}

export type { Inspection };

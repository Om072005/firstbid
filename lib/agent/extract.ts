import { Output, streamText, type UserContent } from "ai";
import { withLadder, type Attempt, type LadderResult } from "./model";
import { EXTRACT_SYSTEM } from "./prompts";
import { RawExtractionSchema, RawRequirementSchema, type RawExtraction, type RawRequirement } from "./raw-schema";
import { squash, toWords } from "@/lib/pdf/normalize-text";
import type { Inspection } from "@/lib/pdf/inspect";

const SINGLE_CALL_PAGES = 150;
const CHUNK_PAGES = 40;
const PARALLEL_CHUNKS = 3;

type Input = {
  bytes: Uint8Array;
  inspection: Inspection;
  signal?: AbortSignal;
  onRequirement?: (raw: RawRequirement) => void;
};
export type ExtractResult = { raw: RawExtraction; modelId: string; retried: boolean; tokens: number; missingPages: number[] };

/** One structured call over the whole tender; page chunks only for very long files. */
export async function extractTender(input: Input): Promise<ExtractResult> {
  const total = input.inspection.pageTexts.length;
  if (total <= SINGLE_CALL_PAGES) {
    const { value, modelId, retried } = await callOnce(input, 1, total);
    return { ...value, modelId, retried, missingPages: [] };
  }

  const starts = Array.from({ length: Math.ceil(total / CHUNK_PAGES) }, (_, i) => i * CHUNK_PAGES + 1);
  const done: LadderResult<Reply>[] = [];
  const missingPages: number[] = [];
  let lastError: unknown;
  for (let i = 0; i < starts.length; i += PARALLEL_CHUNKS) {
    const batch = starts.slice(i, i + PARALLEL_CHUNKS);
    const settled = await Promise.allSettled(batch.map((from) => callOnce(input, from, Math.min(total, from + CHUNK_PAGES - 1))));
    settled.forEach((item, j) => {
      if (item.status === "fulfilled") return done.push(item.value);
      lastError = item.reason;
      for (let page = batch[j]; page < batch[j] + CHUNK_PAGES && page <= total; page++) missingPages.push(page);
    });
  }
  if (!done.length) throw lastError;
  const [first] = done;
  const all = done.map(({ value }) => value.raw);
  return {
    raw: {
      ...first.value.raw,
      lots: all.flatMap((part) => part.lots).filter((lot, i, lots) => lots.findIndex((other) => other.id === lot.id) === i),
      dates: all.flatMap((part) => part.dates),
      referencedAttachments: all.flatMap((part) => part.referencedAttachments),
      requirements: all.flatMap((part) => part.requirements),
    },
    modelId: first.modelId, retried: done.some((item) => item.retried), missingPages,
    tokens: done.reduce((sum, { value }) => sum + value.tokens, 0),
  };
}

/** A second look at the text for conditions the first read skipped. Best effort: an empty answer costs nothing. */
export async function findMissed(input: Input, first: RawExtraction): Promise<Pick<RawExtraction, "requirements" | "dates">> {
  const total = input.inspection.pageTexts.length;
  if (total > SINGLE_CALL_PAGES) return { requirements: [], dates: [] };
  const found = first.requirements.map((item) => `- ${item.summary}`).join("\n");
  const closings = first.dates.filter((date) => date.kind === "bid_closing").map((date) => date.raw).join("; ");
  const task = `Another reader already listed these rules:\n${found}\nand these closing times: ${closings || "none"}.
Read every page again, especially the later terms and annexures, and return only what they missed: conditions on who may bid (such as a bid reserved for micro and small enterprises), registrations, a local office, location or premises, and any other closing time. Do not repeat or reword a listed rule. An empty requirements list is a good answer.`;
  const { value } = await withLadder((attempt) => stream({ ...input, onRequirement: undefined }, 1, total, attempt, task), input.signal);
  const quotes = first.requirements.map((item) => squash(toWords(item.quote)));
  const isRepeat = (quote: string) => quotes.some((known) => known.includes(quote) || quote.includes(known));
  return {
    requirements: value.raw.requirements.filter((item) => item.rule.kind !== "freeform" || !isRepeat(squash(toWords(item.quote)))),
    dates: value.raw.dates.filter((date) => date.kind === "bid_closing" && !first.dates.some((known) => known.kind === date.kind && squash(toWords(known.raw)) === squash(toWords(date.raw)))),
  };
}

type Reply = { raw: RawExtraction; tokens: number };

const callOnce = (input: Input, from: number, to: number) =>
  withLadder((attempt) => stream(input, from, to, attempt), input.signal);

async function stream({ bytes, inspection, onRequirement }: Input, from: number, to: number, { choice, signal, schemaError }: Attempt, review?: string): Promise<Reply> {
  const whole = from === 1 && to === inspection.pageTexts.length;
  const pages = inspection.pageTexts.slice(from - 1, to).map((text, i) => `<page number="${from + i}">\n${text}\n</page>`).join("\n");
  const task = `${review ?? `List the eligibility rules in ${whole ? "this tender" : `pages ${from} to ${to} of this tender`}.`}${schemaError ? `\nYour last reply broke the schema: ${schemaError}` : ""}`;
  const content: UserContent = choice.readsPdf && whole && (!review || inspection.scannedPages.length > 0)
    ? [{ type: "file", mediaType: "application/pdf", data: bytes }, { type: "text", text: task }]
    : [{ type: "text", text: `${pages}\n\n${task}` }];

  let streamError: unknown;
  const result = streamText({
    model: choice.model, instructions: EXTRACT_SYSTEM, temperature: 0, maxRetries: 0, abortSignal: signal,
    output: Output.object({ schema: RawExtractionSchema }),
    messages: [{ role: "user", content }],
    onError: ({ error }) => { streamError = error; },
  });

  let emitted = 0;
  for await (const partial of result.partialOutputStream) {
    // The last element may still be growing, so only the ones before it are complete.
    const ready = (partial.requirements?.length ?? 0) - 1;
    for (; emitted < ready; emitted++) {
      const parsed = RawRequirementSchema.safeParse(partial.requirements![emitted]);
      if (parsed.success) onRequirement?.(parsed.data);
    }
  }
  if (streamError) throw streamError;
  const [raw, usage] = await Promise.all([result.output, result.usage]);
  return { raw, tokens: usage.totalTokens ?? 0 };
}

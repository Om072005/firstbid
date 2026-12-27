import { isStepCount, streamText, tool } from "ai";
import { z } from "zod";
import { modelLadder, restModel } from "@/lib/agent/model";
import { CHAT_SYSTEM } from "@/lib/agent/prompts";
import { encodeNote, toolNote } from "@/lib/chat-notes";
import { decisionGuard, winReply } from "@/lib/chat-guard";
import { CLAIM_CLOSING, CLAIM_NOTE, claimReply, claimsToAnswer, newClaims } from "@/lib/claims";
import { config } from "@/lib/config";
import { draftCoverLetter } from "@/lib/cover-letter";
import { AppError, errorResponse } from "@/lib/errors";
import { EMPTY_FACTS } from "@/lib/facts";
import { headlineText } from "@/lib/headline";
import { quoteChecker } from "@/lib/pdf/check-quotes";
import { searchPages } from "@/lib/pdf/search";
import { enforceLimit } from "@/lib/ratelimit";
import { reportFacts } from "@/lib/report";
import { readBody } from "@/lib/request";
import { evaluate } from "@/lib/rules/evaluation";
import { ChatRequestSchema } from "@/lib/schema";
import { getTender } from "@/lib/tender";

export const maxDuration = 60;
const MAX_BODY = 200_000;
const MAX_STEPS = 6;
const MAX_PAGE_CHARS = 6000;
const MAX_HISTORY_CHARS = 12_000;
/** A model that says nothing for this long is dropped for the next one. */
const FIRST_WORD_MS = 25_000;
const MAX_REPLY_TOKENS = 1500;
const REPLY_HEADERS = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    if (config.demoMode || !config.hasModel) throw new AppError("model_unavailable");
    const { hash, facts = EMPTY_FACTS, lotId, messages } = await readBody(request, ChatRequestSchema, MAX_BODY);
    enforceLimit(request, "chat", config.chatPerHour);
    const tender = await getTender(hash);
    if (!tender) throw new AppError("not_found");
    const { extraction, pages } = tender;
    const evaluation = evaluate({ extraction, facts, lotId });
    const said = messages.filter((message) => message.role === "user").map((message) => message.content);
    const win = winReply(messages.at(-1)!.content, headlineText(evaluation));
    if (win) return new Response(win, { headers: REPLY_HEADERS });
    const inCode = claimsToAnswer(said, facts);
    if (inCode.length) return new Response(claimReply(inCode, facts, extraction.requirements, evaluation.assessments), { headers: REPLY_HEADERS });
    const claims = newClaims(said, facts);
    const instructions = claims.length ? `${CHAT_SYSTEM}\n\n${CLAIM_NOTE}` : CHAT_SYSTEM;

    const tools = {
      search_tender: tool({
        description: "Find the pages that mention some words.",
        inputSchema: z.object({ query: z.string() }),
        execute: async ({ query }) => searchPages(query, pages),
      }),
      read_pages: tool({
        description: "Read the full text of up to 3 pages.",
        inputSchema: z.object({ pages: z.array(z.number()).min(1).max(3) }),
        execute: async ({ pages: wanted }) => wanted.filter((n) => pages[n - 1] !== undefined).map((n) => ({ page: n, text: pages[n - 1].slice(0, MAX_PAGE_CHARS) })),
      }),
      get_result: tool({
        description: "This seller's own answers, the rules found in the tender, how the seller does on each and why, and the verdict.",
        inputSchema: z.object({}),
        execute: async () => ({
          verdict: evaluation.verdict, score: evaluation.score, deadlines: evaluation.deadlines, checklist: evaluation.checklist,
          seller: reportFacts(facts),
          rules: extraction.requirements.map((item) => {
            const found = evaluation.assessments.find((assessment) => assessment.requirementId === item.id);
            return {
              id: item.id, summary: item.summary, pages: item.pages,
              exemptions: item.exemptions.map((exemption) => ({ who: exemption.who, pages: exemption.pages })),
              result: found?.status, reason: found?.reason,
            };
          }),
        }),
      }),
      draft_cover_letter: tool({
        description: "Draft a cover letter from the tender and the user's answers.",
        inputSchema: z.object({}),
        execute: async () => draftCoverLetter(extraction, evaluation, facts),
      }),
    };

    return new Response(answer(async function* (signal) {
      for (const choice of modelLadder()) {
        let failed: unknown;
        let wrote = false;
        const checked = quoteChecker(pages, extraction.meta.scannedPages, decisionGuard(evaluation));
        const stall = new AbortController();
        const timer = setTimeout(() => { stall.abort(); restModel(choice.id); }, FIRST_WORD_MS);
        const result = streamText({
          model: choice.model, instructions, temperature: 0, maxRetries: 1, abortSignal: AbortSignal.any([signal, stall.signal]),
          messages: recent(messages), maxOutputTokens: MAX_REPLY_TOKENS, tools, stopWhen: isStepCount(MAX_STEPS), onError: ({ error }) => { failed = error; },
        });
        for await (const part of result.fullStream) {
          if (part.type === "tool-result") {
            const note = toolNote(part.toolName, part.input, part.output);
            if (note && !wrote) yield encodeNote(note);
          }
          if (part.type !== "text-delta" || !part.text) continue;
          wrote = true;
          clearTimeout(timer);
          yield checked.push(part.text);
        }
        clearTimeout(timer);
        if (wrote) yield checked.end();
        if (wrote && claims.length) yield `\n\n${CLAIM_CLOSING}`;
        if (wrote || signal.aborted) return;
        console.warn("chat model failed", choice.id, failed instanceof Error ? failed.name : "empty reply");
      }
      yield "I can't answer right now. Try again in a minute.";
    }, request.signal), { headers: REPLY_HEADERS });
  } catch (error) {
    return errorResponse(error);
  }
}

type Message = { role: "user" | "assistant"; content: string };

/** The latest messages that fit, starting from one of the user's. */
function recent(messages: Message[]): Message[] {
  let left = MAX_HISTORY_CHARS;
  const start = messages.findLastIndex((message) => (left -= message.content.length) < 0) + 1;
  const kept = messages.slice(start);
  return kept.slice(Math.max(0, kept.findIndex((message) => message.role === "user")));
}

function answer(produce: (signal: AbortSignal) => AsyncGenerator<string>, signal: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const source = produce(AbortSignal.any([signal, AbortSignal.timeout(55_000)]));
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await source.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch {
        controller.enqueue(encoder.encode("\n\nThe answer was cut short. Try again."));
        controller.close();
      }
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}

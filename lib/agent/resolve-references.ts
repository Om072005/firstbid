import { generateText, isStepCount, tool } from "ai";
import { z } from "zod";
import { locateQuote } from "@/lib/pdf/locate-quote";
import type { Inspection } from "@/lib/pdf/inspect";
import { searchPages } from "@/lib/pdf/search";
import type { Requirement } from "@/lib/schema";
import { contradictsItself, describeRule } from "./assemble";
import { withLadder } from "./model";
import { RESOLVE_SYSTEM } from "./prompts";
import { RawRuleSchema, toRule } from "./raw-schema";
import type { Tracer } from "./trace";

export const MAX_LOOKUPS_PER_RULE = 3;
export const MAX_TOOL_CALLS = 12;
const MAX_PAGE_CHARS = 6000;

const why = z.string().describe("One short sentence: why you chose this");
const ruleId = z.string().describe("The id of the rule you are resolving, e.g. R03");

type Input = { requirements: Requirement[]; inspection: Inspection; tracer: Tracer; signal?: AbortSignal };

/** Stage 5: the agent decides which pointers to follow, looks them up, and rewrites the rules it can settle. */
export async function resolveReferences({ requirements, inspection, tracer, signal }: Input): Promise<Requirement[]> {
  const pointing = requirements.filter((item) => item.pointsTo && item.mandatory);
  if (!pointing.length) return requirements.map(withoutContradiction);

  const updated = new Map<string, Requirement>();
  const lookups = new Map<string, number>();
  let calls = 0;

  const spend = (id: string): string | undefined => {
    if (!pointing.some((item) => item.id === id)) return "Unknown rule id.";
    if (++calls > MAX_TOOL_CALLS) return "Tool budget used up. Stop.";
    const used = (lookups.get(id) ?? 0) + 1;
    lookups.set(id, used);
    return used > MAX_LOOKUPS_PER_RULE * 2 ? "Lookup limit reached for this rule. Update or skip it." : undefined;
  };
  const record = (name: string, reason: string, input: string, output: string, started: number, status: "ok" | "failed" | "skipped" = "ok") =>
    tracer.add({ tool: name, decidedBy: "agent", why: reason, input, output, status, ms: performance.now() - started });

  const tools = {
    search_tender: tool({
      description: "Find the pages that mention some words. Returns up to 5 pages with snippets.",
      inputSchema: z.object({ ruleId, query: z.string(), why }),
      execute: async ({ ruleId: id, query, why: reason }) => {
        const started = performance.now();
        const refused = spend(id);
        if (refused) return refused;
        const hits = searchPages(query, inspection.pageTexts);
        record("search_tender", reason, `${id}: "${query}"`, hits.length ? `Pages ${hits.map((hit) => hit.page).join(", ")}` : "No match", started);
        return hits;
      },
    }),
    read_pages: tool({
      description: "Read the full text of up to 3 pages.",
      inputSchema: z.object({ ruleId, pages: z.array(z.number()).min(1).max(3), why }),
      execute: async ({ ruleId: id, pages, why: reason }) => {
        const started = performance.now();
        const refused = spend(id);
        if (refused) return refused;
        const valid = pages.filter((page) => inspection.pageTexts[page - 1] !== undefined);
        record("read_pages", reason, `${id}: page ${valid.join(", ")}`, `${valid.length} page(s) read`, started);
        return valid.map((page) => ({ page, text: inspection.pageTexts[page - 1].slice(0, MAX_PAGE_CHARS) }));
      },
    }),
    update_rule: tool({
      description: "Replace a rule with what the referenced page says.",
      inputSchema: z.object({ ruleId, summary: z.string(), quote: z.string().describe("Exact text from the referenced page"), page: z.number(), rule: RawRuleSchema, why }),
      execute: async ({ ruleId: id, summary, quote, page, rule, why: reason }) => {
        const started = performance.now();
        const current = pointing.find((item) => item.id === id);
        if (!current) return "Unknown rule id.";
        const located = locateQuote(quote, inspection.pageTexts, inspection.scannedPages, page);
        if (located.citation === "unverified") {
          record("update_rule", reason, `${id}: ${summary}`, "Rejected: that quote is on no page", started, "failed");
          return "That quote is not on any page. Copy it exactly and try again.";
        }
        const next = toRule(rule, summary);
        if (contradictsItself(next)) {
          record("update_rule", reason, `${id}: ${summary}`, "Rejected: the options contradict each other", started, "failed");
          return "More works must mean a lower value each. Match each figure to its own column and try again.";
        }
        updated.set(id, { ...current, summary, rule: next, resolvedFrom: { reference: current.pointsTo!, quote, pages: located.pages } });
        record("update_rule", reason, `${id}: ${summary}`, `${describeRule(next)}, page ${located.pages.join(", ")}`, started);
        return "Updated.";
      },
    }),
    skip_reference: tool({
      description: "Leave a rule as it is.",
      inputSchema: z.object({ ruleId, why }),
      execute: async ({ ruleId: id, why: reason }) => {
        record("skip_reference", reason, id, "Left as written", performance.now(), "skipped");
        return "Skipped.";
      },
    }),
  };

  const list = pointing.map((item) => `${item.id} (page ${item.pages[0] ?? "?"}): ${item.summary}\n  quote: "${item.quote}"\n  points to: "${item.pointsTo}"`).join("\n");
  try {
    await withLadder(({ choice, signal: attemptSignal }) => generateText({
      model: choice.model, instructions: RESOLVE_SYSTEM, temperature: 0, maxRetries: 0, abortSignal: attemptSignal,
      tools, stopWhen: isStepCount(MAX_TOOL_CALLS + 2),
      prompt: `The tender has ${inspection.pageTexts.length} pages. Rules to resolve:\n${list}`,
    }), signal);
  } catch {
    tracer.add({ tool: "resolve_references", decidedBy: "agent", input: pointing.map((item) => item.id).join(", "), output: "Stopped early; unresolved rules stay as written", status: "failed", ms: 0 });
  }
  return requirements.map((item) => updated.get(item.id) ?? item).map(withoutContradiction);
}

/** Figures nobody could settle are left for the seller to check on the page. */
const withoutContradiction = (item: Requirement): Requirement =>
  contradictsItself(item.rule) ? { ...item, rule: { kind: "freeform", text: item.summary } } : item;

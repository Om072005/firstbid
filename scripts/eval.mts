/** Scores live agent runs against the hand-checked labels: `npm run eval [-- slug ...]`. Uses the configured model. */
import { writeFile } from "node:fs/promises";
import { runExtraction } from "@/lib/agent/pipeline";
import { evaluate } from "@/lib/rules/evaluation";
import { applyAnswer, customField, EMPTY_FACTS, isAnswered } from "@/lib/facts";
import { SAMPLES } from "@/lib/sample-list";
import type { BusinessFacts, Extraction, Requirement } from "@/lib/schema";
import { caseFacts, extractionFromLabels, loadGolden, loadPdf } from "./golden.mts";

/** Same rule: same kind and the same threshold, field or document. Free-text rules match on shared words. */
function sameRule(a: Requirement, b: Requirement): boolean {
  const [x, y] = [a.rule, b.rule];
  if (x.kind !== y.kind) return false;
  if (x.kind === "min_amount" && y.kind === "min_amount") return x.field === y.field && x.amountInr === y.amountInr && x.pctOfEstimate === y.pctOfEstimate;
  if (x.kind === "similar_works" && y.kind === "similar_works") return JSON.stringify(x.options) === JSON.stringify(y.options);
  if (x.kind === "boolean" && y.kind === "boolean") return x.field === y.field && x.expected === y.expected;
  if (x.kind === "one_of" && y.kind === "one_of") return x.field === y.field;
  if (x.kind === "document" && y.kind === "document") return x.docType === y.docType;
  if ((x.kind === "min_years_experience" || x.kind === "min_years_in_business") && x.kind === y.kind) return x.years === y.years;
  const words = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const [p, q] = [words(`${a.summary} ${a.quote}`), words(`${b.summary} ${b.quote}`)];
  return [...p].filter((word) => q.has(word)).length / Math.min(p.size, q.size) >= 0.5;
}

type Score = { deciding: number; labelledDeciding: number; invented: number; found: number; labelled: number; extracted: number; cited: number; exemptions: number; labelledExemptions: number; verdicts: number; cases: number; questions: number; seconds: number };

/** Papers and routine declarations go on the checklist; these rules settle the verdict. */
const decides = (item: Requirement) => item.mandatory && !item.standard && item.rule.kind !== "document";

async function score(slug: string, hash: string): Promise<Score> {
  const [bytes, golden] = await Promise.all([loadPdf(slug), loadGolden(slug)]);
  const { extraction: truth } = await extractionFromLabels(hash, bytes, golden);
  const started = Date.now();
  const { extraction } = await runExtraction({ bytes, hash });
  const seconds = Math.round((Date.now() - started) / 1000);
  await writeFile(`eval-${slug}-${extraction.model}.json`, JSON.stringify(extraction, null, 1));

  const pairs = truth.requirements.flatMap((label) => {
    const hit = extraction.requirements.find((item) => sameRule(label, item));
    return hit ? [{ label, hit }] : [];
  });
  const real = extraction.requirements.filter((item) => truth.requirements.some((label) => sameRule(label, item))).length;
  const idOf = (id: string) => pairs.find(({ label }) => label.id === id)?.hit.id;
  const verdicts = golden.cases.filter((item) => {
    const result = evaluate({ extraction, facts: meetsTheRest(extraction, caseFacts(extraction, item.facts, idOf)) });
    if (result.verdict === item.verdict) return true;
    const open = result.assessments.filter((row) => row.counts && !["met", "met_by_exemption"].includes(row.status));
    const summary = (id: string) => extraction.requirements.find((rule) => rule.id === id)!.summary;
    console.log(`${slug}, ${item.name}: expected ${item.verdict}, got ${result.verdict}\n${open.map((row) => `   ${row.status}: ${summary(row.requirementId)}`).join("\n")}`);
    return false;
  }).length;
  const missed = truth.requirements.filter((label) => !pairs.some((pair) => pair.label === label)).map((label) => label.summary);
  if (missed.length) console.log(`${slug} missed: ${missed.join(" | ")}`);
  console.log(`${slug} (${extraction.model}, ${seconds} s): ${real} of ${extraction.requirements.length} extracted rules are in the labels`);
  return {
    found: pairs.length, labelled: truth.requirements.length, extracted: extraction.requirements.length, seconds, verdicts, cases: golden.cases.length,
    deciding: pairs.filter(({ label }) => decides(label)).length, labelledDeciding: truth.requirements.filter(decides).length,
    cited: extraction.requirements.filter((item) => item.citation === "verified").length,
    exemptions: pairs.filter(({ label }) => decides(label)).reduce((sum, { label, hit }) => sum + label.exemptions.filter((e) => hit.exemptions.some((other) => other.who === e.who && other.citation === "verified")).length, 0),
    labelledExemptions: truth.requirements.filter(decides).reduce((sum, item) => sum + item.exemptions.length, 0),
    invented: extraction.requirements.flatMap((item) => item.exemptions.filter((e) => !truth.requirements.some((label) => label.exemptions.some((own) => own.who === e.who)))).length,
    questions: firstRound(extraction),
  };
}

/** The labels say which rules a test seller fails. Real conditions the labels leave out are taken as met. */
const meetsTheRest = (extraction: Extraction, facts: BusinessFacts): BusinessFacts =>
  extraction.requirements.map((item) => customField(extraction.fileHash, item.id))
    .reduce((all, field) => (isAnswered(all, field) ? all : applyAnswer(all, field, true)), facts);

const firstRound = (extraction: Extraction) => evaluate({ extraction, facts: EMPTY_FACTS }).questions.length;

const only = process.argv.slice(2);
const settled = await Promise.allSettled(SAMPLES.filter(({ slug }) => !only.length || only.includes(slug)).map(({ slug, hash }) => score(slug, hash)));
const scores = settled.flatMap((item) => {
  if (item.status === "fulfilled") return [item.value];
  console.log(`A run failed: ${item.reason.message} (${item.reason.cause?.message ?? "no detail"})`);
  process.exitCode = 1;
  return [];
});
if (!scores.length) process.exit(1);
const sum = (key: keyof Score) => scores.reduce((total, item) => total + item[key], 0);
const cases = sum("cases");
console.table({
  "Rules found": `${sum("found")} of ${sum("labelled")}`,
  "Rules that decide the verdict": `${sum("deciding")} of ${sum("labelledDeciding")}`,
  "Quotes found in the PDF": `${sum("cited")} of ${sum("extracted")}`,
  "Exemptions on those rules": `${sum("exemptions")} of ${sum("labelledExemptions")}`,
  "Exemptions the tender doesn't give": sum("invented"),
  "Verdicts right": `${sum("verdicts")} of ${cases}`,
  "First-round questions, most": Math.max(...scores.map((item) => item.questions)),
  "Slowest run": `${Math.max(...scores.map((item) => item.seconds))} s`,
});

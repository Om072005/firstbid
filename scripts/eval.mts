/** Scores live agent runs against the hand-checked labels: `npm run eval`. Uses the configured model. */
import { writeFile } from "node:fs/promises";
import { runExtraction } from "@/lib/agent/pipeline";
import { evaluate } from "@/lib/rules/evaluation";
import { EMPTY_FACTS } from "@/lib/facts";
import { SAMPLES } from "@/lib/sample-list";
import type { Extraction, Requirement } from "@/lib/schema";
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

type Score = { found: number; labelled: number; extracted: number; pages: number; exemptions: number; labelledExemptions: number; verdicts: number; cases: number; questions: number; seconds: number };

async function score(slug: string, hash: string): Promise<Score> {
  const [bytes, golden] = await Promise.all([loadPdf(slug), loadGolden(slug)]);
  const { extraction: truth } = await extractionFromLabels(hash, bytes, golden);
  const started = Date.now();
  const { extraction } = await runExtraction({ bytes, hash });
  const seconds = Math.round((Date.now() - started) / 1000);
  await writeFile(`eval-${slug}.json`, JSON.stringify(extraction, null, 1));

  const pairs = truth.requirements.flatMap((label) => {
    const hit = extraction.requirements.find((item) => sameRule(label, item));
    return hit ? [{ label, hit }] : [];
  });
  const real = extraction.requirements.filter((item) => truth.requirements.some((label) => sameRule(label, item))).length;
  const idOf = (id: string) => pairs.find(({ label }) => label.id === id)?.hit.id;
  const verdicts = golden.cases.filter((item) => evaluate({ extraction, facts: caseFacts(extraction, item.facts, idOf) }).verdict === item.verdict).length;
  const missed = truth.requirements.filter((label) => !pairs.some((pair) => pair.label === label)).map((label) => label.summary);
  if (missed.length) console.log(`${slug} missed: ${missed.join(" | ")}`);
  console.log(`${slug}: ${real} of ${extraction.requirements.length} extracted rules are in the labels`);
  return {
    found: pairs.length, labelled: truth.requirements.length, extracted: extraction.requirements.length, seconds, verdicts, cases: golden.cases.length,
    pages: pairs.filter(({ label, hit }) => hit.pages.some((page) => label.pages.includes(page))).length,
    exemptions: pairs.reduce((sum, { label, hit }) => sum + label.exemptions.filter((e) => hit.exemptions.some((other) => other.who === e.who && other.citation === "verified")).length, 0),
    labelledExemptions: truth.requirements.reduce((sum, item) => sum + item.exemptions.length, 0),
    questions: firstRound(extraction),
  };
}

const firstRound = (extraction: Extraction) => evaluate({ extraction, facts: EMPTY_FACTS }).questions.length;

const scores = await Promise.all(SAMPLES.map(({ slug, hash }) => score(slug, hash)));
const sum = (key: keyof Score) => scores.reduce((total, item) => total + item[key], 0);
console.table({
  "Rules found": `${sum("found")} of ${sum("labelled")}`,
  "On the right page": `${sum("pages")} of ${sum("found")}`,
  "Exemptions found": `${sum("exemptions")} of ${sum("labelledExemptions")}`,
  "Verdicts right": `${sum("verdicts")} of ${sum("cases")}`,
  "First-round questions, most": Math.max(...scores.map((item) => item.questions)),
  "Slowest run": `${Math.max(...scores.map((item) => item.seconds))} s`,
});

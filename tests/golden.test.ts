import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { evaluate } from "@/lib/rules/evaluation";
import { describeRules } from "@/lib/rules/rule-rows";
import { verdictHeadline } from "@/lib/headline";
import { SAMPLES } from "@/lib/sample-list";
import { sampleExtraction, samplePages } from "@/lib/samples";
import { applyAnswer } from "@/lib/facts";
import { matchSpans } from "@/lib/pdf/match-spans";
import { caseFacts, extractionFromLabels, loadGolden, loadPdf } from "../scripts/golden.mts";

const NOW = new Date("2025-03-01T10:00:00+05:30");

describe.each(SAMPLES)("$slug", ({ slug, hash, facts }) => {
  test("PDF, labels and shipped sample agree", async () => {
    const bytes = await loadPdf(slug);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(hash);
    const { extraction } = await extractionFromLabels(hash, bytes, await loadGolden(slug));
    expect(extraction.requirements.every((item) => item.citation === "verified" && item.exemptions.every((e) => e.citation === "verified"))).toBe(true);
    const shipped = (await sampleExtraction(hash))!;
    expect((await samplePages(hash))).toHaveLength(shipped.meta.pageCount);
  });

  test("reaches the right verdict for each labelled seller", async () => {
    const golden = await loadGolden(slug);
    const { extraction } = await extractionFromLabels(hash, await loadPdf(slug), golden);
    const verdicts = golden.cases.map((item) => evaluate({ extraction, facts: caseFacts(extraction, item.facts), now: NOW }).verdict);
    expect(verdicts).toEqual(golden.cases.map((item) => item.verdict));
  });

  test("the sample seller starts undecided, with at most five questions", async () => {
    const extraction = (await sampleExtraction(hash))!;
    const evaluation = evaluate({ extraction, facts, now: NOW });
    expect(evaluation.verdict).toBe("cannot_determine");
    expect(evaluation.questions.length).toBeGreaterThan(0);
    expect(evaluation.questions.length).toBeLessThanOrEqual(5);
  });
});

test("the Mumbai story: short on paper, exempt after one answer", async () => {
  const sample = SAMPLES[0];
  const extraction = (await sampleExtraction(sample.hash))!;
  const before = evaluate({ extraction, facts: sample.facts, now: NOW });
  expect(verdictHeadline(before)).toEqual({ lead: "Not eligible on paper.", punch: "But 3 rules have exemptions." });
  expect(before.questions[0].field).toBe("msme");
  expect(describeRules(extraction.requirements)).toBe("10 rules: 5 deciding, 5 routine");
  expect(before.score).toMatchObject({ deciding: 5, routine: 5 });
  const after = evaluate({ extraction, facts: applyAnswer(sample.facts, "msme", "micro"), now: NOW });
  expect(after.score).toMatchObject({ met: 3, deciding: 5, routine: 5 });
  expect(after.score.exemptionsUsed).toEqual(["R01", "R02", "R03"]);
  expect(after.questions.map((item) => item.field)).not.toContain("startupRecognised");
});

describe("matchSpans", () => {
  const spans = ["Annual Turnover of the", "bidder (For 3 Years)", "500 Lakh (s)", "Something else"];
  test("finds an exact run", () => expect(matchSpans("Turnover of the bidder", spans)).toEqual([0, 1]));
  test("falls back to the densest cluster", () => expect(matchSpans("Annual Turnover bidder 500 Lakh", spans)).toEqual([0, 1, 2]));
  test("gives up on text that isn't there", () => expect(matchSpans("completely different clause wording", spans)).toEqual([]));
});

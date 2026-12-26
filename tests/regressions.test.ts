import { describe, expect, test } from "vitest";
import { mergeRequirements, toMeta } from "@/lib/agent/assemble";
import { RawExtractionSchema } from "@/lib/agent/raw-schema";
import { applyAnswer, isAnswered } from "@/lib/facts";
import { clientOf } from "@/lib/ratelimit";
import { evaluate } from "@/lib/rules/evaluation";
import type { BusinessFacts, Requirement } from "@/lib/schema";
import { exemption, extraction, facts, NOW, requirement, turnover, TURNOVER_RULE } from "./helpers";

const run = (rules: Requirement[], value: BusinessFacts, meta = {}) => evaluate({ extraction: extraction(rules, meta), facts: value, now: NOW });
const both = { msme: { udyamRegistered: true, category: "micro" as const }, turnover: turnover(1e6, 1e6, 1e6) };

test("not knowing one more year keeps the turnover already entered", () => {
  const after = applyAnswer(facts({ turnover: turnover(1, 2, 3) }), "turnover", undefined);
  expect(after.turnover).toHaveLength(3);
  expect(isAnswered(after, "turnover")).toBe(true);
});

describe("a relaxed figure the bidder misses", () => {
  const rule = requirement(TURNOVER_RULE, { exemptions: [exemption("mse", { effect: "relaxed", relaxedTo: { ...TURNOVER_RULE, amountInr: 2_000_000 } as never }), exemption("startup")] });
  test("doesn't hide a waiver", () => {
    expect(run([rule], facts({ ...both, startupRecognised: true })).assessments[0]).toMatchObject({ status: "met_by_exemption", exemptionIndex: 1 });
  });
  test("leaves the other exemption to be asked about", () => {
    const { verdict, questions } = run([rule], facts(both));
    expect(verdict).toBe("cannot_determine");
    expect(questions[0].field).toBe("startupRecognised");
  });
  test("blocks once nothing else is open", () => {
    const { verdict, assessments } = run([rule], facts({ ...both, startupRecognised: false }));
    expect(verdict).toBe("not_eligible");
    expect(assessments[0].reason).toContain("₹20 lakh");
  });
});

describe("one rule stated twice", () => {
  const share = (pctOfEstimate: number) => requirement({ kind: "min_amount", field: "turnover", pctOfEstimate, aggregate: "average", years: 3 });
  const estimate = { estimatedValueInr: 10_000_000 };
  const at = (amount: number) => facts({ turnover: turnover(amount, amount, amount) });
  test.each([[[30, 50]], [[50, 30]]])("shares %j: only the stricter one settles it", ([a, b]) => {
    const merged = mergeRequirements([share(a), share(b)]);
    expect([2e6, 3.5e6, 5e6].map((amount) => run(merged, at(amount), estimate).assessments[0].status)).toEqual(["not_met", "unclear", "met"]);
  });
  test.each([[true], [false]])("a rupee figure against a share, share first: %s", (shareFirst) => {
    const rules = [share(30), requirement(TURNOVER_RULE)];
    const merged = mergeRequirements(shareFirst ? rules : rules.reverse());
    expect([2e6, 3.5e6, 5e6].map((amount) => run(merged, at(amount), estimate).assessments[0].status)).toEqual(["not_met", "unclear", "met"]);
  });
});

test("ticking one undertaking leaves the others open", () => {
  const paper = (id: string) => requirement({ kind: "document", docType: "undertaking" }, { id, summary: `Undertaking ${id}.` });
  const rules = [paper("R01"), paper("R02")];
  const [first] = run(rules, facts()).checklist;
  const after = run(rules, applyAnswer(facts(), first.field, true));
  expect(after.checklist.map((item) => item.state)).toEqual(["have", "unknown"]);
  expect(after.assessments.map((item) => item.status)).toEqual(["met", "missing_info"]);
});

test("the estimate takes its unit from the table heading", () => {
  const raw = RawExtractionSchema.parse({ title: "T", requirements: [], estimatedValue: "250", estimatedValueUnit: "lakh", emd: "5", emdUnit: "lakh" });
  expect(toMeta(raw, { pageTexts: [""], scannedPages: [], pageLabels: {}, languages: ["en"] } as never)).toMatchObject({ estimatedValueInr: 25_000_000, emdInr: 500_000 });
});

test("one IPv6 customer counts as one client", () => {
  expect(clientOf("2001:db8:0:0:1:2:3:4")).toBe(clientOf("2001:0db8::9"));
  expect(clientOf("2001:db8:0:1::1")).not.toBe(clientOf("2001:db8::1"));
  expect(clientOf("10.0.0.1")).toBe("10.0.0.1");
});

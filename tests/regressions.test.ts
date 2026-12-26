import { describe, expect, test } from "vitest";
import { isRealRule, mergeRequirements, toMeta, toRequirement } from "@/lib/agent/assemble";
import { applyGemFields, grantEmdWaiver, grantGemFields, readGemFields, readReservation } from "@/lib/agent/gem-fields";
import { RawExtractionSchema, RawRequirementSchema } from "@/lib/agent/raw-schema";
import { resolveReferences } from "@/lib/agent/resolve-references";
import { createTracer } from "@/lib/agent/trace";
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

describe("a waiver that names a group of rules", () => {
  const works = requirement({ kind: "similar_works", options: [{ count: 1, minInr: 1 }], withinYears: 3 }, { summary: "Similar work." });
  const years = (quote: string, citation = "verified" as const) => requirement({ kind: "min_years_experience", years: 3 }, { exemptions: [exemption("mse", { quote, citation })] });
  test("covers every rule in the group, once", () => {
    const [first, second, turnoverRule] = mergeRequirements([years('exempted from "Experience Criteria"'), works, requirement(TURNOVER_RULE)]);
    expect([first, second, turnoverRule].map((item) => item.exemptions.length)).toEqual([1, 1, 0]);
  });
  test("stays put when the words are narrower or on no page", () => {
    expect(mergeRequirements([years("exempted from years of experience"), works])[1].exemptions).toEqual([]);
    expect(mergeRequirements([years("Experience Criteria", "unverified" as never), works])[1].exemptions).toEqual([]);
  });
});

describe("alternatives read as separate rules", () => {
  const work = (count: number, minInr: number, pages = [7]) => requirement({ kind: "similar_works", options: [{ count, minInr }], withinYears: 3 }, { summary: `${count} works.`, pages });
  test("are joined into one", () => {
    const [joined, ...rest] = mergeRequirements([work(3, 1e6), work(2, 15e5), work(1, 3e6)]);
    expect(rest).toEqual([]);
    expect(joined.rule).toMatchObject({ options: [{ count: 3 }, { count: 2 }, { count: 1 }] });
    expect(joined.summary).toBe("Similar works in the last 3 years: 3 worth ₹10 lakh, or 2 worth ₹15 lakh, or 1 worth ₹30 lakh.");
  });
  test("but two demands that add up stay separate", () => {
    expect(mergeRequirements([work(3, 3e6), work(1, 1e6)])).toHaveLength(2);
    expect(mergeRequirements([work(3, 1e6), work(1, 3e6, [9])])).toHaveLength(2);
    const noValue = requirement({ kind: "similar_works", options: [{ count: 5 }], withinYears: 3 }, { summary: "5 projects.", pages: [7] });
    expect(mergeRequirements([noValue, work(3, 1e6)])).toHaveLength(2);
  });
});

describe("rules that can't be right", () => {
  const raw = (rule: object, quote: string) => toRequirement(RawRequirementSchema.parse({ category: "other", summary: "A rule.", quote, rule }), 0, { pageTexts: [quote], scannedPages: [] }, []);
  test("a stray clause doesn't pass as a blacklisting rule", () => {
    const rule = { kind: "boolean", field: "notBlacklisted", expected: true };
    expect(raw(rule, "The Seller shall not assign the Contract").rule.kind).toBe("freeform");
    expect(raw(rule, "The bidder must not be black-listed by any department").rule.kind).toBe("boolean");
  });
  test("options that contradict each other are sent back for another look, then left to the seller", async () => {
    const option = (count: number, amount: string) => ({ count, amount, unit: "lakh" });
    const bad = raw({ kind: "similar_works", years: 3, options: [option(3, "30"), option(1, "30")] }, "Similar works as listed in the schedule");
    expect(bad.pointsTo).toContain("table");
    expect(raw({ kind: "similar_works", years: 3, options: [option(3, "10"), option(1, "30")] }, "Similar works as listed").pointsTo).toBeUndefined();
    const [settled] = await resolveReferences({ requirements: [{ ...bad, mandatory: false }], inspection: {} as never, tracer: createTracer() });
    expect(settled.rule.kind).toBe("freeform");
  });
});

describe("GeM relaxations", () => {
  const quote = 'the bidder shall be relaxed from the eligibility criteria of "Bidder Turnover"';
  const read = (field: string) => toRequirement(RawRequirementSchema.parse({
    category: "turnover", summary: "Turnover.", quote: "Turnover of 50 lakh required", rule: { kind: "min_amount", field: "turnover", amount: "50", unit: "lakh" },
    exemptions: [{ who: "mse", effect: "relaxed", quote }],
  }), 0, { pageTexts: [`Turnover of 50 lakh required. ${field} ${quote}`], scannedPages: [] }, []);
  const small = facts({ msme: { udyamRegistered: true, category: "micro" }, turnover: turnover(1e6, 1e6, 1e6) });
  test("a complete one is a waiver", () => {
    const rule = read("MSE Relaxation for Years Of Experience and Turnover Yes | Complete");
    expect(rule.exemptions[0].effect).toBe("waived");
    expect(run([rule], small).assessments[0].status).toBe("met_by_exemption");
  });
  test("one without a figure is unclear, never a rejection", () => {
    const rule = read("MSE Relaxation for Turnover Yes | Partial. Startup Relaxation for Turnover Yes | Complete");
    expect(rule.exemptions[0].effect).toBe("relaxed");
    expect(run([rule], small).verdict).toBe("cannot_determine");
  });
});

describe("GeM exemption fields overrule the model", () => {
  const field = (text: string) => readGemFields([text]);
  test("are read through the Hindi between label and answer", () => {
    expect(field("MSE Exemption for Years of Experience and Turnover/ अनुभव No Startup Exemption for Turnover/ छूट Yes | Complete")).toMatchObject([
      { who: "mse", experience: true, turnover: true, answer: "no" }, { who: "startup", experience: false, turnover: true, answer: "complete" },
    ]);
  });
  test("a printed No removes the exemption, only for what the field covers", () => {
    const no = field("MSE Exemption for Turnover No");
    expect(applyGemFields(TURNOVER_RULE, [exemption("mse"), exemption("startup")], no).map((item) => item.who)).toEqual(["startup"]);
    expect(applyGemFields({ kind: "min_years_experience", years: 3 }, [exemption("mse")], no)).toHaveLength(1);
  });
  test("a printed Yes | Complete adds the exemption the model missed, with the field as its quote", () => {
    const fields = field("Bid Details MSE Relaxation for Years Of Experience\nand Turnover\n\nYes | Complete");
    const works = { kind: "similar_works" as const, options: [{ count: 1, pctOfEstimate: 80 }], withinYears: 3 };
    expect(grantGemFields(works as never, [], fields)).toMatchObject([{ who: "mse", effect: "waived", pages: [1], quote: "MSE Relaxation for Years Of Experience and Turnover" }]);
    expect(grantGemFields(works as never, [exemption("mse")], fields)).toHaveLength(1);
    expect(grantGemFields({ kind: "freeform", text: "An office" }, [], fields)).toEqual([]);
    expect(grantGemFields(TURNOVER_RULE, [], field("MSE Relaxation for Turnover Yes"))).toEqual([]);
  });
  test("an exemption whose own quote says No is dropped, even on a scan with no page text", () => {
    const refused = { ...exemption("mse"), quote: "MSE Relaxation for Years of Experience and Turnover: No", citation: "scanned" as const };
    expect(applyGemFields({ kind: "min_years_experience", years: 3 }, [refused], [])).toEqual([]);
    expect(applyGemFields(TURNOVER_RULE, [{ ...refused, quote: "MSE Relaxation for Turnover: Yes | Complete" }], [])).toHaveLength(1);
  });
  test("a form's lead-in and its split office fields don't become extra questions", () => {
    const pages = { pageTexts: ["Past Experience of Similar Services required Yes. 3 works of 40%. Is Geographical presence of the registered office required Yes. Name of states/ UT for geographical presence is required West Bengal"], scannedPages: [] };
    const read = (quote: string, rule: object) => toRequirement(RawRequirementSchema.parse({ category: "other", summary: quote, quote, rule }), 0, pages, []);
    const merged = mergeRequirements([
      read("Past Experience of Similar Services required Yes", { kind: "freeform" }), read("3 works of 40%", { kind: "similar_works", years: 3, options: [{ count: 3, pctOfEstimate: 40 }] }),
      read("Is Geographical presence of the registered office required Yes", { kind: "freeform" }), read("Name of states/ UT for geographical presence is required West Bengal", { kind: "freeform" }),
    ]);
    expect(merged.map((item) => item.rule.kind)).toEqual(["similar_works", "freeform"]);
    expect(merged[1].summary).toContain("West Bengal");
  });
  test("the standard bid security waiver is read in code and shuts traders out", () => {
    const page = "EMD EXEMPTION: ... Under MSE category, only manufacturers for goods and\nService Providers for Services are eligible for exemption from EMD. Traders are excluded from the purview";
    expect(grantEmdWaiver({ kind: "document", docType: "emd_proof" }, [], ["", page])).toMatchObject([{ who: "mse", pages: [2], excludedRoles: ["reseller", "authorised_dealer"] }]);
    expect(grantEmdWaiver(TURNOVER_RULE, [], ["", page])).toEqual([]);
  });
  test("preferences and shares of quantity aren't eligibility rules", () => {
    const parse = (quote: string, rule: object) => RawRequirementSchema.parse({ category: "other", summary: "A rule.", quote, rule });
    expect(isRealRule(parse("Traders are excluded from the purview of this Policy", { kind: "one_of", field: "supplierRole", allowed: ["oem"] }))).toBe(false);
    expect(isRealRule(parse("reserved for Micro and Small Enterprises. Traders are excluded", { kind: "boolean", field: "isMse", expected: true }))).toBe(true);
    expect(isRealRule(parse("a bidder of a country which shares a land border with India", { kind: "freeform" }))).toBe(false);
    const quote = "supplied same products for 50% of bid quantity";
    expect(toRequirement(parse(quote, { kind: "similar_works", years: 3, options: [{ count: 1, pctOfEstimate: 50 }] }), 0, { pageTexts: [quote], scannedPages: [] }, []).rule.kind).toBe("freeform");
  });
});

test("an office in the buyer's state is a rule, not just a paper", () => {
  const read = (quote: string) => toRequirement(RawRequirementSchema.parse({ category: "technical_capacity", summary: quote, quote, rule: { kind: "document", docType: "office_proof" } }), 0, { pageTexts: [quote], scannedPages: [] }, []).rule.kind;
  expect(read("An office of the Service Provider must be located in the state of Consignee.")).toBe("freeform");
  expect(read("Upload address proof of the registered office.")).toBe("document");
});

test("the manufacturer's turnover isn't checked against the seller's", () => {
  const read = (summary: string) => toRequirement(RawRequirementSchema.parse({ category: "turnover", summary, quote: summary, rule: { kind: "min_amount", field: "turnover", amount: "100", unit: "lakh" } }), 0, { pageTexts: [summary], scannedPages: [] }, []).rule.kind;
  expect(read("OEM average annual turnover of 100 lakh.")).toBe("freeform");
  expect(read("Bidder average annual turnover of 100 lakh.")).toBe("min_amount");
});

test("a bid reserved for small enterprises is read in code, across line breaks, and merges with the model's own", () => {
  const pages = ["Page one", "Procurement under this bid is reserved for\npurchase from Micro and Small Enterprises whose credentials are validated"];
  const [raw] = readReservation(pages);
  expect(raw).toMatchObject({ page: 2, rule: { field: "isMse" } });
  const rule = toRequirement(raw, 0, { pageTexts: pages, scannedPages: [] }, []);
  expect(rule.citation).toBe("verified");
  expect(mergeRequirements([rule, rule])).toHaveLength(1);
  expect(readReservation(["Purchase preference will be given to Micro and Small Enterprises"])).toEqual([]);
});

import { describe, expect, test } from "vitest";
import type { Rule } from "@/lib/schema";
import { assessRequirement } from "@/lib/rules/assess";
import { evaluateRule, judgementKey } from "@/lib/rules/evaluate";
import { CLOSING, exemption, EXPERIENCE_RULE, facts, HASH, requirement, turnover, TURNOVER_RULE } from "./helpers";

const ctx = { hash: HASH, meta: {}, closing: CLOSING, judgements: {} };
const check = (rule: Rule, value = facts(), context = ctx) => evaluateRule(requirement(rule), value, context);
const LAKH = 100_000;

describe("turnover", () => {
  test("average", () => {
    expect(check(TURNOVER_RULE, facts({ turnover: turnover(40 * LAKH, 50 * LAKH, 60 * LAKH) })).status).toBe("met");
    const short = check(TURNOVER_RULE, facts({ turnover: turnover(30 * LAKH, 40 * LAKH, 44 * LAKH) }));
    expect(short).toMatchObject({ status: "not_met", reason: "You need ₹50 lakh average turnover over 2022-23 to 2024-25; you have ₹38 lakh." });
  });
  test("each year, best year and total", () => {
    const value = facts({ turnover: turnover(40 * LAKH, 60 * LAKH, 70 * LAKH) });
    expect(check({ ...TURNOVER_RULE, aggregate: "each" } as Rule, value).status).toBe("not_met");
    expect(check({ ...TURNOVER_RULE, aggregate: "best_of" } as Rule, value).status).toBe("met");
    expect(check({ ...TURNOVER_RULE, aggregate: "sum" } as Rule, value).status).toBe("met");
  });
  test("names the missing years", () => {
    expect(check(TURNOVER_RULE, facts({ turnover: turnover(50 * LAKH) }))).toMatchObject({ status: "missing_info", needs: ["turnover"], reason: "Depends on your turnover for 2022-23, 2023-24." });
  });
  test("years before the business existed count as zero unless the tender says otherwise", () => {
    const young = [{ fy: "2022-23", amountInr: 0, audited: true, notStarted: true }, { fy: "2023-24", amountInr: 0, audited: true, notStarted: true }, { fy: "2024-25", amountInr: 60 * LAKH, audited: true }];
    expect(check(TURNOVER_RULE, facts({ turnover: young })).status).toBe("not_met");
    expect(check({ ...TURNOVER_RULE, averageSinceIncorporation: true } as Rule, facts({ turnover: young })).status).toBe("met");
  });
  test("share of the estimate, and a question when there is no estimate", () => {
    const rule: Rule = { kind: "min_amount", field: "turnover", pctOfEstimate: 30, aggregate: "average", years: 3 };
    const value = facts({ turnover: turnover(30 * LAKH, 30 * LAKH, 30 * LAKH) });
    expect(check(rule, value, { ...ctx, meta: { estimatedValueInr: 100 * LAKH } } as typeof ctx).status).toBe("met");
    expect(check(rule, value)).toMatchObject({ status: "missing_info", needs: [`custom:${HASH.slice(0, 8)}:R01`] });
  });
  test("I don't know becomes unclear with a tip", () => {
    expect(check(TURNOVER_RULE, facts({ unknown: ["turnover"] }))).toMatchObject({ status: "unclear", needs: [], fix: expect.stringContaining("balance sheet") });
  });
});

describe("similar works", () => {
  const rule: Rule = { kind: "similar_works", withinYears: 3, options: [{ count: 3, minInr: 10 * LAKH }, { count: 2, minInr: 15 * LAKH }, { count: 1, minInr: 30 * LAKH }] };
  const work = (valueInr: number, completedOn = "2024-06-01", title = "Catering") => ({ title, client: "PWD", valueInr, completedOn, clientType: "govt" as const });
  test("any option is enough and is named", () => {
    expect(check(rule, facts({ pastWorks: [work(16 * LAKH), work(20 * LAKH)] }))).toMatchObject({ status: "met", reason: expect.stringContaining("2 works of at least ₹15 lakh each") });
  });
  test("old and unfinished work does not count", () => {
    expect(check(rule, facts({ pastWorks: [work(50 * LAKH, "2021-12-01"), work(50 * LAKH, "2027-01-01")] })).status).toBe("not_met");
  });
  test("a doubtful match is unclear, never met", () => {
    const judgements = { [judgementKey(undefined, "Catering")]: { similar: true, confidence: 0.6, reason: "vague" } };
    expect(check(rule, facts({ pastWorks: [work(40 * LAKH)] }), { ...ctx, judgements }).status).toBe("unclear");
  });
  test("work the model rules out does not count", () => {
    const judgements = { [judgementKey(undefined, "Catering")]: { similar: false, confidence: 0.95, reason: "different" } };
    expect(check(rule, facts({ pastWorks: [work(40 * LAKH)] }), { ...ctx, judgements })).toMatchObject({ status: "not_met", decidedBy: "model" });
  });
});

describe("other rules", () => {
  test("supplier role", () => {
    const rule: Rule = { kind: "one_of", field: "supplierRole", allowed: ["oem", "authorised_dealer"] };
    expect(check(rule).needs).toEqual(["supplierRole"]);
    expect(check(rule, facts({ supplierRole: "oem" })).status).toBe("met");
    expect(check(rule, facts({ supplierRole: "reseller" })).status).toBe("not_met");
  });
  test("years in business are counted at closing", () => {
    expect(check({ kind: "min_years_in_business", years: 3 }, facts({ incorporatedOn: "2023-03-02" })).status).toBe("met");
    expect(check({ kind: "min_years_in_business", years: 3 }, facts({ incorporatedOn: "2023-03-04" })).status).toBe("not_met");
  });
  test("net worth", () => {
    const rule: Rule = { kind: "min_amount", field: "net_worth", amountInr: LAKH, aggregate: "average", years: 1 };
    expect(check(rule).needs).toEqual(["netWorthInr"]);
    expect(check(rule, facts({ netWorthInr: -5 })).status).toBe("not_met");
  });
  test("documents expire and age", () => {
    const rule: Rule = { kind: "document", docType: "solvency_certificate", maxAgeMonths: 6 };
    const doc = (extra: object) => facts({ documents: [{ type: "solvency_certificate", have: true, ...extra }] });
    expect(check(rule, doc({ issuedOn: "2025-12-01" })).status).toBe("met");
    expect(check(rule, doc({ issuedOn: "2025-06-01" })).status).toBe("not_met");
    expect(check(rule, doc({ validUntil: "2026-02-25" })).status).toBe("not_met");
    expect(check(rule, facts({ documents: [{ type: "solvency_certificate", have: false }] })).status).toBe("not_met");
  });
  test("joint venture bans expect a no", () => {
    expect(check({ kind: "boolean", field: "isJointVenture", expected: false }, facts({ isJointVenture: false })).status).toBe("met");
  });
});

describe("exemptions", () => {
  const rule = requirement(TURNOVER_RULE, { exemptions: [exemption("mse"), exemption("startup")] });
  const low = turnover(LAKH, LAKH, LAKH);
  test("asked about before the rule's own facts", () => {
    expect(assessRequirement(rule, facts(), ctx)).toMatchObject({ status: "missing_info", exemptionPending: true, needs: ["msme", "startupRecognised"] });
  });
  test.each(["micro", "small"] as const)("a %s enterprise is exempt", (category) => {
    expect(assessRequirement(rule, facts({ msme: { udyamRegistered: true, category } }), ctx).status).toBe("met_by_exemption");
  });
  test("a medium enterprise is not an MSE", () => {
    const value = facts({ msme: { udyamRegistered: true, category: "medium" }, startupRecognised: false, turnover: low });
    expect(assessRequirement(rule, value, ctx).status).toBe("not_met");
  });
  test("a startup is not exempt where only MSEs are", () => {
    const mseOnly = requirement(EXPERIENCE_RULE, { exemptions: [exemption("mse")] });
    const value = facts({ startupRecognised: true, msme: { udyamRegistered: false }, experienceYears: 1 });
    expect(assessRequirement(mseOnly, value, ctx).status).toBe("not_met");
  });
  test("short but maybe exempt is not a blocker yet", () => {
    expect(assessRequirement(rule, facts({ turnover: low }), ctx)).toMatchObject({ status: "not_met", exemptionPending: true });
  });
  test("an exemption whose quote is on no page is ignored", () => {
    const fake = requirement(TURNOVER_RULE, { exemptions: [exemption("mse", { citation: "unverified" })] });
    expect(assessRequirement(fake, facts({ msme: { udyamRegistered: true, category: "micro" }, turnover: low }), ctx).status).toBe("not_met");
  });
  test("traders can be shut out", () => {
    const emd = requirement(EXPERIENCE_RULE, { exemptions: [exemption("mse", { excludedRoles: ["reseller"] })] });
    const msme = { udyamRegistered: true, category: "micro" as const };
    expect(assessRequirement(emd, facts({ msme }), ctx).needs).toEqual(["supplierRole"]);
    expect(assessRequirement(emd, facts({ msme, supplierRole: "reseller", experienceYears: 0 }), ctx).status).toBe("not_met");
    expect(assessRequirement(emd, facts({ msme, supplierRole: "service_provider" }), ctx).status).toBe("met_by_exemption");
  });
  test("a relaxed rule still has to be met", () => {
    const relaxed = requirement(EXPERIENCE_RULE, { exemptions: [exemption("mse", { effect: "relaxed", relaxedTo: { kind: "min_years_experience", years: 1 } })] });
    const msme = { udyamRegistered: true, category: "small" as const };
    expect(assessRequirement(relaxed, facts({ msme, experienceYears: 1 }), ctx).status).toBe("met_by_exemption");
    expect(assessRequirement(relaxed, facts({ msme, experienceYears: 0 }), ctx).status).toBe("not_met");
  });
});

test("conflicting figures are unclear only between the two", () => {
  const loose = { rule: { ...TURNOVER_RULE, amountInr: 40 * LAKH } as Rule, quote: "", pages: [4] };
  const rule = requirement(TURNOVER_RULE, { conflict: loose });
  const at = (lakh: number) => assessRequirement(rule, facts({ turnover: turnover(lakh * LAKH, lakh * LAKH, lakh * LAKH) }), ctx).status;
  expect([at(55), at(45), at(35)]).toEqual(["met", "unclear", "not_met"]);
});

import { describe, expect, test } from "vitest";
import { draftCoverLetter, findPlaceholders } from "@/lib/cover-letter";
import { applyAnswer, clearFact, EMPTY_FACTS, isAnswered } from "@/lib/facts";
import type { Requirement } from "@/lib/schema";
import { evaluate } from "@/lib/rules/evaluation";
import { exemption, EXPERIENCE_RULE, extraction, facts, HASH, NOW, requirement, turnover, TURNOVER_RULE } from "./helpers";

const run = (requirements: Requirement[], value = facts(), meta = {}, lotId?: string) =>
  evaluate({ extraction: extraction(requirements, meta), facts: value, lotId, now: NOW });
const gst = (id: string, extra = {}) => requirement({ kind: "boolean", field: "gstRegistered", expected: true }, { id, ...extra });
const docs = (...types: string[]) => types.map((type) => ({ type, have: true })) as NonNullable<Parameters<typeof facts>[0]>["documents"];
const exempt = { exemptions: [exemption("mse"), exemption("startup")] };
const micro = { udyamRegistered: true, category: "micro" as const };

describe("verdict", () => {
  test("no rules means no score", () => expect(run([]).verdict).toBe("no_criteria_found"));
  test("one knockout beats a high score", () => {
    const met = Array.from({ length: 9 }, (_, i) => gst(`R0${i + 1}`));
    const result = run([...met, requirement(EXPERIENCE_RULE, { id: "R10" })], facts({ gstRegistered: true, experienceYears: 0 }));
    expect(result).toMatchObject({ verdict: "not_eligible", score: { met: 9, deciding: 10, blockers: ["R10"] } });
  });
  test("missing facts mean we can't tell yet", () => expect(run([gst("R01")]).verdict).toBe("cannot_determine"));
  test("eligible only once the papers are ready", () => {
    expect(run([gst("R01")], facts({ gstRegistered: true })).verdict).toBe("eligible_with_gaps");
    expect(run([gst("R01")], facts({ gstRegistered: true, documents: docs("gst_certificate") })).verdict).toBe("eligible");
  });
  test("unverified rules stay out until confirmed; scanned rules stay in", () => {
    const failing = facts({ experienceYears: 0 });
    expect(run([requirement(EXPERIENCE_RULE, { citation: "unverified" })], failing).verdict).toBe("eligible_with_gaps");
    expect(run([requirement(EXPERIENCE_RULE, { citation: "unverified" })], { ...failing, confirmed: [`${HASH.slice(0, 8)}:R01`] }).verdict).toBe("not_eligible");
    expect(run([requirement(EXPERIENCE_RULE, { citation: "scanned" })], failing).verdict).toBe("not_eligible");
  });
  test("optional gaps never block", () => expect(run([requirement(EXPERIENCE_RULE, { mandatory: false })], facts({ experienceYears: 0 })).verdict).not.toBe("not_eligible"));
  test("a routine declaration only counts when it can't be made", () => {
    const rule = requirement({ kind: "boolean", field: "notBlacklisted", expected: true }, { standard: true });
    expect(run([rule]).verdict).toBe("eligible_with_gaps");
    expect(run([rule], facts({ declarations: { notBlacklisted: false } })).verdict).toBe("not_eligible");
  });
  test("the deciding total never moves, whatever the seller answers", () => {
    const rules = [requirement(TURNOVER_RULE, exempt), gst("R02"), requirement({ kind: "boolean", field: "notBlacklisted", expected: true }, { id: "R03", standard: true }), requirement({ kind: "document", docType: "emd_proof" }, { id: "R04" })];
    const answers = [facts(), facts({ turnover: turnover(1, 1, 1) }), facts({ turnover: turnover(1, 1, 1), msme: micro }), facts({ declarations: { notBlacklisted: false }, gstRegistered: false })];
    expect(answers.map((value) => run(rules, value).score).map(({ deciding, routine }) => [deciding, routine])).toEqual([[2, 2], [2, 2], [2, 2], [2, 2]]);
    expect(run(rules, answers[1]).score).toMatchObject({ shortOnPaper: 1, blockers: [] });
    expect(run(rules, answers[3]).score.blockers).toEqual(["R02", "R03"]);
  });
  test("exemption path: short on turnover, eligible as an MSE, certificate on the checklist", () => {
    const rules = [requirement(TURNOVER_RULE, exempt), requirement(EXPERIENCE_RULE, { id: "R02", ...exempt })];
    const result = run(rules, facts({ msme: micro, turnover: turnover(1, 1, 1), experienceYears: 1 }));
    expect(result.verdict).toBe("eligible_with_gaps");
    expect(result.score.exemptionsUsed).toEqual(["R01", "R02"]);
    expect(result.checklist).toMatchObject([{ type: "udyam_certificate", state: "unknown", for: ["R01", "R02"] }]);
    expect(result.questions.map((q) => q.field)).toEqual(["doc:udyam_certificate"]);
  });
});

describe("lots", () => {
  const meta = { lots: [{ id: "1", title: "Lot 1" }, { id: "2", title: "Lot 2" }] };
  const rules = [requirement(EXPERIENCE_RULE, { lotId: "1" }), gst("R02", { lotId: "2" })];
  test("asks for the lot first", () => expect(run(rules, facts(), meta)).toMatchObject({ needsLot: true, verdict: "cannot_determine", questions: [] }));
  test("each lot has its own verdict", () => {
    const value = facts({ experienceYears: 0, gstRegistered: true });
    expect(run(rules, value, meta, "1").verdict).toBe("not_eligible");
    expect(run(rules, value, meta, "2").verdict).toBe("eligible_with_gaps");
  });
});

describe("questions", () => {
  test("the fact that settles most rules comes first", () => {
    const result = run([gst("R01"), requirement(TURNOVER_RULE, { id: "R02", ...exempt }), requirement(EXPERIENCE_RULE, { id: "R03", ...exempt })]);
    expect(result.questions.map((q) => q.field)).toEqual(["msme", "startupRecognised", "gstRegistered"]);
    expect(result.questions[0]).toMatchObject({ unlocks: ["R02", "R03"], quote: "shall be exempted", pages: [3] });
  });
  test("never repeats an answered or unknown field", () => {
    const rules = [gst("R01"), requirement(EXPERIENCE_RULE, { id: "R02" })];
    expect(run(rules, facts({ gstRegistered: true, unknown: ["experienceYears"] })).questions).toEqual([]);
  });
  test("asks nothing once a blocker is certain", () =>
    expect(run([gst("R01"), requirement(EXPERIENCE_RULE, { id: "R02" })], facts({ gstRegistered: false })).questions).toEqual([]));
  test("names the exact turnover years", () =>
    expect(run([requirement(TURNOVER_RULE)]).questions[0].years).toEqual(["2022-23", "2023-24", "2024-25"]));
  test("at most five at a time", () => {
    const rules = Array.from({ length: 8 }, (_, i) => requirement({ kind: "freeform", text: "x" }, { id: `R0${i + 1}` }));
    expect(run(rules).questions).toHaveLength(5);
  });
});

test("deadlines are sorted, and closed ones flagged", () => {
  const dates = [
    { label: "End", kind: "bid_closing" as const, raw: "a", at: "2026-03-02T17:00:00+05:30" },
    { label: "Pre-bid", kind: "pre_bid" as const, raw: "b", at: "2026-02-18T11:00:00+05:30" },
    { label: "Later", kind: "other" as const, raw: "soon" },
  ];
  expect(run([gst("R01")], facts(), { dates }).deadlines.map((d) => [d.label, d.closed, d.daysLeft])).toEqual([["Pre-bid", true, -2], ["End", false, 10], ["Later", false, undefined]]);
});

describe("facts", () => {
  test("answers merge without changing the old object", () => {
    const next = applyAnswer(EMPTY_FACTS, "msme", "micro", NOW);
    expect(next.msme).toEqual(micro);
    expect(EMPTY_FACTS).toEqual({ answeredAt: {} });
  });
  test.each(["doc:pan_card", "custom:x:R01", "notBlacklisted", "gstRegistered"])("%s can be answered, unknown and cleared", (field) => {
    const answered = applyAnswer(EMPTY_FACTS, field, true, NOW);
    expect(isAnswered(answered, field)).toBe(true);
    const unknown = applyAnswer(answered, field, undefined, NOW);
    expect(unknown.unknown).toEqual([field]);
    expect(isAnswered(clearFact(unknown, field), field)).toBe(false);
  });
  test("new turnover years join the old ones", () => {
    const first = applyAnswer(EMPTY_FACTS, "turnover", turnover(1, 2), NOW);
    expect(applyAnswer(first, "turnover", turnover(9), NOW).turnover?.map((y) => y.amountInr)).toEqual([1, 9]);
  });
});

test("cover letter claims the exemption and leaves blanks as placeholders", () => {
  const source = extraction([requirement(TURNOVER_RULE, { summary: "Average turnover of ₹50 lakh.", ...exempt })]);
  const value = facts({ msme: micro });
  const letter = draftCoverLetter(source, evaluate({ extraction: source, facts: value, now: NOW }), value);
  expect(letter).toContain("a micro enterprise registered on Udyam");
  expect(findPlaceholders(letter)).toContain("[Udyam number]");
});

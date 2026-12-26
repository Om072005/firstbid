import { describe, expect, test } from "vitest";
import { ruleKey } from "@/lib/facts";
import { footerText, numberRows, reportFacts, reportFileName } from "@/lib/report";
import { evaluate } from "@/lib/rules/evaluation";
import { ruleRows } from "@/lib/rules/rule-rows";
import { extraction, facts, HASH, requirement, turnover, TURNOVER_RULE } from "./helpers";

describe("printed report", () => {
  test("lists deciding rules before routine papers and numbers them in order", () => {
    const paper = requirement({ kind: "document", docType: "pan_card" }, { id: "R01" });
    const rule = requirement(TURNOVER_RULE, { id: "R02" });
    const tender = extraction([paper, rule]);
    const rows = numberRows(ruleRows(tender, evaluate({ extraction: tender, facts: facts(), judgements: {} }).assessments, []));
    expect(rows.map(({ no, requirement: { id } }) => [no, id])).toEqual([[1, "R02"], [2, "R01"]]);
  });
  test("marks a quote we couldn't find until the seller confirms it", () => {
    const tender = extraction([requirement(TURNOVER_RULE, { id: "R01", citation: "unverified" })]);
    const { assessments } = evaluate({ extraction: tender, facts: facts(), judgements: {} });
    expect(ruleRows(tender, assessments, [])[0].status).toBe("needs_checking");
    expect(ruleRows(tender, assessments, [ruleKey(HASH, "R01")])[0].status).not.toBe("needs_checking");
  });
  test("leaves out answers that belong to another tender", () => {
    const answers = reportFacts(facts({ turnover: turnover(3_800_000), custom: { "custom:x:R01": true }, answeredAt: { turnover: "2026-01-01", "custom:x:R01": "2026-01-01" } }));
    expect(answers).toHaveLength(1);
  });
  test("makes a safe file name and footer from text in the PDF", () => {
    const { meta } = extraction([], { tenderRef: "GEM/2025/B/6097146" });
    expect(reportFileName(meta)).toBe("TenderLens-report-GEM-2025-B-6097146");
    expect(footerText('GEM/1"; } body { display: none } \\')).not.toMatch(/["\\{};]/);
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Extraction } from "@/lib/schema";
import { checkTurnover, FIRST_STEP, TURNOVER_STEPS } from "@/lib/turnover-check";

const { requirements, fileHash } = JSON.parse(readFileSync("public/samples/mumbai-staffing.json", "utf8")) as Extraction;
const rule = { hash: fileHash, closing: "2025-04-07T18:00:00+05:30", requirement: requirements[0], needInr: 50_000_000, years: 3 };

describe("the home page's one-rule check", () => {
  test("starts short of the rule, and blocked without an exemption", () => {
    const result = checkTurnover(rule, TURNOVER_STEPS[FIRST_STEP], false);
    expect(result).toMatchObject({ status: "not_met", lead: "₹4.62 crore short.", page: 1 });
  });
  test("a micro or small firm is exempt, with the exemption clause as proof", () => {
    const result = checkTurnover(rule, TURNOVER_STEPS[FIRST_STEP], true);
    expect(result).toMatchObject({ status: "met_by_exemption", page: 3 });
    expect(result.quote).toContain("shall be exempted");
  });
  test("the rule is met from exactly ₹5 crore, registered or not", () => {
    for (const isSmall of [true, false]) expect(checkTurnover(rule, 50_000_000, isSmall).status).toBe("met");
    expect(checkTurnover(rule, 45_000_000, false).status).toBe("not_met");
  });
});

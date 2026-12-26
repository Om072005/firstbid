import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { applyAnswer } from "@/lib/facts";
import { evaluate } from "@/lib/rules/evaluation";
import { verdictReason } from "@/lib/rules/verdict-reason";
import { SAMPLES } from "@/lib/sample-list";
import type { Extraction } from "@/lib/schema";

function reasonFor(slug: string, msme?: string) {
  const sample = SAMPLES.find((item) => item.slug === slug)!;
  const extraction = JSON.parse(readFileSync(`public/samples/${slug}.json`, "utf8")) as Extraction;
  const facts = msme ? applyAnswer(sample.facts, "msme", msme) : sample.facts;
  return verdictReason(extraction.requirements, evaluate({ extraction, facts, judgements: {} }));
}

describe("the one-line reason", () => {
  test("gives the shortfall and the open exemption, citing the exemption", () => {
    const why = reasonFor("mumbai-staffing")!;
    expect(why.text).toBe("You need ₹5 crore average turnover over 2022-23 to 2024-25; you have ₹38 lakh. But the tender exempts a micro or small enterprise.");
    expect(why.page).toBe(3);
    expect(why.quote).toContain("shall be exempted");
  });
  test("says the exemption applies once the seller confirms it", () => {
    expect(reasonFor("mumbai-staffing", "micro")!.text).toMatch(/you have ₹38 lakh\. This tender exempts you as a micro or small enterprise\.$/);
  });
  test("names the rule that blocks the bid, not an exemption that doesn't apply", () => {
    const why = reasonFor("hyderabad-staffing", "none")!;
    expect(why.text).toBe("You need ₹1 crore average turnover over 2021-22 to 2023-24; you have ₹12 lakh.");
  });
  test("stays silent while nothing is decided", () => {
    expect(reasonFor("haryana-lodging")).toBeUndefined();
  });
});

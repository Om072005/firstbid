import { describe, expect, test } from "vitest";
import { decisionGuard, winReply } from "@/lib/chat-guard";
import { evaluate } from "@/lib/rules/evaluation";
import { exemption, extraction, facts, NOW, requirement, turnover, TURNOVER_RULE } from "./helpers";

const rules = extraction([requirement(TURNOVER_RULE, { exemptions: [exemption("mse")] })]);
const guard = (value = facts()) => decisionGuard(evaluate({ extraction: rules, facts: value, now: NOW }));
const micro = facts({ turnover: turnover(1, 1, 1), msme: { udyamRegistered: true, category: "micro" } });

describe("a chat answer can't decide", () => {
  test.each([
    "Yes, you are exempt from the turnover rule [p. 3].", "You don't need it, since your firm is exempted.", "The turnover rule does not apply to you.",
    "Yes, you qualify for this bid.", "You're eligible.", "You can bid on this.",
  ])("%s", (line) => expect(guard()(line)).toContain("Your result comes from the rules check"));

  test("keeps what the rules check did find", () => {
    expect(guard(micro)("You are exempt from the turnover rule as a micro enterprise [p. 3].")).toBe("You are exempt from the turnover rule as a micro enterprise [p. 3].");
  });
  test("never opens an eligibility answer with yes or no", () => {
    expect(guard(micro)("Yes, startups are exempted from this rule [p. 3].")).toBe("Startups are exempted from this rule [p. 3].");
    expect(guard(micro)("No, the rule applies to every bidder.")).toBe("The rule applies to every bidder.");
    expect(guard()("Yes, the bid closes on 7 April.")).toBe("Yes, the bid closes on 7 April.");
  });
  test("a slot the model forgot to fill is never shown", () => {
    expect(guard()("[Insert result from get_result here]\n")).toBe("Your result comes from the rules check on this page, not from chat.\n");
    expect(guard()("[Your business name]")).toBe("[Your business name]");
  });
  test("code answers whether the seller will win", () => {
    for (const text of ["Will I win?", "Can we actually win this bid?", "What are my chances of winning?"]) expect(winReply(text, "Exempt from 3 rules.")).toContain("I can't predict that.");
    expect(winReply("When will the winner be announced?", "")).toBeUndefined();
  });
  test("leaves conditions, refusals and other sentences alone", () => {
    for (const line of ["You are not exempt.", "Upload the certificate if you are exempt.", "Startups are exempt from the turnover rule [p. 3].", "Total: ₹3.5 lakh [p. 2]. Pay it before closing."]) expect(guard()(line)).toBe(line);
  });
});

import { expect, test } from "vitest";
import { asksForResult, claimReply, newClaims } from "@/lib/claims";
import { applyAnswer, EMPTY_FACTS } from "@/lib/facts";
import { exemption, requirement, TURNOVER_RULE } from "./helpers";

const micro = applyAnswer(EMPTY_FACTS, "msme", "micro");
const found = (message: string | string[], facts = EMPTY_FACTS) => newClaims([message].flat(), facts).map(({ field, choices }) => [field, ...choices.map((choice) => choice.value)]);

test("spots what the seller says about their business", () => {
  expect(found("I'm a startup, not MSE. Am I still exempt from the turnover rule?", micro)).toEqual([["startupRecognised", true], ["msme", "none"]]);
  expect(found("We are a small enterprise")).toEqual([["msme", "small"]]);
  expect(found("im a micro firm, do I pay EMD?")).toEqual([["msme", "micro"]]);
  expect(found("My company is an MSME")).toEqual([["msme", "micro", "small"]]);
  expect(found("I am not a startup")).toEqual([["startupRecognised", false]]);
});

test("leaves questions and suppositions alone", () => {
  for (const text of ["Are startups exempt?", "Am I exempt as an MSE?", "What if I were a startup?", "If I'm a startup, am I exempt?", "Is this reserved for micro firms?", "I'm worried about the small print"]) expect(found(text)).toEqual([]);
});

test("says nothing once the answer is saved, and takes the latest word", () => {
  expect(found("I'm a micro enterprise", micro)).toEqual([]);
  expect(found(["I'm a startup", "Sorry, we're not a startup"])).toEqual([["startupRecognised", false]]);
});

test("the reply is built from located clauses and never decides", () => {
  const granted = requirement(TURNOVER_RULE, { summary: "Turnover of ₹5 crore.", exemptions: [{ ...exemption("startup"), quote: "If the bidder is a Startup, it shall be exempted", pages: [3] }] });
  const reply = claimReply(newClaims(["I'm a startup, not an MSE"], micro), micro, [granted]);
  expect(reply).toContain("“If the bidder is a Startup, it shall be exempted” [p. 3]\nIt covers: Turnover of ₹5 crore.");
  expect(reply).toContain("You say you're not one of the micro and small enterprises. Your saved answer: Yes, micro.");
  expect(reply).not.toMatch(/\byou(?:'re| are) (?:still )?(?:exempt|eligible)/i);
});

test("an exemption quote that isn't on a page is never shown", () => {
  const invented = requirement(TURNOVER_RULE, { exemptions: [{ ...exemption("startup"), citation: "unverified" }] });
  expect(claimReply(newClaims(["I'm a startup"], EMPTY_FACTS), EMPTY_FACTS, [invented])).toContain("I found no exemption for startups");
});

test("other questions still go to the model", () => {
  expect(asksForResult("I'm a startup. Am I exempt?")).toBe(true);
  expect(asksForResult("I'm a startup. When does this close?")).toBe(false);
});

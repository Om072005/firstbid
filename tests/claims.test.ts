import { expect, test } from "vitest";
import { claimReply, claimsToAnswer, newClaims } from "@/lib/claims";
import { applyAnswer, EMPTY_FACTS } from "@/lib/facts";
import { evaluate } from "@/lib/rules/evaluation";
import { exemption, extraction, NOW, requirement, TURNOVER_RULE } from "./helpers";

const micro = applyAnswer(EMPTY_FACTS, "msme", "micro");
const found = (message: string | string[], facts = EMPTY_FACTS) => newClaims([message].flat(), facts).map(({ field, choices }) => [field, ...choices.map((choice) => choice.value)]);

test("spots what the seller says about their business", () => {
  expect(found("I'm a startup, not MSE. Am I still exempt from the turnover rule?", micro)).toEqual([["startupRecognised", true], ["msme", "none"]]);
  expect(found("We are a small enterprise")).toEqual([["msme", "small"]]);
  expect(found("im a micro firm, do I pay EMD?")).toEqual([["msme", "micro"]]);
  expect(found("My company is an MSME")).toEqual([["msme", "micro", "small"]]);
  expect(found("I am not a startup")).toEqual([["startupRecognised", false]]);
});

const STARTUP = [["startupRecognised", true]];
test.each([
  ["We got DPIIT startup recognition last month, so the turnover rule doesn't apply to us, right?", STARTUP],
  ["We have DPIIT recognition. Is turnover waived?", STARTUP],
  ["Received our Startup India certificate, so we skip the experience rule?", STARTUP],
  ["Our company is registered as a start-up, can we bid?", STARTUP],
  ["What if I were a startup, would I be exempt?", STARTUP],
  ["Are startups exempt?", STARTUP],
  ["As a DPIIT-recognised firm the EMD is free for us right?", STARTUP],
  ["We have Udyam registration, so no EMD right?", [["msme", "micro", "small"]]],
  ["Got my udyam certificate, am I exempt from turnover", [["msme", "micro", "small"]]],
  ["registered as micro on Udyam - eligible?", [["msme", "micro"]]],
  ["We run a small business, does the turnover rule apply?", [["msme", "small"]]],
  ["we're an SME so experience is relaxed yes?", [["msme", "micro", "small"]]],
  ["We are a medium enterprise, are we exempt?", [["msme", "medium"]]],
  ["We never got DPIIT recognition. Are we still exempt?", [["startupRecognised", false]]],
  ["I don't have Udyam registration, can I bid?", [["msme", "none"]]],
])("code answers: %s", (text, claims) => {
  expect(claimsToAnswer([text], EMPTY_FACTS).map(({ field, choices }) => [field, ...choices.map((choice) => choice.value)])).toEqual(claims);
  expect(found(text)).toEqual(claims);
});

test.each(["When does this bid close?", "How much is the bid security, and am I exempt?", "What documents do I need?", "I'm worried about the small print, can I bid?", "Where do I upload my Udyam certificate?", "We're a startup. When does it close?"])("the model answers: %s", (text) => {
  expect(claimsToAnswer([text], EMPTY_FACTS)).toEqual([]);
});

test("an earlier statement still counts, an earlier question doesn't", () => {
  expect(claimsToAnswer(["We got DPIIT recognition.", "So are we exempt from turnover?"], EMPTY_FACTS)).toHaveLength(1);
  expect(claimsToAnswer(["Are startups exempt?", "Can I bid?"], EMPTY_FACTS)).toEqual([]);
  expect(claimsToAnswer(["We're a startup.", "How much is the EMD?"], EMPTY_FACTS)).toEqual([]);
});

test("says nothing once the answer is saved, and takes the latest word", () => {
  expect(found("I'm a micro enterprise", micro)).toEqual([]);
  expect(found(["I'm a startup", "Sorry, we're not a startup"])).toEqual([["startupRecognised", false]]);
});

const granted = requirement(TURNOVER_RULE, { summary: "Turnover of ₹5 crore.", exemptions: [{ ...exemption("startup"), quote: "If the bidder is a Startup, it shall be exempted", pages: [3] }, exemption("mse")] });
const reply = (text: string, value = micro, rules = [granted]) => {
  const { assessments } = evaluate({ extraction: extraction(rules), facts: value, now: NOW });
  return claimReply(claimsToAnswer([text], value), value, rules, assessments);
};

test("the reply is built from located clauses and never decides", () => {
  const text = reply("I'm a startup, not an MSE. Am I exempt?");
  expect(text).toContain("“If the bidder is a Startup, it shall be exempted” [p. 3]\nIt covers: Turnover of ₹5 crore.");
  expect(text).toContain("Your saved answer: Yes, micro.");
  expect(text).toContain("I can't decide your result in chat.");
  expect(text).not.toMatch(/^(?:yes|no)\b|\byou(?:'re| are) (?:still )?(?:exempt|eligible)/i);
});

test("a saved answer gets the result code worked out, with nothing to add", () => {
  const text = reply("As a micro enterprise am I exempt?");
  expect(text).toContain("The rules check used it:\nTurnover of ₹5 crore: exempt");
  expect(text).not.toContain("I can't decide");
});

test("an exemption quote that isn't on a page is never shown", () => {
  expect(reply("I'm a startup, am I exempt?", EMPTY_FACTS, [requirement(TURNOVER_RULE, { exemptions: [{ ...exemption("startup"), citation: "unverified" }] })])).toContain("I found no exemption for startups");
});

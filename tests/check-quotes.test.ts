import { expect, test } from "vitest";
import { quoteChecker } from "@/lib/pdf/check-quotes";

const PAGES = ['If the bidder is a Startup, the bidder shall be exempted from the requirement of "Bidder Turnover" criteria and "Experience Criteria" subject to quality.'];
const run = (text: string, pages = PAGES) => {
  const checker = quoteChecker(pages, []);
  return [...text].map((letter) => checker.push(letter)).join("") + checker.end();
};

test("keeps answers whose quotations are in the tender, nested marks included", () => {
  const text = 'It says "If the bidder is a Startup, the bidder shall be exempted from the requirement of "Bidder Turnover" criteria" [p. 1].\nThat is on page 1.';
  expect(run(text)).toBe(text);
});

test("drops the line with a quotation the tender doesn't contain", () => {
  const reply = run('First line.\nIt says “The bidders registered with DPIIT are exempted from submission of EMD” [p. 5].\nLast line.');
  expect(reply).toContain("First line.\nI left out a sentence here");
  expect(reply).not.toContain("DPIIT");
  expect(reply).toContain("\nLast line.");
});

test("ignores names in quotation marks and plain text", () => {
  const text = 'The "Bidder Turnover" and the "Experience Criteria" rules are separate from everything else here.';
  expect(run(text)).toBe(text);
});

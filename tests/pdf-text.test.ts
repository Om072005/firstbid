import { describe, expect, test } from "vitest";
import { locateQuote } from "@/lib/pdf/locate-quote";
import { searchPages } from "@/lib/pdf/search";

const pages = [
  "Bid Details/ बिड विवरण\nBid End Date/Time 07-04-2025 18:00:00\nMinimum Average Annual Turnover of the\nbidder (For 3 Years)\n500 Lakh (s)",
  "The ﬁnancial bid shall be opened later. The bidder must have experi-\nence of   three years in similar works.",
  "Annexure-III Schedule for minimum turnover (Figures in lacs) 30.00",
];

describe("locateQuote", () => {
  test("joins hyphenated breaks and odd spacing", () =>
    expect(locateQuote("bidder must have experience of three years", pages, [])).toEqual({ pages: [2], citation: "verified" }));
  test("reads joined letters", () => expect(locateQuote("The financial bid shall be opened", pages, []).pages).toEqual([2]));
  test("skips Devanagari and matches a label with its value", () =>
    expect(locateQuote("Minimum Average Annual Turnover of the bidder (For 3 Years)/ बिडर 500 Lakh (s)", pages, []).pages).toEqual([1]));
  test("corrects a wrong page hint", () => expect(locateQuote("Schedule for minimum turnover", pages, [], 1).pages).toEqual([3]));
  test("rejects an invented rule", () =>
    expect(locateQuote("The bidder must hold ISO 9001 certification", pages, []).citation).toBe("unverified"));
  test("rejects a quote whose number was changed", () =>
    expect(locateQuote("Minimum Average Annual Turnover of the bidder (For 3 Years) 600 Lakh (s)", pages, []).citation).toBe("unverified"));
  test("marks quotes from a page without text as scanned", () =>
    expect(locateQuote("Solvency certificate of ten lakh", [...pages, ""], [4], 4)).toEqual({ pages: [4], citation: "scanned" }));
  test("does not call it scanned when the hinted page has text", () =>
    expect(locateQuote("Solvency certificate of ten lakh", [...pages, ""], [4], 1).citation).toBe("unverified"));
  test("finds a quote that runs across two pages", () =>
    expect(locateQuote("alpha beta gamma delta epsilon zeta", ["intro alpha beta gamma", "delta epsilon zeta outro"], []).pages).toEqual([1, 2]));
});

describe("searchPages", () => {
  test("ranks the page that has the phrase first", () => expect(searchPages("Annexure-III minimum turnover", pages)[0].page).toBe(3));
  test("returns nothing for stop words", () => expect(searchPages("as per the", pages)).toEqual([]));
});

describe("quotes whose parts are printed apart", () => {
  const table = ["Figures in lacs. Annual Average turnover during three financial years. Similar works, three costing not less than, one costing not less 30.00 10.00 (Each)"];
  const clause = ["The bidder company or firm should be a proprietorship or partnership and should be in operation more than 3 years."];
  const find = (quote: string, pages: string[]) => locateQuote(quote, pages, []).citation;
  test("a table heading and its figure", () => {
    expect(find("Annual Average turnover during three financial years 30.00", table)).toBe("verified");
    expect(find("Annual Average turnover during three financial years 50.00", table)).toBe("unverified");
  });
  test("a clause shortened with dots", () => {
    expect(find("The bidder company... should be in operation more than 3 years", clause)).toBe("verified");
    expect(find("The bidder company... should be in operation more than 5 years", clause)).toBe("unverified");
  });
});

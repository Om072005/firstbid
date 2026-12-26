import { describe, expect, test } from "vitest";
import { daysUntil, parseTenderDate } from "@/lib/rules/dates";
import { lastFinancialYears } from "@/lib/rules/fiscal-years";
import { formatInr, parseInr } from "@/lib/rules/normalize-inr";

describe("parseInr", () => {
  test.each([
    ["₹ 1,25,00,000", 12_500_000], ["1.25 Cr", 12_500_000], ["125 lakh", 12_500_000], ["Rs.50,000/- (refundable)", 50_000],
    ["500 Lakh (s)", 50_000_000], ["Rupees One Crore", 10_000_000], ["Rupees Twenty Five Lakh Fifty Thousand only", 2_550_000],
    ["100000", 100_000], ["0.50 Lakh", 50_000], ["1200000.00", 1_200_000], ["2 crores", 20_000_000], ["Five Hundred", 500],
  ])("reads %s", (raw, expected) => expect(parseInr(raw)).toBe(expected));

  test("uses the table's unit when the number has none", () => expect(parseInr("30.00", "lakh")).toBe(3_000_000));
  test("prefers the unit printed beside the number", () => expect(parseInr("2 crore", "lakh")).toBe(20_000_000));
  test.each(["", "as per clause", undefined])("returns undefined for %s", (raw) => expect(parseInr(raw)).toBeUndefined());
});

test.each([[5_000_000, "₹50 lakh"], [12_500_000, "₹1.25 crore"], [75_000, "₹75,000"], [-200_000, "-₹2 lakh"]])(
  "formats %i as %s", (amount, text) => expect(formatInr(amount)).toBe(text));

describe("parseTenderDate", () => {
  test.each([
    ["05.01.2027 15:00 Hrs", "2027-01-05T15:00:00+05:30"], ["07-04-2025 18:00:00", "2025-04-07T18:00:00+05:30"],
    ["5th Jan 2027", "2027-01-05T23:59:00+05:30"], ["1st January, 2026 at 12.00 Noon", "2026-01-01T12:00:00+05:30"],
    ["27th December, 2025 at 10.00 A.M.", "2025-12-27T10:00:00+05:30"], ["12/03/26 3:30 PM", "2026-03-12T15:30:00+05:30"],
    ["March 5, 2026", "2026-03-05T23:59:00+05:30"], ["2026-03-05", "2026-03-05T23:59:00+05:30"], ["1 Jan 2026 5 pm", "2026-01-01T17:00:00+05:30"],
  ])("reads %s", (raw, expected) => expect(parseTenderDate(raw)).toBe(expected));
  test.each(["31-02-2026", "within 7 days", "45/13/2026"])("rejects %s", (raw) => expect(parseTenderDate(raw)).toBeUndefined());
});

describe("financial years", () => {
  test("counts back from a March closing", () => expect(lastFinancialYears("2026-03-02T17:00:00+05:30", 3)).toEqual(["2022-23", "2023-24", "2024-25"]));
  test("counts the year that ended the day before", () => expect(lastFinancialYears("2026-04-01T00:30:00+05:30", 1)).toEqual(["2025-26"]));
  test("names the turn of the century", () => expect(lastFinancialYears("2000-06-01T00:00:00+05:30", 1)).toEqual(["1999-00"]));
});

test("days are counted in IST", () => {
  expect(daysUntil("2026-03-02T00:30:00+05:30", new Date("2026-03-01T23:30:00+05:30"))).toBe(1);
  expect(daysUntil("2026-03-01T17:00:00+05:30", new Date("2026-03-01T09:00:00+05:30"))).toBe(0);
});

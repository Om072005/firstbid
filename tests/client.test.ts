import { beforeEach, describe, expect, test, vi } from "vitest";
import { readEvents, request, startAnalysis } from "@/lib/client/api";
import { isPersistent, readRaw, subscribe, writeRaw } from "@/lib/client/storage";
import { describeFact, questionFor } from "@/lib/fact-text";
import { verdictHeadline } from "@/lib/headline";
import { buildCalendar } from "@/lib/ics";
import { evaluate } from "@/lib/rules/evaluation";
import { extraction, facts, HASH, NOW, requirement, turnover, TURNOVER_RULE } from "./helpers";

const signal = new AbortController().signal;
beforeEach(() => vi.unstubAllGlobals());

describe("requests", () => {
  test("events survive being split across chunks, and heartbeats are skipped", async () => {
    const bytes = new TextEncoder().encode(': keep-alive\n\ndata: {"type":"error","error":{"message":"₹"}}\n\n');
    const body = new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(new Uint8Array([byte])); controller.close(); } });
    const seen = [];
    for await (const event of readEvents(new Response(body))) seen.push(event);
    expect(seen).toEqual([{ type: "error", error: { message: "₹" } }]);
  });
  test("failures become messages a person can act on", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(new Response("<html>", { status: 413 }))
      .mockResolvedValueOnce(Response.json({ error: { code: "busy", message: "Busy.", retryable: true } }, { status: 409 })));
    await expect(request("/x")).rejects.toThrow("couldn't reach the server");
    await expect(request("/x")).rejects.toThrow("too big");
    await expect(request("/x")).rejects.toMatchObject({ detail: { code: "busy" } });
  });
  test("without a store the PDF goes in the request itself", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ mode: "direct" })).mockResolvedValueOnce(new Response(""));
    vi.stubGlobal("fetch", fetcher);
    await startAnalysis(HASH, new Blob(["%PDF-"]), () => {}, signal);
    expect(fetcher.mock.calls[1]).toMatchObject(["/api/analyze", { headers: { "X-File-Hash": HASH } }]);
  });
});

test("answers survive a browser that refuses storage", () => {
  const refuse = () => { throw new Error("blocked"); };
  vi.stubGlobal("window", { localStorage: { getItem: refuse, setItem: refuse, removeItem: refuse }, addEventListener() {}, removeEventListener() {} });
  const notify = vi.fn();
  const stop = subscribe("k", notify);
  writeRaw("k", "v");
  expect(readRaw("k")).toBe("v");
  expect(isPersistent()).toBe(false);
  stop();
  writeRaw("k", null);
  expect(readRaw("k")).toBeNull();
  expect(notify).toHaveBeenCalledTimes(1);
});

test("the calendar file has a reminder, escaped text and short lines", () => {
  const text = buildCalendar(`Supply, install; ${"निविदा ".repeat(20)}`, HASH, [
    { label: "Closing", kind: "bid_closing", at: "2026-03-02T17:00:00+05:30", raw: "", passed: false, page: 1 },
    { label: "No date", kind: "other", raw: "soon", passed: false, page: 1 },
  ] as Parameters<typeof buildCalendar>[2], NOW);
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(text).toContain("DTSTART:20260302T113000Z");
  expect(text).toContain("Supply\\, install\\;");
  expect(text.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
});

test("stored answers read back in plain words", () => {
  const all = facts({
    msme: { udyamRegistered: true, category: "micro" }, turnover: turnover(3_800_000), netWorthInr: 500_000, experienceYears: 2,
    pastWorks: [{ title: "Security staff", valueInr: 200_000 }] as never, gstRegistered: false, documents: [{ type: "pan", have: true }] as never,
  });
  const read = (field: string) => describeFact(field, all);
  expect([read("msme"), read("turnover"), read("experienceYears"), read("gstRegistered"), read("doc:pan"), read("custom:x")]).toEqual(["Yes, micro", "2024-25: ₹38 lakh", "2 years", "No", "Yes", "No"]);
  expect([read("netWorthInr"), read("pastWorks")]).toEqual(["₹5 lakh", "Security staff (₹2 lakh)"]);
  expect(questionFor("doc:pan", all).prompt).toMatch(/^Do you have this/);
  expect(questionFor("turnover", all).years).toEqual(["2024-25"]);
});

describe("headlines", () => {
  const headline = (rules: Parameters<typeof extraction>[0], value = facts()) => verdictHeadline(evaluate({ extraction: extraction(rules), facts: value, now: NOW }));
  test.each([
    ["no rules", [], facts(), "No rules found."],
    ["one blocker", [requirement(TURNOVER_RULE)], facts({ turnover: turnover(1, 1, 1) }), "Not eligible."],
    ["open question", [requirement(TURNOVER_RULE)], facts(), "Not settled yet."],
    ["met", [requirement(TURNOVER_RULE)], facts({ turnover: turnover(6e6, 6e6, 6e6) }), "You look eligible."],
  ])("%s", (_name, rules, value, lead) => expect(headline(rules, value).lead).toBe(lead));
});

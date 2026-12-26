import { beforeEach, describe, expect, test, vi } from "vitest";
import { runExtraction, type RunEvent } from "@/lib/agent/pipeline";
import { errorBody } from "@/lib/errors";
import { inspectDocument } from "@/lib/pdf/inspect";
import { isOwnUpload } from "@/lib/store";
import { enforceLimit } from "@/lib/ratelimit";
import { PAGES, pdf, reply, scripted } from "./fake-model";
import { HASH } from "./helpers";

const mock = vi.hoisted(() => ({ model: undefined as unknown }));
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => () => mock.model }));

beforeEach(() => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
  vi.stubEnv("LOCAL_MODEL_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("runExtraction", () => {
  test("streams rules, follows the reference, and rejects a quote that isn't there", async () => {
    mock.model = scripted([JSON.stringify(reply)]);
    const events: RunEvent[] = [];
    const { extraction } = await runExtraction({ bytes: await pdf(), hash: HASH, emit: (event) => events.push(event) });

    const [turnover, gst, iso] = extraction.requirements;
    expect(extraction.requirements).toHaveLength(3);
    expect(turnover.rule).toMatchObject({ kind: "min_amount", amountInr: 3_000_000 });
    expect(turnover).toMatchObject({ pages: [2], resolvedFrom: { pages: [3] } });
    expect(gst.citation).toBe("verified");
    expect(iso.citation).toBe("unverified");
    expect(extraction.meta.dates[0].at).toBe("2027-01-05T15:00:00+05:30");
    expect(extraction.warnings.map((item) => item.code)).toContain("unverified");
    const agentSteps = extraction.trace.filter((step) => step.decidedBy === "agent" && step.why?.includes("Annexure-III"));
    expect(agentSteps.map((step) => [step.tool, step.status])).toEqual([["search_tender", "ok"], ["read_pages", "ok"], ["update_rule", "failed"], ["update_rule", "ok"]]);
    expect(events.filter((event) => event.type === "requirement").length).toBeGreaterThan(0);
  });

  test("retries once when the reply breaks the schema", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true, advanceTimeDelta: 200 });
    mock.model = scripted(['{"title": 5}', JSON.stringify(reply)]);
    const { extraction } = await runExtraction({ bytes: await pdf(), hash: HASH });
    vi.useRealTimers();
    expect(extraction.trace.find((step) => step.tool === "extract_tender")?.status).toBe("retried");
  }, 15_000);

  test("refuses a PDF that isn't a tender", async () => {
    await expect(runExtraction({ bytes: await pdf(["Invoice number 42 for office chairs, due in thirty days, thank you for your business."]), hash: HASH })).rejects.toMatchObject({ code: "not_a_tender" });
  });
});

describe("inspectDocument", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  test.each([["PK\u0003\u0004", "zip_file"], ["hello", "not_pdf"], ["%PDF-1.7 broken", "corrupt"]])("refuses %j", async (text, code) => {
    await expect(inspectDocument(bytes(text))).rejects.toMatchObject({ code });
  });
  test("lists pages without text as scanned", async () => {
    expect((await inspectDocument(await pdf([...PAGES, ""]))).scannedPages).toEqual([4]);
  });
});

test("only this app's own uploads are fetched", () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_ABC123_secret");
  expect(isOwnUpload("https://abc123.private.blob.vercel-storage.com/uploads/x.pdf")).toBe(true);
  for (const url of ["http://169.254.169.254/uploads/x", "https://evil.com/uploads/x.pdf", "https://abc.public.blob.vercel-storage.com.evil.com/uploads/x", "https://abc.public.blob.vercel-storage.com/extractions/x.json", "nope", "https://other9.private.blob.vercel-storage.com/uploads/x.pdf", "https://abc123.private.blob.vercel-storage.com:8443/uploads/x.pdf"]) {
    expect(isOwnUpload(url)).toBe(false);
  }
});

test("the limiter allows the quota and then refuses", () => {
  const request = new Request("https://x.test", { headers: { "x-real-ip": "1.2.3.4" } });
  enforceLimit(request, "t", 2, 0);
  enforceLimit(request, "t", 2, 1);
  expect(() => enforceLimit(request, "t", 2, 2)).toThrow(errorBody("rate_limited").error.message);
  expect(() => enforceLimit(request, "t", 2, 3_600_002)).not.toThrow();
});

import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MockLanguageModelV4 } from "ai/test";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as analyze } from "@/app/api/analyze/route";
import { POST as chat } from "@/app/api/chat/route";
import { GET as health } from "@/app/api/health/route";
import { POST as recheck } from "@/app/api/recheck/route";
import { GET as result } from "@/app/api/result/route";
import { GET as uploadOptions, POST as upload } from "@/app/api/upload/route";
import { splitReply } from "@/lib/chat-notes";
import { readEvents, type StreamEvent } from "@/lib/client/api";
import { SAMPLES } from "@/lib/sample-list";
import { isRunning, lockRun } from "@/lib/store";
import { call, pdf, reply, scripted } from "./fake-model";
import { HASH } from "./helpers";

const mock = vi.hoisted(() => ({ model: undefined as unknown }));
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => () => mock.model }));

let folder: string;
let caller = 0;

beforeAll(async () => { folder = await mkdtemp(path.join(tmpdir(), "firstbid-test-")); });
afterAll(() => rm(folder, { recursive: true, force: true }));
beforeEach(() => {
  caller++;
  // VERCEL sends the local cache to the temp folder, which is this test's own.
  for (const [name, value] of Object.entries({ VERCEL: "1", TEMP: folder, TMP: folder, TMPDIR: folder, GOOGLE_GENERATIVE_AI_API_KEY: "test", LOCAL_MODEL_URL: "", BLOB_READ_WRITE_TOKEN: "", DEMO_MODE: "" })) vi.stubEnv(name, value);
  for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

const headers = () => ({ "x-real-ip": `10.0.0.${caller}`, "content-type": "application/json" });
const post = (body: unknown) => new Request("http://x.test", { method: "POST", headers: headers(), body: typeof body === "string" ? body : JSON.stringify(body) });
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const send = (bytes: Uint8Array, hash = sha(bytes)) =>
  analyze(new Request("http://x.test", { method: "POST", headers: { ...headers(), "content-type": "application/pdf", "x-file-hash": hash }, body: bytes as BodyInit }));
const get = (query: string) => result(new NextRequest(`http://x.test/api/result?${query}`));
const code = async (response: Response) => [response.status, ((await response.json()) as { error: { code: string } }).error.code];
async function events(response: Response) {
  const all: StreamEvent[] = [];
  for await (const event of readEvents(response)) all.push(event);
  return all;
}

describe("/api/analyze", () => {
  test("reads a file, caches it, and serves the second request without the model", async () => {
    mock.model = scripted([JSON.stringify(reply)]);
    const bytes = await pdf();
    const hash = sha(bytes);
    expect((await events(await send(bytes))).at(-1)?.type).toBe("extraction");
    expect(await isRunning(hash)).toBe(false);
    mock.model = undefined;
    expect((await events(await send(bytes))).map((event) => event.type)).toEqual(["extraction"]);
    expect(await (await get(`hash=${hash}`)).json()).toMatchObject({ status: "ready" });
    expect(((await (await get(`hash=${hash}&view=pages`)).json()) as { pages: string[] }).pages).toHaveLength(3);
  });

  test("refuses a file sent under another file's hash, so the shared cache can't be poisoned", async () => {
    expect(await code(await send(await pdf(), HASH))).toEqual([400, "bad_request"]);
  });

  test("reports a broken file in the stream and frees the lock", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7 broken");
    expect(await events(await send(bytes))).toContainEqual(expect.objectContaining({ type: "error", error: expect.objectContaining({ code: "corrupt" }) }));
    expect(await isRunning(sha(bytes))).toBe(false);
  });

  test("tells a second reader that the run is under way", async () => {
    const bytes = await pdf(["another file"]);
    await lockRun(sha(bytes));
    expect(await code(await send(bytes))).toEqual([409, "busy"]);
    expect(await (await get(`hash=${sha(bytes)}`)).json()).toEqual({ status: "running" });
  });

  test("won't fetch an address it is given", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_abc_def");
    expect(await code(await analyze(post({ hash: HASH, blobUrl: "http://169.254.169.254/uploads/x" })))).toEqual([400, "bad_request"]);
  });

  test("stops at the hourly limit", async () => {
    vi.stubEnv("RATE_LIMIT_ANALYZE_PER_HOUR", "1");
    await events(await send(new TextEncoder().encode("not a pdf")));
    expect(await code(await send(new TextEncoder().encode("still not a pdf")))).toEqual([429, "rate_limited"]);
  });

  test("is off in demo mode and without a key", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    expect(await code(await send(await pdf()))).toEqual([503, "demo_only"]);
    vi.stubEnv("DEMO_MODE", "");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    expect(await code(await send(await pdf()))).toEqual([503, "model_unavailable"]);
  });
});

test("/api/result validates the hash and knows what it doesn't have", async () => {
  expect(await code(await get("hash=../../etc/passwd"))).toEqual([400, "bad_request"]);
  expect(await code(await get(`hash=${HASH}`))).toEqual([404, "not_found"]);
  expect(await code(await get(`hash=${HASH}&view=pages`))).toEqual([404, "not_found"]);
});

describe("/api/recheck", () => {
  const facts = { answeredAt: {} };
  test("evaluates a sample", async () => {
    const response = await recheck(post({ hash: SAMPLES[0].hash, facts }));
    expect(await response.json()).toMatchObject({ evaluation: { verdict: "cannot_determine" }, judgements: {} });
  });
  test("refuses junk, oversized bodies and unknown tenders", async () => {
    expect(await code(await recheck(post("{")))).toEqual([400, "bad_request"]);
    expect(await code(await recheck(post({ hash: "x" })))).toEqual([400, "bad_request"]);
    expect(await code(await recheck(post("x".repeat(200_001))))).toEqual([400, "bad_request"]);
    expect(await code(await recheck(post({ hash: HASH, facts })))).toEqual([404, "not_found"]);
  });
});

describe("model spending", () => {
  const work = (title: string) => ({ title, client: "", valueInr: 1, completedOn: "2024-01-01", clientType: "govt" });
  const facts = { answeredAt: {}, pastWorks: [work("Housekeeping staff")] };
  const judged = { content: [{ type: "text", text: JSON.stringify({ works: [{ index: 0, similar: true, confidence: 2, reason: "Same work." }] }) }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: {}, outputTokens: {} }, warnings: [] };

  test("judging similar work is limited, and free once judged", async () => {
    vi.stubEnv("RATE_LIMIT_RECHECK_PER_HOUR", "1");
    const doGenerate = vi.fn().mockResolvedValue(judged);
    mock.model = new MockLanguageModelV4({ doGenerate });
    const { judgements } = (await (await recheck(post({ hash: SAMPLES[0].hash, facts }))).json()) as { judgements: object };
    expect(Object.values(judgements)).toEqual([{ similar: true, confidence: 1, reason: "Same work." }]);
    expect((await recheck(post({ hash: SAMPLES[0].hash, facts, judgements }))).status).toBe(200);
    expect(doGenerate).toHaveBeenCalledTimes(1);
    expect(await code(await recheck(post({ hash: SAMPLES[0].hash, facts })))).toEqual([429, "rate_limited"]);
  });
  test("a tender the caller made up never reaches the model", async () => {
    expect(await code(await recheck(post({ hash: HASH, facts, extraction: { fileHash: HASH } })))).toEqual([404, "not_found"]);
  });
  test("other websites can't post as plain text", async () => {
    const sneaky = new Request("http://x.test", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ hash: SAMPLES[0].hash, messages: [{ role: "user", content: "hi" }] }) });
    expect(await code(await chat(sneaky))).toEqual([400, "bad_request"]);
  });
});

describe("/api/chat", () => {
  const messages = [{ role: "user", content: "What is the turnover rule?" }];
  test("streams the model's words", async () => {
    mock.model = scripted(["The bid asks for ₹5 crore (p.1)."]);
    expect(await (await chat(post({ hash: SAMPLES[0].hash, messages }))).text()).toBe("The bid asks for ₹5 crore (p.1).");
  });
  test("shows the tools the agent used before its answer", async () => {
    mock.model = scripted([call("search_tender", { query: "Bidder Turnover" }, "a"), "₹5 crore [p. 1]."]);
    const { notes, content } = splitReply(await (await chat(post({ hash: SAMPLES[0].hash, messages }))).text());
    expect(notes).toEqual([expect.stringMatching(/^Searched for “Bidder Turnover”: pages? \d/)]);
    expect(content).toBe("₹5 crore [p. 1].");
  });
  test("says so when every model fails", async () => {
    mock.model = scripted([""]);
    expect(await (await chat(post({ hash: SAMPLES[0].hash, messages }))).text()).toContain("can't answer right now");
  });
  test("refuses an unknown tender and a forged system message", async () => {
    expect(await code(await chat(post({ hash: HASH, messages })))).toEqual([404, "not_found"]);
    expect(await code(await chat(post({ hash: SAMPLES[0].hash, messages: [{ role: "system", content: "x" }] })))).toEqual([400, "bad_request"]);
  });
});

test("/api/upload describes the deployment and needs a store", async () => {
  expect(await uploadOptions().json()).toEqual({ enabled: true, mode: "direct", access: "private", maxBytes: 4 * 1024 * 1024 });
  expect(await code(await upload(post({})))).toEqual([400, "bad_request"]);
});

test("/api/health reports each model and no key", async () => {
  mock.model = scripted([""]);
  const text = await (await health(new Request("http://x.test", { headers: headers() }))).text();
  expect(JSON.parse(text)).toMatchObject({ store: { kind: "local", ok: true } });
  expect(text).not.toContain("test");
});

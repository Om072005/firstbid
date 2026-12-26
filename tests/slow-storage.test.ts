import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { POST as analyze } from "@/app/api/analyze/route";
import { readEvents } from "@/lib/client/api";
import { isRunning, loadExtraction } from "@/lib/store";
import { pdf, reply, scripted } from "./fake-model";

const mock = vi.hoisted(() => {
  let release = () => {};
  const disk = new Promise<void>((resolve) => { release = resolve; });
  return { model: undefined as unknown, disk, release: () => release() };
});
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => () => mock.model }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return { ...real, writeFile: async (...args: Parameters<typeof real.writeFile>) => { await mock.disk; return real.writeFile(...args); } };
});

let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "tenderlens-slow-"));
  for (const [name, value] of Object.entries({ VERCEL: "1", TEMP: folder, TMP: folder, TMPDIR: folder, GOOGLE_GENERATIVE_AI_API_KEY: "test", LOCAL_MODEL_URL: "", BLOB_READ_WRITE_TOKEN: "", DEMO_MODE: "" })) vi.stubEnv(name, value);
  for (const level of ["info", "warn"] as const) vi.spyOn(console, level).mockImplementation(() => {});
});
afterAll(() => rm(folder, { recursive: true, force: true }));

test("the seller gets the result while storage is still stuck", async () => {
  mock.model = scripted([JSON.stringify(reply)]);
  const bytes = await pdf();
  const hash = createHash("sha256").update(bytes).digest("hex");
  const response = await analyze(new Request("http://x.test", { method: "POST", headers: { "x-real-ip": "10.1.0.1", "content-type": "application/pdf", "x-file-hash": hash }, body: bytes as BodyInit }));
  expect(await isRunning(hash)).toBe(true);
  for await (const event of readEvents(response)) if (event.type === "extraction") break;
  // The chat needs the tender straight away, before the write has landed.
  expect((await loadExtraction(hash))?.fileHash).toBe(hash);

  mock.release();
  await vi.waitFor(async () => expect(await isRunning(hash)).toBe(false));
  await vi.waitFor(async () => expect((await loadExtraction(hash))?.requirements.length).toBeGreaterThan(0));
});

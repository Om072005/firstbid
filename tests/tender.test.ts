import { beforeEach, expect, test, vi } from "vitest";
import { getTender } from "@/lib/tender";

const HASH = "f".repeat(64);
const store = vi.hoisted(() => ({ isRunning: vi.fn(), loadExtraction: vi.fn(), loadPages: vi.fn() }));
vi.mock("@/lib/store", () => store);
vi.mock("@/lib/agent/pipeline", () => ({ refreshWarnings: (value: unknown) => value }));

beforeEach(() => vi.resetAllMocks());

test("waits for a save another server is still making", async () => {
  store.isRunning.mockResolvedValue(true);
  store.loadExtraction.mockResolvedValueOnce(undefined).mockResolvedValue({ fileHash: HASH });
  store.loadPages.mockResolvedValue(["page one"]);
  expect(await getTender(HASH)).toEqual({ extraction: { fileHash: HASH }, pages: ["page one"] });
});

test("looks once more when the run ended between the two checks", async () => {
  store.isRunning.mockResolvedValue(false);
  store.loadExtraction.mockResolvedValueOnce(undefined).mockResolvedValue({ fileHash: HASH });
  store.loadPages.mockResolvedValue(["page one"]);
  expect((await getTender(HASH))?.pages).toEqual(["page one"]);
});

test("gives up at once on a tender nobody is reading", async () => {
  store.isRunning.mockResolvedValue(false);
  const started = Date.now();
  expect(await getTender(HASH)).toBeUndefined();
  expect(Date.now() - started).toBeLessThan(200);
});

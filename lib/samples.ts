import { readFile } from "node:fs/promises";
import path from "node:path";
import { ExtractionSchema, type Extraction } from "./schema";
import { SAMPLES } from "./sample-list";

/** Pre-computed samples, read from disk: no model, no Blob, no quota. */
const read = async (file: string) => JSON.parse(await readFile(path.join(process.cwd(), "public", "samples", file), "utf8")) as unknown;

export async function sampleExtraction(hash: string): Promise<Extraction | undefined> {
  const sample = SAMPLES.find((item) => item.hash === hash);
  return sample ? ExtractionSchema.parse(await read(`${sample.slug}.json`)) : undefined;
}

export async function samplePages(hash: string): Promise<string[] | undefined> {
  const sample = SAMPLES.find((item) => item.hash === hash);
  return sample ? ((await read(`${sample.slug}.pages.json`)) as string[]) : undefined;
}

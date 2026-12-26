import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { del, get, put } from "@vercel/blob";
import { config } from "./config";
import { ExtractionSchema, type Extraction } from "./schema";

/**
 * Cache for public tender data: Vercel Blob when a token is set, otherwise a local folder.
 * Every failure is logged and treated as a miss, so a run never depends on the cache.
 */

const LOCK_MS = 3 * 60_000;
const BLOB_HOST = /^[a-z0-9]+\.(public|private)\.blob\.vercel-storage\.com$/;
export const UPLOAD_PREFIX = "uploads/";

const access = (): "public" | "private" => (process.env.BLOB_ACCESS === "public" ? "public" : "private");
const localRoot = () => (process.env.VERCEL ? path.join(tmpdir(), "tenderlens") : path.join(process.cwd(), ".data"));

async function readJson(key: string): Promise<unknown> {
  try {
    if (config.hasBlob) {
      const blob = await get(key, { access: access(), useCache: false });
      return blob?.stream ? await new Response(blob.stream).json() : undefined;
    }
    return JSON.parse(await readFile(path.join(localRoot(), key), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn("cache read failed", key, (error as Error).name);
    return undefined;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  try {
    if (config.hasBlob) {
      await put(key, body, { access: access(), contentType: "application/json", allowOverwrite: true });
      return;
    }
    const file = path.join(localRoot(), key);
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.${Date.now()}`;
    await writeFile(temporary, body);
    await rename(temporary, file);
  } catch (error) {
    console.warn("cache write failed", key, (error as Error).name);
  }
}

const name = (hash: string) => `${hash}-${config.promptVersion}`;

export async function loadExtraction(hash: string): Promise<Extraction | undefined> {
  const parsed = ExtractionSchema.safeParse(await readJson(`extractions/${name(hash)}.json`));
  return parsed.success ? parsed.data : undefined;
}
export const saveExtraction = (extraction: Extraction) => writeJson(`extractions/${name(extraction.fileHash)}.json`, extraction);

export async function loadPages(hash: string): Promise<string[] | undefined> {
  const value = await readJson(`pages/${hash}.json`);
  return Array.isArray(value) && value.every((page) => typeof page === "string") ? value : undefined;
}
export const savePages = (hash: string, pages: string[]) => writeJson(`pages/${hash}.json`, pages);

/** Best effort: true when another identical run started within the last three minutes. */
export async function isRunning(hash: string): Promise<boolean> {
  const lock = (await readJson(`runs/${name(hash)}.lock`)) as { startedAt?: number } | undefined;
  return Boolean(lock?.startedAt && Date.now() - lock.startedAt < LOCK_MS);
}
export const lockRun = (hash: string) => writeJson(`runs/${name(hash)}.lock`, { startedAt: Date.now() });
export const unlockRun = (hash: string) => writeJson(`runs/${name(hash)}.lock`, { startedAt: 0 });

export function isOwnUpload(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && BLOB_HOST.test(parsed.hostname) && parsed.pathname.startsWith(`/${UPLOAD_PREFIX}`);
  } catch {
    return false;
  }
}

export async function readUpload(url: string): Promise<Uint8Array | undefined> {
  const blob = await get(url, { access: access(), useCache: false });
  return blob?.stream ? new Uint8Array(await new Response(blob.stream).arrayBuffer()) : undefined;
}

export async function deleteUpload(url: string): Promise<void> {
  await del(url).catch((error: Error) => console.warn("upload delete failed", error.name));
}

export async function checkStore(): Promise<boolean> {
  if (!config.hasBlob) return true;
  try {
    await put("health.json", "{}", { access: access(), contentType: "application/json", allowOverwrite: true });
    return true;
  } catch {
    return false;
  }
}

/** Test and script helper. */
export const clearLocal = () => rm(localRoot(), { recursive: true, force: true });

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";
import { config, MAX_FILE_BYTES } from "./config";
import { AppError } from "./errors";
import { ExtractionSchema, type Extraction } from "./schema";

/**
 * Cache for public tender data: Vercel Blob when a token is set, otherwise a local folder.
 * Every failure is logged and treated as a miss, so a run never depends on the cache.
 */

const LOCK_MS = 3 * 60_000;
const STALE_UPLOAD_MS = 60 * 60_000;
/** The store id is the fourth part of the token: vercel_blob_rw_<id>_<secret>. */
const storeId = () => process.env.BLOB_READ_WRITE_TOKEN?.split("_")[3]?.toLowerCase();
export const UPLOAD_PREFIX = "uploads/";

const access = (): "public" | "private" => (process.env.BLOB_ACCESS === "public" ? "public" : "private");
const localRoot = () => (process.env.VERCEL ? path.join(tmpdir(), "tenderlens") : path.join(process.cwd(), ".data"));

/** Values still on their way to storage. Reads see them at once, so nobody has to wait for a slow disk. */
const saving = new Map<string, { value: unknown; done: Promise<void> }>();

async function readJson(key: string): Promise<unknown> {
  const pending = saving.get(key);
  if (pending) return pending.value;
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

/** Writes to one key land in the order they were made. */
function writeJson(key: string, value: unknown): Promise<void> {
  const earlier = saving.get(key)?.done ?? Promise.resolve();
  const done = earlier.then(() => persist(key, value)).finally(() => { if (saving.get(key)?.done === done) saving.delete(key); });
  saving.set(key, { value, done });
  return done;
}

async function persist(key: string, value: unknown): Promise<void> {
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
    const id = storeId();
    const hosts = ["public", "private"].map((kind) => `${id}.${kind}.blob.vercel-storage.com`);
    return Boolean(id) && parsed.protocol === "https:" && hosts.includes(parsed.host) && parsed.pathname.startsWith(`/${UPLOAD_PREFIX}`);
  } catch {
    return false;
  }
}

/** Uploads whose run never started have nobody to delete them, so each new upload clears the old ones. */
export async function sweepUploads(now = Date.now()): Promise<void> {
  try {
    const { blobs } = await list({ prefix: UPLOAD_PREFIX, limit: 200 });
    const stale = blobs.filter((blob) => now - blob.uploadedAt.getTime() > STALE_UPLOAD_MS).map((blob) => blob.url);
    if (stale.length) await del(stale);
  } catch (error) {
    console.warn("upload sweep failed", (error as Error).name);
  }
}

export async function readUpload(url: string): Promise<Uint8Array | undefined> {
  const blob = await get(url, { access: access(), useCache: false });
  if (blob?.blob.size && blob.blob.size > MAX_FILE_BYTES) {
    await blob.stream?.cancel();
    throw new AppError("too_large");
  }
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

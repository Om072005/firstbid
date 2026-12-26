import { createHash } from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { runExtraction, type RunEvent } from "@/lib/agent/pipeline";
import { config, MAX_FILE_BYTES } from "@/lib/config";
import { AppError, errorBody, errorResponse, toAppError } from "@/lib/errors";
import { enforceLimit } from "@/lib/ratelimit";
import { readBody } from "@/lib/request";
import { HashSchema, type Extraction } from "@/lib/schema";
import { deleteUpload, isOwnUpload, isRunning, lockRun, readUpload, saveExtraction, savePages, unlockRun } from "@/lib/store";
import { getExtraction } from "@/lib/tender";

export const maxDuration = 300;
const HEARTBEAT_MS = 10_000;
const MAX_JSON_CHARS = 2000;

const BodySchema = z.object({ hash: HashSchema, blobUrl: z.string().url().max(1000) });

type AnalyzeEvent = RunEvent | { type: "extraction"; extraction: Extraction } | ({ type: "error" } & ReturnType<typeof errorBody>);

/** Reads one tender and streams the agent's work. Facts are never sent here: the browser rechecks separately. */
export async function POST(request: Request) {
  let upload: string | undefined;
  try {
    if (config.demoMode) throw new AppError("demo_only");
    if (!config.hasModel) throw new AppError("model_unavailable");
    const source = await readSource(request);
    upload = source.blobUrl;

    const cached = await getExtraction(source.hash);
    if (cached) {
      if (upload) await deleteUpload(upload);
      return eventStream(async (send) => send({ type: "extraction", extraction: cached }));
    }
    if (await isRunning(source.hash)) throw new AppError("busy");
    enforceLimit(request, "analyze", config.analyzePerHour);

    const bytes = source.bytes ?? (await readUpload(source.blobUrl!));
    if (!bytes) throw new AppError("not_found");
    // The hash keys a cache everyone shares, so it has to be this file's own.
    if (createHash("sha256").update(bytes).digest("hex") !== source.hash) throw new AppError("bad_request");
    // Storage can be slow, and nothing below needs the lock to have landed.
    waitUntil(lockRun(source.hash));
    return eventStream((send) => analyze(bytes, source.hash, source.blobUrl, send));
  } catch (error) {
    if (upload) waitUntil(deleteUpload(upload));
    return errorResponse(error);
  }
}

async function readSource(request: Request): Promise<{ hash: string; blobUrl?: string; bytes?: Uint8Array }> {
  if (request.headers.get("content-type")?.startsWith("application/pdf")) {
    const hash = HashSchema.safeParse(request.headers.get("x-file-hash"));
    if (!hash.success) throw new AppError("bad_request");
    if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) throw new AppError("too_large");
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_FILE_BYTES) throw new AppError("too_large");
    return { hash: hash.data, bytes };
  }
  const body = await readBody(request, BodySchema, MAX_JSON_CHARS);
  if (!config.hasBlob || !isOwnUpload(body.blobUrl)) throw new AppError("bad_request");
  return body;
}

async function analyze(bytes: Uint8Array, hash: string, blobUrl: string | undefined, send: (event: AnalyzeEvent) => void) {
  const runId = crypto.randomUUID().slice(0, 8);
  try {
    console.info("run start", hash.slice(0, 12), runId);
    const { extraction, pageTexts } = await runExtraction({ bytes, hash, emit: send });
    // A partial read is shown but not cached, so the next upload gets a full one. The seller gets the result before the cache does.
    const saved = extraction.partial ? undefined : Promise.all([saveExtraction(extraction), savePages(hash, pageTexts)]);
    send({ type: "extraction", extraction });
    await saved;
    console.info("run done", hash.slice(0, 12), runId);
  } catch (error) {
    const { code } = toAppError(error);
    console.warn("run failed", hash.slice(0, 12), runId, code);
    send({ type: "error", ...errorBody(code) });
  } finally {
    await Promise.all([unlockRun(hash), blobUrl ? deleteUpload(blobUrl) : undefined]);
  }
}

/** Server-Sent Events. The work carries on through waitUntil if the browser leaves. */
function eventStream(work: (send: (event: AnalyzeEvent) => void) => Promise<void> | void): Response {
  const encoder = new TextEncoder();
  let open = true;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          open = false;
        }
      };
      const heartbeat = setInterval(() => write(": keep-alive\n\n"), HEARTBEAT_MS);
      const job = Promise.resolve(work((event) => write(`data: ${JSON.stringify(event)}\n\n`)))
        .catch((error: unknown) => write(`data: ${JSON.stringify({ type: "error", ...errorBody(toAppError(error).code) })}\n\n`))
        .finally(() => {
          clearInterval(heartbeat);
          if (open) controller.close();
          open = false;
        });
      waitUntil(job);
    },
    cancel() {
      open = false;
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}

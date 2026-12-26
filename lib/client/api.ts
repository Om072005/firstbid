"use client";

import type { RunEvent } from "@/lib/agent/pipeline";
import type { errorBody } from "@/lib/errors";
import type { Extraction } from "@/lib/schema";

export type ApiError = ReturnType<typeof errorBody>["error"];
export type StreamEvent = RunEvent | { type: "extraction"; extraction: Extraction } | { type: "error"; error: ApiError };

export class RequestError extends Error {
  constructor(readonly detail: ApiError) {
    super(detail.message);
  }
}

const OFFLINE: ApiError = { code: "internal", message: "We couldn't reach the server. Check your connection and try again.", retryable: true };

export async function request(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init).catch((error: Error) => {
    if (error.name === "AbortError") throw error;
    throw new RequestError(OFFLINE);
  });
  if (response.ok) return response;
  const body = (await response.json().catch(() => undefined)) as { error?: ApiError } | undefined;
  throw new RequestError(body?.error ?? (response.status === 413 ? { ...OFFLINE, code: "too_large", message: "This file is too big for the server.", retryable: false } : OFFLINE));
}

export const postJson = (url: string, body: unknown, signal?: AbortSignal) =>
  request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

/** Yields each Server-Sent Event. Heartbeat comments are skipped. */
export async function* readEvents(response: Response): AsyncGenerator<StreamEvent> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split("\n\n");
    buffer = parts.pop()!;
    for (const part of parts) if (part.startsWith("data: ")) yield JSON.parse(part.slice(6)) as StreamEvent;
  }
}

type UploadConfig = { enabled: boolean; mode: "blob" | "direct"; access: "public" | "private"; maxBytes: number };
export const getUploadConfig = async () => (await request("/api/upload")).json() as Promise<UploadConfig>;

/** Starts a run: through Blob when the deployment has one, otherwise with the file in the request. */
export async function startAnalysis(hash: string, file: Blob, onProgress: (percent: number) => void, signal: AbortSignal): Promise<Response> {
  const options = await getUploadConfig();
  if (options.mode === "direct") {
    return request("/api/analyze", { method: "POST", headers: { "Content-Type": "application/pdf", "X-File-Hash": hash }, body: file, signal });
  }
  const { upload } = await import("@vercel/blob/client");
  const blob = await upload(`uploads/${crypto.randomUUID()}.pdf`, file, {
    access: options.access, handleUploadUrl: "/api/upload", contentType: "application/pdf", abortSignal: signal,
    onUploadProgress: ({ percentage }) => onProgress(Math.round(percentage)),
  });
  return postJson("/api/analyze", { hash, blobUrl: blob.url }, signal);
}

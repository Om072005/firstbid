"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Stage } from "@/lib/agent/pipeline";
import type { StartedStep } from "@/lib/agent/trace";
import { ExtractionSchema, type Extraction, type Requirement, type TenderMeta, type TraceStep, type Warning } from "@/lib/schema";
import { readEvents, request, RequestError, startAnalysis, type ApiError, type StreamEvent } from "./api";
import { loadPdf } from "./pdf-store";
import { readRaw, writeRaw } from "./storage";

export type StageState = { status: "running" | "done" | "failed"; ms?: number; detail?: string };
export type RunState = {
  phase: "loading" | "waiting" | "uploading" | "running" | "ready" | "error";
  percent: number;
  stages: Partial<Record<Stage, StageState>>;
  requirements: Requirement[];
  trace: TraceStep[];
  /** The step under way. */
  doing?: StartedStep;
  warnings: Warning[];
  meta?: TenderMeta;
  extraction?: Extraction;
  error?: ApiError;
  live: boolean;
};

const START: RunState = { phase: "loading", percent: 0, stages: {}, requirements: [], trace: [], warnings: [], live: false };
type Action = StreamEvent | { type: "reset" } | { type: "waiting" } | { type: "uploading"; percent: number };

function reduce(state: RunState, action: Action): RunState {
  switch (action.type) {
    case "reset": return START;
    case "waiting": return { ...state, phase: "waiting" };
    case "uploading": return { ...state, phase: "uploading", percent: action.percent, live: true };
    case "step": return { ...state, phase: "running", live: true, stages: { ...state.stages, [action.stage]: { status: action.status, ms: action.ms, detail: action.detail } } };
    case "meta": return { ...state, meta: action.meta };
    case "requirement": return { ...state, requirements: [...state.requirements, action.requirement] };
    case "doing": return { ...state, doing: action.step };
    case "tool": return { ...state, trace: [...state.trace, action.step], doing: undefined };
    case "warning": return { ...state, warnings: [...state.warnings, action.warning] };
    case "extraction": {
      const { extraction } = action;
      return { ...state, phase: "ready", doing: undefined, extraction, meta: extraction.meta, requirements: extraction.requirements, trace: extraction.trace, warnings: extraction.warnings };
    }
    case "error": return { ...state, phase: "error", doing: undefined, error: action.error };
  }
}

const POLL_MS = 3000;
const POLL_LIMIT = 60;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Opens a tender from the cache, joins a run already under way, or starts one with the PDF in this browser. */
export function useRun(hash: string): RunState & { retry: () => void; cancel: () => void } {
  const [state, dispatch] = useReducer(reduce, START);
  const controller = useRef<AbortController | null>(null);

  const start = useCallback(async () => {
    controller.current?.abort();
    const own = new AbortController();
    controller.current = own;
    const send = (action: Action) => { if (!own.signal.aborted) dispatch(action); };
    send({ type: "reset" });
    try {
      const extraction = await open(hash, own.signal, send);
      writeRaw(`tender:${hash}`, JSON.stringify(extraction));
      send({ type: "extraction", extraction });
    } catch (error) {
      if (own.signal.aborted) return;
      const detail = error instanceof RequestError ? error.detail : { code: "internal" as const, message: "Something went wrong. Try again.", retryable: true };
      send({ type: "error", error: detail });
    }
  }, [hash]);

  useEffect(() => {
    void start();
    return () => controller.current?.abort();
  }, [start]);

  const cancel = useCallback(() => {
    controller.current?.abort();
    dispatch({ type: "error", error: { code: "busy", message: "You stopped this run.", retryable: true } });
  }, []);
  return { ...state, retry: start, cancel };
}

async function open(hash: string, signal: AbortSignal, send: (action: Action) => void): Promise<Extraction> {
  const cached = await poll(hash, signal, send);
  if (cached) return cached;
  const saved = savedCopy(hash);
  if (saved) return saved;
  const file = await loadPdf(hash);
  if (!file) throw new RequestError({ code: "not_found", message: "We don't have this tender any more. Upload the PDF again.", retryable: false });

  send({ type: "uploading", percent: 0 });
  let response: Response;
  try {
    response = await startAnalysis(hash, file, (percent) => send({ type: "uploading", percent }), signal);
  } catch (error) {
    if (!(error instanceof RequestError) || error.detail.code !== "busy") throw error;
    const other = await poll(hash, signal, send, true);
    if (other) return other;
    throw error;
  }
  for await (const event of readEvents(response)) {
    if (event.type === "extraction") return event.extraction;
    if (event.type === "error") throw new RequestError(event.error);
    send(event);
  }
  // The connection dropped, but the server finishes the run and caches it.
  const finished = await poll(hash, signal, send, true);
  if (finished) return finished;
  throw new RequestError({ code: "timeout", message: "The connection dropped before the result arrived. Try again.", retryable: true });
}

async function poll(hash: string, signal: AbortSignal, send: (action: Action) => void, expectRunning = false): Promise<Extraction | undefined> {
  for (let i = 0; i < POLL_LIMIT; i++) {
    try {
      const body = (await (await request(`/api/result?hash=${hash}`, { signal })).json()) as { status: string; extraction?: Extraction };
      if (body.extraction) return body.extraction;
      send({ type: "waiting" });
    } catch (error) {
      if (!(error instanceof RequestError) || error.detail.code !== "not_found") throw error;
      if (!expectRunning || i > 0) return undefined;
    }
    await pause(POLL_MS);
    signal.throwIfAborted();
  }
  return undefined;
}

function savedCopy(hash: string): Extraction | undefined {
  try {
    const parsed = ExtractionSchema.safeParse(JSON.parse(readRaw(`tender:${hash}`) ?? "null"));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

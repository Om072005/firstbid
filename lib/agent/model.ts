import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, NoObjectGeneratedError, type LanguageModel } from "ai";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";

export type ModelChoice = { id: string; model: LanguageModel; readsPdf: boolean };

/** The primary model, then the fallback. Both sit on one key; a local server replaces them in development. */
export function modelLadder(): ModelChoice[] {
  if (!config.hasModel) return [];
  const ids = [...new Set([config.modelPrimary, config.modelFallback])];
  if (config.localModelUrl) {
    const local = createOpenAICompatible({ name: "local", baseURL: config.localModelUrl, supportsStructuredOutputs: true });
    return [{ id: config.modelPrimary, model: local(config.modelPrimary), readsPdf: false }];
  }
  const google = createGoogleGenerativeAI();
  return ids.map((id) => ({ id, model: google(id), readsPdf: true }));
}

const BACKOFF_MS = [1000, 3000];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type Attempt = { choice: ModelChoice; signal: AbortSignal; schemaError?: string };
export type LadderResult<T> = { value: T; modelId: string; retried: boolean };

/**
 * Same model again after a short wait, then the fallback, then a clear error.
 * A reply that breaks the schema is retried once with the validation error fed back.
 */
export async function withLadder<T>(run: (attempt: Attempt) => Promise<T>, outer?: AbortSignal): Promise<LadderResult<T>> {
  const ladder = modelLadder();
  if (!ladder.length) throw new AppError("model_unavailable");
  let lastError: unknown;
  let schemaError: string | undefined;
  let tries = 0;

  for (const choice of ladder) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (outer?.aborted) throw new AppError("timeout");
      const timeout = AbortSignal.timeout(config.modelTimeoutMs);
      try {
        const value = await run({ choice, signal: outer ? AbortSignal.any([outer, timeout]) : timeout, schemaError });
        return { value, modelId: choice.id, retried: tries > 0 };
      } catch (error) {
        lastError = error;
        tries++;
        console.warn("model call failed", choice.id, describe(error));
        if (NoObjectGeneratedError.isInstance(error)) schemaError = String(error.cause ?? error.message).slice(0, 1500);
        else if (APICallError.isInstance(error) && !error.isRetryable) break;
        if (attempt === 0) await wait(BACKOFF_MS[Math.min(tries - 1, 1)]);
      }
    }
  }
  const timedOut = lastError instanceof Error && ["TimeoutError", "AbortError"].includes(lastError.name);
  throw new AppError(timedOut ? "timeout" : "model_unavailable", lastError);
}

const describe = (error: unknown) =>
  APICallError.isInstance(error) ? `http ${error.statusCode ?? "?"}` : error instanceof Error ? error.name : "unknown";

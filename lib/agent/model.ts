import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, NoObjectGeneratedError, type LanguageModel } from "ai";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";

export type ModelChoice = { id: string; model: LanguageModel; readsPdf: boolean };

/** The primary model, then the fallback. Both sit on one key; a local server replaces them in development. */
export function modelLadder(): ModelChoice[] {
  if (!config.hasModel) return [];
  const ids = [...new Set([config.modelPrimary, ...config.modelFallbacks])];
  if (config.localModelUrl) {
    const local = createOpenAICompatible({ name: "local", baseURL: config.localModelUrl, supportsStructuredOutputs: true });
    return [{ id: config.modelPrimary, model: local(config.modelPrimary), readsPdf: false }];
  }
  const google = createGoogleGenerativeAI();
  const ladder = ids.map((id) => ({ id, model: google(id), readsPdf: true }));
  return [...ladder.filter((choice) => !isResting(choice.id)), ...ladder.filter((choice) => isResting(choice.id))];
}

const REST_MS = 5 * 60_000;
const resting = new Map<string, number>();
const isResting = (id: string) => (resting.get(id) ?? 0) > Date.now();
/** A model that hung or ran out of quota goes to the back of the queue for five minutes. */
export const restModel = (id: string) => void resting.set(id, Date.now() + REST_MS);

const BACKOFF_MS = [1000, 3000];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type Attempt = { choice: ModelChoice; signal: AbortSignal; schemaError?: string };
export type LadderResult<T> = { value: T; modelId: string; retried: boolean };

/**
 * Same model again after a short wait, then the fallbacks, then a clear error. A model that hung or is out of quota isn't retried.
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
        else if (isTimeout(error) || statusOf(error) === 429) {
          restModel(choice.id);
          break;
        } else if (APICallError.isInstance(error) && !error.isRetryable) break;
        if (attempt === 0) await wait(BACKOFF_MS[Math.min(tries - 1, 1)]);
      }
    }
  }
  throw new AppError(isTimeout(lastError) ? "timeout" : "model_unavailable", lastError);
}

const isTimeout = (error: unknown) => error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name);
/** Errors inside a stream carry the status too, but in a different class. */
const statusOf = (error: unknown) => (error as { statusCode?: number } | undefined)?.statusCode;
const describe = (error: unknown) =>
  statusOf(error) ? `http ${statusOf(error)}` : error instanceof Error ? error.name : "unknown";

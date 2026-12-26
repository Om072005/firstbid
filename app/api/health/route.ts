import { generateText } from "ai";
import { modelLadder } from "@/lib/agent/model";
import { config } from "@/lib/config";
import { errorResponse } from "@/lib/errors";
import { enforceLimit } from "@/lib/ratelimit";
import { checkStore } from "@/lib/store";

export const maxDuration = 30;
const CHECKS_PER_HOUR = 20;
const KEEP_MS = 5 * 60_000;

type Health = Awaited<ReturnType<typeof check>>;
let last: { at: number; health: Promise<Health> } | undefined;

/** Run before a demo. Reports reachable or not, never key values. One real check serves everyone for five minutes. */
export async function GET(request: Request) {
  try {
    enforceLimit(request, "health", CHECKS_PER_HOUR);
    if (!last || Date.now() - last.at > KEEP_MS) last = { at: Date.now(), health: check() };
    const health = await last.health;
    return Response.json({ ...health, checkedAt: new Date(last.at).toISOString() }, { status: health.ok || config.demoMode ? 200 : 503 });
  } catch (error) {
    return errorResponse(error);
  }
}

async function check() {
  const [store, ...models] = await Promise.all([
    checkStore(),
    ...modelLadder().map(async (choice) => ({ id: choice.id, ok: await isReachable(choice.model) })),
  ]);
  return { ok: store && models.some((model) => model.ok), store: { kind: config.hasBlob ? "blob" : "local", ok: store }, models, demoMode: config.demoMode };
}

const isReachable = (model: Parameters<typeof generateText>[0]["model"]) =>
  generateText({ model, prompt: "Reply with OK.", maxRetries: 0, abortSignal: AbortSignal.timeout(20_000) }).then(() => true, () => false);

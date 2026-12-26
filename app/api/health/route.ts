import { generateText } from "ai";
import { modelLadder } from "@/lib/agent/model";
import { config } from "@/lib/config";
import { errorResponse } from "@/lib/errors";
import { enforceLimit } from "@/lib/ratelimit";
import { checkStore } from "@/lib/store";

export const maxDuration = 30;
const CHECKS_PER_HOUR = 20;

/** Run before a demo. Reports reachable or not, never key values. */
export async function GET(request: Request) {
  try {
    enforceLimit(request, "health", CHECKS_PER_HOUR);
    const [store, ...models] = await Promise.all([
      checkStore(),
      ...modelLadder().map(async (choice) => ({ id: choice.id, ok: await isReachable(choice.model) })),
    ]);
    const ok = store && models.some((model) => model.ok);
    return Response.json({ ok, store: { kind: config.hasBlob ? "blob" : "local", ok: store }, models, demoMode: config.demoMode }, { status: ok || config.demoMode ? 200 : 503 });
  } catch (error) {
    return errorResponse(error);
  }
}

const isReachable = (model: Parameters<typeof generateText>[0]["model"]) =>
  generateText({ model, prompt: "Reply with OK.", maxRetries: 0, abortSignal: AbortSignal.timeout(20_000) }).then(() => true, () => false);

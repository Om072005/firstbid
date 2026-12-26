import { pendingWorks } from "@/lib/agent/judge";
import { config } from "@/lib/config";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceLimit } from "@/lib/ratelimit";
import { recheck } from "@/lib/recheck";
import { readBody } from "@/lib/request";
import { RecheckRequestSchema } from "@/lib/schema";
import { getTender } from "@/lib/tender";

export const maxDuration = 60;
const MAX_BODY = 200_000;

export async function POST(request: Request) {
  try {
    const { hash, facts, lotId, judgements = {} } = await readBody(request, RecheckRequestSchema, MAX_BODY);
    // Only a tender this server read is judged, so nobody can put their own text in front of the model.
    const tender = (await getTender(hash))?.extraction;
    if (!tender) throw new AppError("not_found");
    if (config.hasModel && pendingWorks(tender.requirements, facts, judgements).length) enforceLimit(request, "recheck", config.recheckPerHour);
    return Response.json(await recheck(tender, facts, lotId, judgements));
  } catch (error) {
    return errorResponse(error);
  }
}

import { AppError, errorResponse } from "@/lib/errors";
import { recheck } from "@/lib/recheck";
import { readBody } from "@/lib/request";
import { RecheckRequestSchema } from "@/lib/schema";
import { getExtraction } from "@/lib/tender";

export const maxDuration = 60;
const MAX_BODY = 1_500_000;

export async function POST(request: Request) {
  try {
    const { hash, facts, lotId, judgements, extraction } = await readBody(request, RecheckRequestSchema, MAX_BODY);
    // The browser's own copy only ever affects that browser's result, and only when ours is gone.
    const tender = (await getExtraction(hash)) ?? (extraction?.fileHash === hash ? extraction : undefined);
    if (!tender) throw new AppError("not_found");
    return Response.json(await recheck(tender, facts, lotId, judgements));
  } catch (error) {
    return errorResponse(error);
  }
}

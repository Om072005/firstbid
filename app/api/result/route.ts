import type { NextRequest } from "next/server";
import { AppError, errorResponse } from "@/lib/errors";
import { HashSchema } from "@/lib/schema";
import { isRunning } from "@/lib/store";
import { getExtraction, getPages } from "@/lib/tender";

/** The cached extraction, or its page text with `?view=pages` for the proof panel when the PDF is gone. */
export async function GET(request: NextRequest) {
  try {
    const hash = HashSchema.safeParse(request.nextUrl.searchParams.get("hash"));
    if (!hash.success) throw new AppError("bad_request");
    if (request.nextUrl.searchParams.get("view") === "pages") {
      const pages = await getPages(hash.data);
      if (!pages) throw new AppError("not_found");
      return Response.json({ pages });
    }
    const extraction = await getExtraction(hash.data);
    if (extraction) return Response.json({ status: "ready", extraction });
    if (await isRunning(hash.data)) return Response.json({ status: "running" });
    throw new AppError("not_found");
  } catch (error) {
    return errorResponse(error);
  }
}

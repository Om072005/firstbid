import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { waitUntil } from "@vercel/functions";
import { config, MAX_DIRECT_BYTES, MAX_FILE_BYTES } from "@/lib/config";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceLimit } from "@/lib/ratelimit";
import { sweepUploads, UPLOAD_PREFIX } from "@/lib/store";

const TOKEN_LIFETIME_MS = 10 * 60_000;

/** How this deployment takes files: straight to Blob, or inside the analyze request when there is no store. */
export function GET() {
  return Response.json({
    enabled: !config.demoMode && config.hasModel,
    mode: config.hasBlob ? "blob" : "direct",
    access: process.env.BLOB_ACCESS === "public" ? "public" : "private",
    maxBytes: config.hasBlob || !process.env.VERCEL ? MAX_FILE_BYTES : MAX_DIRECT_BYTES,
  });
}

export async function POST(request: Request) {
  try {
    if (config.demoMode) throw new AppError("demo_only");
    if (!config.hasBlob) throw new AppError("bad_request");
    enforceLimit(request, "upload", config.analyzePerHour * 2);
    const body = (await request.json()) as HandleUploadBody;
    const reply = await handleUpload({
      body, request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(UPLOAD_PREFIX)) throw new AppError("bad_request");
        return {
          allowedContentTypes: ["application/pdf"],
          maximumSizeInBytes: MAX_FILE_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + TOKEN_LIFETIME_MS,
        };
      },
    });
    waitUntil(sweepUploads());
    return Response.json(reply);
  } catch (error) {
    return errorResponse(error);
  }
}

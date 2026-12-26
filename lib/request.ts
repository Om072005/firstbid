import type { z } from "zod";
import { AppError } from "./errors";

/** Reads and validates a JSON body, refusing oversized ones before parsing. */
export async function readBody<T extends z.ZodType>(request: Request, schema: T, maxBytes: number): Promise<z.infer<T>> {
  // Anything but JSON could be sent by another website without the browser asking first.
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AppError("bad_request");
  const text = await request.text();
  if (text.length > maxBytes) throw new AppError("bad_request");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new AppError("bad_request", error);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AppError("bad_request", parsed.error);
  return parsed.data;
}

"use client";

import { errorBody, type ErrorCode } from "@/lib/errors";
import { RequestError } from "./api";

const MAX_PAGES = 300;
const fail = (code: ErrorCode) => new RequestError(errorBody(code).error);

/** Cheap checks before anything is uploaded. Returns the file's SHA-256. */
export async function checkFile(file: File, maxBytes: number): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 1024));
  if (head.startsWith("PK")) throw fail("zip_file");
  if (!head.includes("%PDF-")) throw fail("not_pdf");
  if (bytes.byteLength > maxBytes) throw fail("too_large");

  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const { pdfjs } = await import("@/components/run/pdfjs");
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) throw fail("too_many_pages");
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw fail((error as Error).name === "PasswordException" ? "encrypted" : "corrupt");
  } finally {
    await task.destroy();
  }
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

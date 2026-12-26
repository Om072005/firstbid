export const ERROR_CODES = [
  "not_pdf", "zip_file", "encrypted", "corrupt", "too_large", "too_many_pages", "not_a_tender", "rate_limited",
  "model_unavailable", "timeout", "busy", "not_found", "bad_request", "demo_only", "internal",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

const DETAILS: Record<ErrorCode, { message: string; status: number; retryable: boolean }> = {
  not_pdf: { message: "This isn't a PDF. Upload the tender document as a PDF.", status: 415, retryable: false },
  zip_file: { message: "This is a ZIP. Extract it and upload the main tender PDF.", status: 415, retryable: false },
  encrypted: { message: "This PDF is password-protected. Upload an unlocked copy.", status: 422, retryable: false },
  corrupt: { message: "This PDF is damaged or half-downloaded. Download it again and retry.", status: 422, retryable: false },
  too_large: { message: "This file is over the size limit. Upload only the pages with the bid terms.", status: 413, retryable: false },
  too_many_pages: { message: "This PDF has over 300 pages. Eligibility is usually in the first 40; upload just those.", status: 413, retryable: false },
  not_a_tender: { message: "This doesn't look like a tender document. Upload the bid or tender PDF.", status: 422, retryable: false },
  rate_limited: { message: "You've reached this hour's limit for live checks. The sample tenders still work.", status: 429, retryable: true },
  model_unavailable: { message: "The reading model is unavailable right now. Try again, or open a sample tender.", status: 503, retryable: true },
  timeout: { message: "Reading this tender took too long. Try again.", status: 504, retryable: true },
  busy: { message: "This tender is already being read. The result will appear shortly.", status: 409, retryable: true },
  not_found: { message: "We don't have this tender any more. Upload the PDF again.", status: 404, retryable: false },
  bad_request: { message: "Something in that request wasn't valid. Refresh the page and try again.", status: 400, retryable: false },
  demo_only: { message: "Live uploads are paused. The sample tenders still work in full.", status: 503, retryable: false },
  internal: { message: "Something went wrong on our side. Try again.", status: 500, retryable: true },
};

export class AppError extends Error {
  constructor(readonly code: ErrorCode, cause?: unknown) {
    super(DETAILS[code].message, { cause });
    this.name = "AppError";
  }
}

export const toAppError = (error: unknown): AppError => (error instanceof AppError ? error : new AppError("internal", error));

export function errorBody(code: ErrorCode) {
  const { message, retryable } = DETAILS[code];
  return { error: { code, message, retryable } };
}

export function errorResponse(error: unknown): Response {
  const { code, cause } = toAppError(error);
  if (code === "internal") console.error("unhandled", cause instanceof Error ? cause.message : cause);
  return Response.json(errorBody(code), { status: DETAILS[code].status });
}

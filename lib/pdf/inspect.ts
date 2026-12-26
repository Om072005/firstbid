import { getDocumentProxy } from "unpdf";
import { MAX_FILE_BYTES, MAX_PAGES } from "@/lib/config";
import { AppError } from "@/lib/errors";
import type { TenderMeta } from "@/lib/schema";
import { hasDevanagari } from "./normalize-text";

const MIN_PAGE_CHARS = 50;
const TENDER_WORDS = /\b(tender|bid|bidder|bidders|emd|earnest money|quotation|rfp|nit|eligibility|procurement)\b/gi;
const MIN_TENDER_WORDS = 5;

export type Inspection = {
  pageTexts: string[];
  scannedPages: number[];
  languages: TenderMeta["languages"];
  pageLabels: Record<string, string>;
  looksLikeTender: boolean;
};

/** Refuses anything that is not an ordinary PDF before it is parsed. */
export function checkHeader(bytes: Uint8Array): void {
  const head = String.fromCharCode(...bytes.slice(0, 1024));
  if (head.startsWith("PK")) throw new AppError("zip_file");
  if (!head.includes("%PDF-")) throw new AppError("not_pdf");
  if (bytes.byteLength > MAX_FILE_BYTES) throw new AppError("too_large");
}

export async function inspectDocument(bytes: Uint8Array): Promise<Inspection> {
  checkHeader(bytes);
  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  const pdf = await getDocumentProxy(bytes.slice()).catch((error: unknown) => {
    throw new AppError((error as Error)?.name === "PasswordException" ? "encrypted" : "corrupt", error);
  });
  try {
    if (pdf.numPages > MAX_PAGES) throw new AppError("too_many_pages");
    if (!pdf.numPages) throw new AppError("corrupt");
    const pageTexts: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) pageTexts.push(await pageText(pdf, n));

    const all = pageTexts.join("\n");
    const scannedPages = pageTexts.flatMap((text, i) => (text.replace(/\s/g, "").length < MIN_PAGE_CHARS ? [i + 1] : []));
    return {
      pageTexts,
      scannedPages,
      languages: hasDevanagari(all) ? ["en", "hi"] : ["en"],
      pageLabels: printedLabels(pageTexts),
      looksLikeTender: scannedPages.length > pageTexts.length / 2 || (all.match(TENDER_WORDS)?.length ?? 0) >= MIN_TENDER_WORDS,
    };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;

/** Page text with a line break wherever pdf.js reports one, or the baseline moves. */
async function pageText(pdf: Pdf, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const { items } = await page.getTextContent();
  let text = "";
  let lastY: number | undefined;
  for (const item of items) {
    if (!("str" in item)) continue;
    const y = item.transform[5] as number;
    if (lastY !== undefined && Math.abs(y - lastY) > 2 && !text.endsWith("\n")) text += "\n";
    text += item.str;
    if (item.hasEOL) text += "\n";
    lastY = y;
  }
  page.cleanup();
  return text;
}

/** Page numbers as printed, kept only where they differ from the PDF's own count. */
function printedLabels(pageTexts: string[]): Record<string, string> {
  const pattern = /(?:page\s*(\d{1,3})\s*of\s*\d{1,3}|\b(\d{1,3})\s*\|\s*p\s*a\s*g\s*e)/i;
  const labels = pageTexts.flatMap((text, i) => {
    const edges = `${text.slice(0, 200)}\n${text.slice(-200)}`;
    const match = edges.match(pattern);
    const label = match?.[1] ?? match?.[2];
    return label && Number(label) !== i + 1 ? [[String(i + 1), label] as const] : [];
  });
  return Object.fromEntries(labels);
}

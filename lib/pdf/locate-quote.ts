import type { Citation } from "@/lib/schema";
import { squash, toWords } from "./normalize-text";

const MIN_OVERLAP = 0.85;
const MIN_WORDS = 3;

export type Located = { pages: number[]; citation: Citation };

/**
 * Finds the pages a quote is printed on. The model's page number is only a hint for ordering;
 * a quote that is on no page comes back "unverified", or "scanned" when the hinted page has no text.
 */
export function locateQuote(quote: string, pageTexts: string[], scannedPages: number[], pageHint?: number): Located {
  const words = toWords(quote);
  const byHint = (a: number, b: number) => Math.abs(a - (pageHint ?? 1)) - Math.abs(b - (pageHint ?? 1));

  if (words.length >= MIN_WORDS) {
    const pageWords = pageTexts.map(toWords);
    const needle = squash(words);
    const exact = pageWords.flatMap((page, i) => (squash(page).includes(needle) ? [i + 1] : []));
    if (exact.length) return { pages: exact.sort(byHint).slice(0, 3), citation: "verified" };

    const fuzzy = pageWords
      .map((page, i) => ({ page: i + 1, score: overlap(words, page) }))
      .filter((hit) => hit.score >= MIN_OVERLAP)
      .sort((a, b) => b.score - a.score || byHint(a.page, b.page));
    if (fuzzy.length) return { pages: [fuzzy[0].page], citation: "verified" };

    for (let i = 0; i + 1 < pageWords.length; i++) {
      const tail = pageWords[i].slice(-words.length * 2);
      const head = pageWords[i + 1].slice(0, words.length * 2);
      if (overlap(words, [...tail, ...head]) >= MIN_OVERLAP) return { pages: [i + 1, i + 2], citation: "verified" };
    }
  }
  if (pageHint && scannedPages.includes(pageHint)) return { pages: [pageHint], citation: "scanned" };
  if (scannedPages.length === pageTexts.length) return { pages: pageHint ? [pageHint] : [], citation: "scanned" };
  return { pages: [], citation: "unverified" };
}

/** Best share of the quote's words found inside one window of the page. Every number must be present. */
function overlap(quote: string[], page: string[]): number {
  const need = countWords(quote);
  const numbers = quote.filter((word) => /^\d/.test(word));
  const size = Math.ceil(quote.length * 1.6) + 6;
  const inWindow = new Map<string, number>();
  let matched = 0;
  let best = 0;
  for (let end = 0; end < page.length; end++) {
    const word = page[end];
    const count = (inWindow.get(word) ?? 0) + 1;
    inWindow.set(word, count);
    if (count <= (need.get(word) ?? 0)) matched++;
    if (end >= size) {
      const old = page[end - size];
      const left = (inWindow.get(old) ?? 0) - 1;
      inWindow.set(old, left);
      if (left < (need.get(old) ?? 0)) matched--;
    }
    if (matched / quote.length > best && numbers.every((n) => (inWindow.get(n) ?? 0) > 0)) best = matched / quote.length;
  }
  return best;
}

function countWords(words: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

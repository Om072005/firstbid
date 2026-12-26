import { toWords } from "./normalize-text";

const STOP = new Set(["the", "of", "and", "or", "in", "to", "a", "as", "per", "for", "is", "be", "by", "with", "on"]);
const SNIPPET_CHARS = 280;

export type SearchHit = { page: number; score: number; snippet: string };

/** Keyword search over page text: rare words weigh more, exact phrases win. */
export function searchPages(query: string, pageTexts: string[], limit = 5): SearchHit[] {
  const terms = [...new Set(toWords(query))].filter((term) => !STOP.has(term));
  if (!terms.length) return [];
  const pages = pageTexts.map((text) => ({ text, words: toWords(text) }));
  const weight = new Map(terms.map((term) => {
    const containing = pages.filter((page) => page.words.includes(term)).length;
    return [term, Math.log(1 + pages.length / (1 + containing))];
  }));
  const phrase = toWords(query).join(" ");

  return pages
    .map(({ text, words }, i) => {
      const base = terms.reduce((sum, term) => {
        const count = words.filter((word) => word === term).length;
        return sum + (count ? (1 + Math.log(count)) * (weight.get(term) ?? 0) : 0);
      }, 0);
      const bonus = phrase.includes(" ") && words.join(" ").includes(phrase) ? 5 : 0;
      return { page: i + 1, score: base + bonus, snippet: snippet(text, terms) };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function snippet(text: string, terms: string[]): string {
  const flat = text.replace(/\s+/g, " ");
  const lower = flat.toLowerCase();
  const longest = [...terms].sort((a, b) => b.length - a.length).find((term) => lower.includes(term));
  const at = longest ? lower.indexOf(longest) : 0;
  const start = Math.max(0, at - SNIPPET_CHARS / 3);
  return flat.slice(start, start + SNIPPET_CHARS).trim();
}

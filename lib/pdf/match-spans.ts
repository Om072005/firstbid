import { toWords } from "./normalize-text";

/** Indexes of the text-layer spans a quote covers: an exact run first, then the densest cluster of its words. */
export function matchSpans(quote: string, spans: string[]): number[] {
  const needle = toWords(quote);
  if (!needle.length) return [];
  const words = spans.flatMap((text, span) => toWords(text).map((word) => ({ word, span })));
  const spansOf = (list: typeof words) => [...new Set(list.map(({ span }) => span))];

  const joined = words.map(({ word }) => word).join("");
  const at = joined.indexOf(needle.join(""));
  if (at >= 0) {
    const end = at + needle.join("").length;
    let position = 0;
    return spansOf(words.filter(({ word }) => {
      const from = position;
      position += word.length;
      return from < end && position > at;
    }));
  }

  const wanted = new Set(needle);
  const size = Math.ceil(needle.length * 1.6) + 6;
  let best = { score: 0, from: 0 };
  for (let from = 0; from < Math.max(1, words.length - needle.length / 2); from++) {
    const score = new Set(words.slice(from, from + size).filter(({ word }) => wanted.has(word)).map(({ word }) => word)).size;
    if (score > best.score) best = { score, from };
  }
  if (best.score < wanted.size * 0.7) return [];
  return spansOf(words.slice(best.from, best.from + size).filter(({ word }) => wanted.has(word)));
}

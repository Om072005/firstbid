import { locateQuote } from "./locate-quote";

const MIN_QUOTE_WORDS = 6;
const LEFT_OUT = "I left out a sentence here: I couldn't find its quotation in the tender.";

/** Passages in quotation marks long enough to be the tender's words rather than a name. */
function quotesIn(text: string): string[] {
  const quotes: string[] = [];
  const opening = /(?<=^|[\s(:*])["“](?=\S)/g;
  for (let open = opening.exec(text); open; open = opening.exec(text)) {
    const rest = text.slice(open.index + 1);
    const length = rest.search(/(?<=\S)["”](?=$|[\s.,;:)[*])/);
    if (length < 0) break;
    quotes.push(rest.slice(0, length));
    opening.lastIndex = open.index + length + 2;
  }
  return quotes.filter((quote) => quote.trim().split(/\s+/).length >= MIN_QUOTE_WORDS);
}

/**
 * Holds a streamed answer back one line at a time, and drops a line that quotes words the tender doesn't contain.
 * A page number next to an invented quote would make it look proven. Lines that pass go through `review` last.
 */
export function quoteChecker(pageTexts: string[], scannedPages: number[], review: (line: string) => string = (line) => line) {
  let held = "";
  const check = (line: string) =>
    quotesIn(line.trimEnd()).every((quote) => locateQuote(quote, pageTexts, scannedPages).citation !== "unverified") ? review(line) : `${LEFT_OUT}${line.endsWith("\n") ? "\n" : ""}`;
  return {
    push(text: string): string {
      const lines = (held + text).split(/(?<=\n)/);
      held = lines.at(-1)!.endsWith("\n") ? "" : lines.pop()!;
      return lines.map(check).join("");
    },
    end(): string {
      const last = held;
      held = "";
      return last && check(last);
    },
  };
}

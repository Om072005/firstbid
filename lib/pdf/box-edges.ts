type Line = { top: number; bottom: number };

const middle = (line: Line) => (line.top + line.bottom) / 2;

/**
 * The top and bottom of the box round a quote. It gets a margin where there is white space, and stops
 * halfway to the next line where there isn't, so it never covers words that aren't in the quote.
 */
export function boxEdges(quote: Line[], page: Line[], pad: number): Line {
  const top = Math.min(...quote.map((line) => line.top));
  const bottom = Math.max(...quote.map((line) => line.bottom));
  const first = Math.min(...quote.map(middle));
  const last = Math.max(...quote.map(middle));
  const half = (quote[0].bottom - quote[0].top) / 2;
  const above = Math.max(-Infinity, ...page.filter((line) => middle(line) < first - half).map((line) => line.bottom));
  const below = Math.min(Infinity, ...page.filter((line) => middle(line) > last + half).map((line) => line.top));
  return { top: Math.max(top - pad, (top + above) / 2), bottom: Math.min(bottom + pad, (bottom + below) / 2) };
}

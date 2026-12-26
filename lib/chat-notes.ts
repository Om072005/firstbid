/** The chat streams plain text. A line that starts with this mark is a step the agent took, not part of its answer. */
const MARK = "\u001e";
const MAX_QUERY_CHARS = 60;

const list = (pages: number[]) => `page${pages.length === 1 ? "" : "s"} ${pages.join(", ")}`;
const pagesOf = (output: unknown) => (Array.isArray(output) ? output.map((item) => (item as { page?: number }).page).filter((page) => page !== undefined) : []);

/** One line saying what the agent just did, built from the call itself. */
export function toolNote(tool: string, input: unknown, output: unknown): string | undefined {
  const pages = pagesOf(output);
  switch (tool) {
    case "search_tender": {
      const query = String((input as { query?: string }).query ?? "").replace(/\s+/g, " ").slice(0, MAX_QUERY_CHARS);
      return `Searched for “${query}”: ${pages.length ? list(pages) : "no match"}`;
    }
    case "read_pages": return pages.length ? `Read ${list(pages)}` : undefined;
    case "get_result": return "Looked up your result";
    case "draft_cover_letter": return "Drafted the letter from your answers";
    default: return undefined;
  }
}

export const encodeNote = (note: string) => `${MARK}${note}\n`;

/** Models sometimes cite a tool as if it were a page: "[get_result]" or "[p. 2, get_result]". */
const withoutToolNames = (text: string) => text.replace(/[,;]?\s*\b(?:get_result|search_tender|read_pages|draft_cover_letter)\b/g, "").replace(/\s*\[\s*\]/g, "");

/** Splits a reply, which may still be arriving, into the agent's steps and its answer. */
export function splitReply(text: string): { notes: string[]; content: string } {
  const lines = text.split(/(?<=\n)/);
  return {
    notes: lines.filter((line) => line.startsWith(MARK) && line.endsWith("\n")).map((line) => line.slice(1).trim()),
    content: withoutToolNames(lines.filter((line) => !line.startsWith(MARK)).join("")),
  };
}

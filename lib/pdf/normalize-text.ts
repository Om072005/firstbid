/** Lower-cased Latin words and numbers, with PDF artefacts (ligatures, split words, Devanagari) removed. */
export function toWords(text: string): string[] {
  return text
    .normalize("NFKC")
    .replace(/[\u00ad\u200b-\u200d\ufeff]/g, "")
    .replace(/([a-z])-\s*\n\s*([a-z])/gi, "$1$2")
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/(\d)\.0+(?!\d)/g, "$1")
    .match(/[a-z]+|\d+(?:\.\d+)?/g) ?? [];
}

/** Words joined with nothing between them, so odd spacing inside words cannot break a match. */
export const squash = (words: string[]) => words.join("");

export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097f]/.test(text);
}

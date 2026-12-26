const UNITS: Record<string, number> = {
  hundred: 1e2, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, million: 1e6,
  crore: 1e7, crores: 1e7, cr: 1e7, crs: 1e7,
};

const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};

const NUMBER_PATTERN = /(\d[\d,]*(?:\.\d+)?)\s*(hundred|thousand|lakhs?|lacs?|million|crores?|crs?)?\b/i;

/** Reads an amount as printed in a tender ("₹ 1,25,00,000", "1.25 Cr", "Rupees One Crore") into whole rupees. */
export function parseInr(raw: string | undefined | null, statedUnit?: string): number | undefined {
  if (!raw) return undefined;
  const text = raw.normalize("NFKC").replace(/\((?:s|in words)\)/gi, " ").replace(/\/-/g, " ").trim();

  const match = text.match(NUMBER_PATTERN);
  if (match) {
    const value = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(value)) return undefined;
    const unit = (match[2] ?? statedUnit ?? "").toLowerCase();
    return Math.round(value * (UNITS[unit] ?? 1));
  }
  return parseWords(text);
}

function parseWords(text: string): number | undefined {
  const tokens = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let seen = false;
  for (const token of tokens) {
    if (token in WORDS) {
      current += WORDS[token];
      seen = true;
    } else if (token in UNITS && seen) {
      if (token === "hundred") {
        current = (current || 1) * 100;
      } else {
        total += (current || 1) * UNITS[token];
        current = 0;
      }
    }
  }
  return seen ? total + current : undefined;
}

const trim = (value: number) => Number(value.toFixed(2)).toLocaleString("en-IN");

/** "₹50 lakh", "₹1.25 crore", "₹75,000". */
export function formatInr(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)} crore`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)} lakh`;
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

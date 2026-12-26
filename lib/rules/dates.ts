const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, "0");

/** Parses dates as Indian tenders print them (day first) into ISO time at +05:30. */
export function parseTenderDate(raw: string): string | undefined {
  const text = raw.normalize("NFKC").toLowerCase();
  const day = findDay(text);
  if (!day) return undefined;
  const { y, m, d, rest } = day;
  if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return undefined;
  const time = findTime(rest);
  if (!time) return `${y}-${pad(m)}-${pad(d)}T23:59:00+05:30`;
  return `${y}-${pad(m)}-${pad(d)}T${pad(time.h)}:${pad(time.min)}:00+05:30`;
}

function findDay(text: string) {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return { y: +iso[1], m: +iso[2], d: +iso[3], rest: after(text, iso) };
  const numeric = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/);
  if (numeric) return { d: +numeric[1], m: +numeric[2], y: fullYear(numeric[3]), rest: after(text, numeric) };
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const worded = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s.,-]*(?:day of )?${month}[\\s.,-]*(\\d{4})\\b`));
  if (worded) return { d: +worded[1], m: MONTHS.indexOf(worded[2]) + 1, y: +worded[3], rest: after(text, worded) };
  const american = text.match(new RegExp(`\\b${month}[\\s.]*(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(\\d{4})\\b`));
  if (american) return { d: +american[2], m: MONTHS.indexOf(american[1]) + 1, y: +american[3], rest: after(text, american) };
  return undefined;
}

const after = (text: string, match: RegExpMatchArray) => text.slice((match.index ?? 0) + match[0].length);
const fullYear = (value: string) => (value.length === 2 ? 2000 + Number(value) : Number(value));

function findTime(text: string) {
  const match = text.match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(a\.?m|p\.?m|noon)?/) ?? text.match(/(\d{1,2})()\s*(a\.?m|p\.?m|noon)/);
  if (!match) return undefined;
  let h = Number(match[1]);
  const min = Number(match[2] || 0);
  const suffix = match[3]?.replace(/\./g, "");
  if (suffix === "pm" && h < 12) h += 12;
  if (suffix === "am" && h === 12) h = 0;
  return h < 24 && min < 60 ? { h, min } : undefined;
}

/** Calendar days between two instants, counted in IST. */
export function daysUntil(at: string, now: Date): number {
  const istDay = (time: number) => Math.floor((time + 5.5 * 3_600_000) / DAY_MS);
  return istDay(new Date(at).getTime()) - istDay(now.getTime());
}

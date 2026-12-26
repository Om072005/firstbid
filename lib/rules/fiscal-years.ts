/** "2024-25" for the financial year that starts on 1 April 2024. */
export const fyLabel = (startYear: number) => `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;

/** First calendar year of the last financial year completed before the given moment, in IST. */
export function lastCompletedFyStart(closing: string | Date): number {
  const ist = new Date(new Date(closing).getTime() + 5.5 * 3_600_000);
  const year = ist.getUTCFullYear();
  return ist.getUTCMonth() >= 3 ? year - 1 : year - 2;
}

/** The last `count` completed financial years before bid closing, oldest first. */
export function lastFinancialYears(closing: string | Date, count: number): string[] {
  const last = lastCompletedFyStart(closing);
  return Array.from({ length: count }, (_, i) => fyLabel(last - count + 1 + i));
}

import type { Deadline, TenderMeta } from "@/lib/schema";
import { daysUntil } from "./dates";

export function computeDeadlines(meta: TenderMeta, now: Date): Deadline[] {
  return meta.dates
    .filter((date) => date.kind !== "published")
    .map(({ label, kind, at, raw, page }) => ({
      label, kind, at, raw, page,
      daysLeft: at ? daysUntil(at, now) : undefined,
      closed: at ? new Date(at) < now : false,
    }))
    .sort((a, b) => (a.at ? Date.parse(a.at) : Infinity) - (b.at ? Date.parse(b.at) : Infinity));
}

/** The earliest closing time printed in the tender: the safe one when it prints two. */
export function closingTime(meta: TenderMeta): string | undefined {
  return meta.dates
    .flatMap((date) => (date.kind === "bid_closing" && date.at ? [date.at] : []))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
}

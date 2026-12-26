"use client";

import { buildCalendar } from "@/lib/ics";
import type { Deadline } from "@/lib/schema";

const RELEASE_AFTER_MS = 1000;

/** Hands the phone or computer a calendar file, which every calendar app can open. */
export function saveCalendar(title: string, hash: string, deadlines: Deadline[]): void {
  const url = URL.createObjectURL(new Blob([buildCalendar(title, hash, deadlines)], { type: "text/calendar" }));
  Object.assign(document.createElement("a"), { href: url, download: "tender-deadlines.ics" }).click();
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
}

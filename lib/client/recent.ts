"use client";

import { z } from "zod";
import { deletePdf } from "./pdf-store";
import { readRaw, writeRaw } from "./storage";

/** The seller's own last few checks. The browser keeps this many PDFs too. */
const KEEP = 5;
const RecentSchema = z.object({ hash: z.string(), title: z.string(), verdict: z.string(), closesAt: z.string().optional(), at: z.string() });
export const RecentListSchema = z.array(RecentSchema);
export type Recent = z.infer<typeof RecentSchema>;

const read = (): Recent[] => {
  try {
    return RecentListSchema.safeParse(JSON.parse(readRaw("recent") ?? "[]")).data ?? [];
  } catch {
    return [];
  }
};

export function rememberTender(tender: Omit<Recent, "at">, now = new Date()): void {
  writeRaw("recent", JSON.stringify([{ ...tender, at: now.toISOString() }, ...read().filter((item) => item.hash !== tender.hash)].slice(0, KEEP)));
}

/** Removes the tender and everything this browser kept about it. */
export async function forgetTender(hash: string): Promise<void> {
  writeRaw("recent", JSON.stringify(read().filter((item) => item.hash !== hash)));
  for (const key of ["tender", "lot", "judgements"]) writeRaw(`${key}:${hash}`, null);
  await deletePdf(hash);
}

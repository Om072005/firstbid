"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { forgetTender, type Recent, RecentListSchema } from "@/lib/client/recent";
import { useStored } from "@/lib/client/use-stored";

const NONE: Recent[] = [];
const day = (at: string) => new Date(at).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

/** Shown only to someone who has checked a tender before. */
export function RecentTenders() {
  const [recent] = useStored("recent", RecentListSchema, NONE);
  if (!recent.length) return null;
  return (
    <section aria-label="Your tenders" className="gutter border-t py-8 sm:border-x">
      <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your tenders</h2>
      <p className="mt-2 text-ink-2">Kept in this browser only.</p>
      <ul className="mt-5 border-t">
        {recent.map((item) => (
          <li key={item.hash} className="flex items-center gap-3 border-b">
            <Link href={`/run/${item.hash}`} className="grid min-w-0 flex-1 gap-x-6 py-3 hover:bg-surface sm:grid-cols-[1fr_auto] sm:items-center">
              <span className="line-clamp-2 font-medium">{item.title}</span>
              <span className="text-sm text-ink-2">{item.verdict}{item.closesAt && ` · ${new Date(item.closesAt) < new Date() ? "Closed" : "Closes"} ${day(item.closesAt)}`}</span>
            </Link>
            <button type="button" className="tap grid size-9 shrink-0 place-items-center text-ink-2 hover:text-ink" aria-label={`Remove ${item.title}`} onClick={() => void forgetTender(item.hash)}><X aria-hidden className="size-4" /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}

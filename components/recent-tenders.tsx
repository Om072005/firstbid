"use client";

import { X } from "lucide-react";
import Link from "next/link";
import SwipeRow from "@/components/reactbits/SwipeRow";
import { forgetTender, type Recent, RecentListSchema } from "@/lib/client/recent";
import { useMedia } from "@/lib/client/use-media";
import { useStored } from "@/lib/client/use-stored";

const NONE: Recent[] = [];
const day = (at: string) => new Date(at).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const details = ({ verdict, closesAt }: Recent) => `${verdict}${closesAt ? ` · ${new Date(closesAt) < new Date() ? "Closed" : "Closes"} ${day(closesAt)}` : ""}`;

/** Shown only to someone who has checked a tender before. */
export function RecentTenders() {
  const [recent] = useStored("recent", RecentListSchema, NONE);
  const isTouch = useMedia("(pointer: coarse)");
  if (!recent.length) return null;
  const Row = isTouch ? TouchRow : MouseRow;
  return (
    <section aria-label="Your tenders" className="gutter border-t py-8 sm:border-x">
      <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your tenders</h2>
      <p className="mt-2 text-ink-2">Kept in this browser only.{isTouch && " Swipe left to remove one."}</p>
      <ul className="mt-5 border-t">{recent.map((item) => <li key={item.hash} className="border-b"><Row item={item} /></li>)}</ul>
    </section>
  );
}

const MouseRow = ({ item }: { item: Recent }) => (
  <div className="flex items-center gap-3">
    <Link href={`/run/${item.hash}`} className="grid min-w-0 flex-1 gap-x-6 py-3 hover:bg-surface sm:grid-cols-[1fr_auto] sm:items-center">
      <span className="line-clamp-2 font-medium">{item.title}</span>
      <span className="text-sm text-ink-2">{details(item)}</span>
    </Link>
    <button type="button" className="tap grid size-9 shrink-0 place-items-center text-ink-2 hover:text-ink" aria-label={`Remove ${item.title}`} onClick={() => void forgetTender(item.hash)}><X aria-hidden className="size-4" /></button>
  </div>
);

const TouchRow = ({ item }: { item: Recent }) => (
  <SwipeRow label={item.title} actions={[{ id: "remove", label: "Remove" }]} onCommit={() => void forgetTender(item.hash)} height={72} radius={0} actionWidth={88} actionColor="#b3261e" drawerColor="#b3261e" rowColor="var(--bg)" textColor="var(--ink)">
    <Link href={`/run/${item.hash}`} draggable={false} className="-mx-3 flex h-full min-w-0 flex-1 flex-col justify-center">
      <span className="truncate font-medium">{item.title}</span>
      <span className="truncate text-sm text-ink-2">{details(item)}</span>
    </Link>
  </SwipeRow>
);

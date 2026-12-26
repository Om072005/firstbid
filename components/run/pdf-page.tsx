"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "./pdfjs";
import { boxEdges } from "@/lib/pdf/box-edges";
import { matchSpans } from "@/lib/pdf/match-spans";
import { Corners } from "@/components/ui";

type Props = { file: string; page: number; quote?: string; zoom: number; onMissed: () => void };
type Box = { key: string; top: number; left: number; width: number; height: number };
const PAD = 6;
/** Height over width of an A4 page, so the paper is there before the print is. */
const A4_RATIO = 1.41;
const SMALL_PAGE_PX = 600;
const RETRY_MS = 60;
const MAX_TRIES = 60;

/** Where the quote sits inside the frame, or undefined while this page's text isn't there yet. */
function findQuote(frame: HTMLElement, page: number, quote: string): Omit<Box, "key"> | undefined {
  const pad = frame.clientWidth < SMALL_PAGE_PX ? PAD / 3 : PAD;
  const spans = [...frame.querySelectorAll<HTMLElement>(`[data-page-number="${page}"] .react-pdf__Page__textContent span[role='presentation']`)];
  const rects = matchSpans(quote, spans.map((span) => span.textContent ?? "")).map((i) => spans[i].getBoundingClientRect()).filter((rect) => rect.width > 0);
  if (!rects.length) return undefined;
  const origin = frame.getBoundingClientRect();
  const lines = spans.map((span) => span.getBoundingClientRect()).filter((rect) => rect.width > 0);
  const { top, bottom } = boxEdges(rects, lines, pad);
  const left = Math.max(0, Math.min(...rects.map((rect) => rect.left)) - origin.left - pad);
  const right = Math.min(origin.width, Math.max(...rects.map((rect) => rect.right)) - origin.left + pad);
  return { top: top - origin.top, left, width: right - left, height: bottom - top };
}

/** One PDF page with a selection box drawn round the quote, using the text layer's own positions. */
export default function PdfPage({ file, page, quote, zoom, onMissed }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [box, setBox] = useState<Box>();
  const [isDrawn, setIsDrawn] = useState(false);
  const key = `${page}:${width}:${quote ?? ""}`;

  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const missed = useRef(onMissed);
  useEffect(() => { missed.current = onMissed; });

  // react-pdf can report a finished text layer before its spans are on the page, so look for a few frames.
  useEffect(() => {
    if (!quote || !width) return;
    let timer: ReturnType<typeof setTimeout>;
    let tries = 0;
    const look = () => {
      const found = frame.current && findQuote(frame.current, page, quote);
      if (found) return setBox({ key, ...found });
      if (++tries < MAX_TRIES) timer = setTimeout(look, RETRY_MS);
      else missed.current();
    };
    timer = setTimeout(look, 0);
    return () => clearTimeout(timer);
  }, [quote, width, page, key]);

  const visible = box?.key === key ? box : undefined;
  useEffect(() => {
    if (!visible || !frame.current) return;
    const scroller = frame.current.parentElement!;
    scroller.scrollTo({ top: visible.top - scroller.clientHeight / 3, left: visible.left - PAD, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [visible]);

  return (
    <div ref={frame} className="relative" style={{ width: `${zoom * 100}%` }}>
      {!isDrawn && <div aria-hidden className="absolute inset-x-0 top-0 bg-white" style={{ height: width * A4_RATIO }} />}
      {width > 0 && (
        <Document file={file} loading={<p className="mono relative p-6 text-[#4a4a47]">Opening the PDF</p>} error={<p className="mono p-6">This page can&apos;t be shown here.</p>}>
          <Page pageNumber={page} width={width} renderAnnotationLayer={false} onRenderSuccess={() => setIsDrawn(true)} loading={<div className="skeleton aspect-[1/1.41] w-full" />} className="dark:[&_canvas]:brightness-90" />
        </Document>
      )}
      {visible && (
        <motion.div
          key={visible.key} aria-hidden initial={{ clipPath: "inset(-8px 100% 100% -8px)" }} animate={{ clipPath: "inset(-8px -8px -8px -8px)" }} transition={{ duration: 0.2 }}
          className="corners pointer-events-none absolute z-10 border-2 border-panel bg-mark/35 [&>i]:bg-panel"
          style={{ top: visible.top, left: visible.left, width: visible.width, height: visible.height }}
        ><Corners /></motion.div>
      )}
    </div>
  );
}

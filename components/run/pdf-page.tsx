"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "./pdfjs";
import { matchSpans } from "@/lib/pdf/match-spans";
import { Corners } from "@/components/ui";

type Props = { file: string; page: number; quote?: string; onMissed: () => void };
type Box = { key: string; top: number; left: number; width: number; height: number };
const PAD = 6;

/** One PDF page with a selection box drawn round the quote, using the text layer's own positions. */
export default function PdfPage({ file, page, quote, onMissed }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState("");
  const [box, setBox] = useState<Box>();
  const layer = `${page}:${width}`;
  const key = `${layer}:${quote ?? ""}`;

  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const draw = useCallback(() => {
    if (!quote || !frame.current) return;
    const spans = [...frame.current.querySelectorAll<HTMLElement>(".react-pdf__Page__textContent span[role='presentation']")];
    const rects = matchSpans(quote, spans.map((span) => span.textContent ?? "")).map((i) => spans[i].getBoundingClientRect());
    if (!rects.length) return onMissed();
    const origin = frame.current.getBoundingClientRect();
    const top = Math.min(...rects.map((rect) => rect.top)) - origin.top - PAD;
    const left = Math.max(0, Math.min(...rects.map((rect) => rect.left)) - origin.left - PAD);
    const right = Math.min(origin.width, Math.max(...rects.map((rect) => rect.right)) - origin.left + PAD);
    setBox({ key, top, left, width: right - left, height: Math.max(...rects.map((rect) => rect.bottom)) - origin.top + PAD - top });
  }, [quote, key, onMissed]);

  // Runs once per page or quote; `onMissed` changes with every render of the parent.
  const drawn = useRef("");
  useLayoutEffect(() => {
    if (rendered !== layer || drawn.current === key) return;
    drawn.current = key;
    draw();
  }, [rendered, layer, key, draw]);

  const visible = box?.key === key ? box : undefined;
  useEffect(() => {
    if (!visible || !frame.current) return;
    const scroller = frame.current.parentElement!;
    scroller.scrollTo({ top: visible.top - scroller.clientHeight / 3, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [visible]);

  return (
    <div ref={frame} className="relative">
      {width > 0 && (
        <Document file={file} loading={<p className="mono p-6">Opening the PDF</p>} error={<p className="mono p-6">This page can&apos;t be shown here.</p>}>
          <Page pageNumber={page} width={width} renderAnnotationLayer={false} onRenderTextLayerSuccess={() => setRendered(layer)} loading={<div className="skeleton aspect-[1/1.41] w-full" />} className="dark:[&_canvas]:brightness-90" />
        </Document>
      )}
      {visible && (
        <motion.div
          key={visible.key} aria-hidden initial={{ clipPath: "inset(-8px 100% 100% -8px)" }} animate={{ clipPath: "inset(-8px -8px -8px -8px)" }} transition={{ duration: 0.2 }}
          className="corners pointer-events-none absolute z-10 border-2 border-panel bg-[#ffe45c]/30 [&>i]:bg-panel"
          style={{ top: visible.top, left: visible.left, width: visible.width, height: visible.height }}
        ><Corners /></motion.div>
      )}
    </div>
  );
}

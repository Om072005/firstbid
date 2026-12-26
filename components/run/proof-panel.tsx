"use client";

import { X, ZoomIn, ZoomOut } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { loadPdf } from "@/lib/client/pdf-store";
import { matchSpans } from "@/lib/pdf/match-spans";
import { Corners, PixelBlocks } from "@/components/ui";
import { useProof } from "./context";
import { PageBoundary } from "./page-boundary";
import { ScanOverlay } from "./scan-overlay";

const PdfPage = dynamic(() => import("./pdf-page"), { ssr: false, loading: () => <Reading note="Opening the page" /> });

type Props = { hash: string; sampleUrl?: string; pageCount?: number; reading: boolean; onClose?: () => void };
const ZOOM = 2;
type Source = { kind: "pdf"; file: string } | { kind: "text"; pages: string[] } | { kind: "none" };

/** The black panel: the tender page with the clause framed. Falls back to page text when the PDF isn't in this browser. */
export function ProofPanel({ hash, sampleUrl, pageCount = 1, reading, onClose }: Props) {
  const { proof, show } = useProof();
  const [source, setSource] = useState<Source>();
  const [missed, setMissed] = useState<string>();
  const [zoomed, setZoomed] = useState(false);
  const page = proof?.page ?? 1;

  useEffect(() => {
    let url: string | undefined;
    let current = true;
    const find = async (): Promise<Source> => {
      if (sampleUrl) return { kind: "pdf", file: sampleUrl };
      const file = await loadPdf(hash);
      if (file) return { kind: "pdf", file: (url = URL.createObjectURL(file)) };
      if (reading) return { kind: "none" };
      const response = await fetch(`/api/result?hash=${hash}&view=pages`).catch(() => undefined);
      return response?.ok ? { kind: "text", pages: ((await response.json()) as { pages: string[] }).pages } : { kind: "none" };
    };
    void find().then((found) => { if (current) setSource(found); });
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [hash, sampleUrl, reading]);

  const go = (next: number) => show({ page: Math.min(pageCount, Math.max(1, next)), quote: "", label: "" });
  const quoteKey = `${page}:${proof?.quote ?? ""}`;
  return (
    <div className="on-black flex h-full flex-col bg-panel text-on-panel">
      <div className="flex items-center justify-between gap-3 px-4 py-2 lg:py-3">
        <span className="line-clamp-1 text-sm">{proof?.label ? `(${proof.label.replace(/\.$/, "")})` : "(Proof)"}</span>
        <div className="flex shrink-0 items-center text-sm">
          <button type="button" className="tap px-2 py-1 disabled:opacity-40" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous page">←</button>
          <span className="mono">{page} / {pageCount}</span>
          <button type="button" className="tap px-2 py-1 disabled:opacity-40" onClick={() => go(page + 1)} disabled={page >= pageCount} aria-label="Next page">→</button>
          {source?.kind === "pdf" && <button type="button" className="tap grid place-items-center px-2 py-1" onClick={() => setZoomed(!zoomed)} aria-pressed={zoomed} aria-label="Zoom in">{zoomed ? <ZoomOut aria-hidden className="size-5" /> : <ZoomIn aria-hidden className="size-5" />}</button>}
          {onClose && <button type="button" className="tap grid place-items-center px-2 py-1" onClick={onClose} aria-label="Close"><X aria-hidden className="size-5" /></button>}
        </div>
      </div>
      {/* A whole page is tiny on a phone, so the clause is repeated above it at reading size. */}
      {proof?.quote && onClose && missed !== quoteKey && <blockquote className="mx-4 mb-3 max-h-[26dvh] shrink-0 overflow-auto bg-mark p-3 text-[15px] leading-snug text-[#141414]">“{proof.quote}”</blockquote>}
      {proof?.quote && missed === quoteKey && (
        <div className="corners relative mx-5 mb-4 border border-on-panel p-3"><Corners /><p className="mono">“{proof.quote}”</p><p className="mt-1 text-sm text-panel-2">We couldn&apos;t frame this on the page. It is on page {page}.</p></div>
      )}
      <div className="relative min-h-0 flex-1">
      <div className="absolute inset-0 overflow-auto overscroll-contain px-4 pb-[max(16px,env(safe-area-inset-bottom))] [scrollbar-gutter:stable]">
        {!source ? <Reading note="Opening the page" />
          : source.kind === "pdf" ? <PageBoundary key={source.file} fallback={<Reading note="This page can't be shown here." />}><PdfPage file={source.file} page={page} quote={proof?.quote} zoom={zoomed ? ZOOM : 1} onMissed={() => setMissed(quoteKey)} /></PageBoundary>
          : source.kind === "text" ? <TextPage text={source.pages[page - 1] ?? ""} quote={proof?.quote} />
          : <Reading note={reading ? "Reading the tender" : "Upload the PDF again to see its pages here."} />}
      </div>
        {reading && source?.kind === "pdf" && <ScanOverlay />}
      </div>
    </div>
  );
}

const Reading = ({ note }: { note: string }) => (
  <div className="relative flex min-h-[420px] flex-col justify-center gap-4 p-6">
    <PixelBlocks />
    {[90, 72, 84, 60, 88, 52].map((width) => <span key={width} aria-hidden className="h-1 bg-on-panel/20" style={{ width: `${width}%` }} />)}
    <p className="mono mt-4">{note}</p>
  </div>
);

function TextPage({ text, quote }: { text: string; quote?: string }) {
  const lines = text.split("\n");
  const hit = new Set(quote ? matchSpans(quote, lines) : []);
  return (
    <div className="mono whitespace-pre-wrap py-2">
      <p className="mb-3 text-panel-2">Page text. The PDF isn&apos;t in this browser.</p>
      {lines.map((line, i) => <div key={i} className={hit.has(i) ? "border-l-2 border-on-panel pl-3" : "pl-3.5 text-panel-2"}>{line || " "}</div>)}
    </div>
  );
}

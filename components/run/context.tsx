"use client";

import { createContext, useContext } from "react";

/** What the proof panel frames: a page and the clause on it. */
export type Proof = { page: number; quote: string; label: string };
type ProofState = { proof?: Proof; show: (proof: Proof) => void; pageLabels: Record<string, string> };

export const ProofContext = createContext<ProofState>({ show: () => {}, pageLabels: {} });
export const useProof = () => useContext(ProofContext);

/** "p.14 ↗", or both numbers when the document prints its own. Opens the clause in the proof panel. */
export function PageChip({ page, quote = "", label }: { page: number; quote?: string; label: string }) {
  const { show, pageLabels, proof } = useProof();
  const printed = pageLabels[String(page)];
  const active = proof?.page === page && proof.quote === quote;
  return (
    <button
      type="button" onClick={() => show({ page, quote, label })} aria-label={`p.${page}${printed ? ` (printed ${printed})` : ""} ↗ ${label}`} title={printed ? `PDF page ${page}, printed ${printed}` : undefined}
      className={`mono relative inline-block whitespace-nowrap px-1 underline-offset-3 after:absolute after:-inset-x-1 after:-inset-y-3 hover:underline pointer-fine:after:hidden ${active ? "bg-ink text-bg" : ""}`}
    >p.{page}{printed ? ` (printed ${printed})` : ""} ↗</button>
  );
}

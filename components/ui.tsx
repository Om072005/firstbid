"use client";

import { motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { writeRaw } from "@/lib/client/storage";
import type { RowStatus } from "@/lib/rules/rule-rows";

export const Label = ({ children }: { children: React.ReactNode }) => <span className="label">({children})</span>;

export function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.toggle("dark");
    writeRaw("theme", dark ? "dark" : "light");
  };
  return (
    <button type="button" onClick={toggle} aria-label="Switch between light and dark" className="tap grid size-9 place-items-center">
      <Moon aria-hidden className="size-4 dark:hidden" /><Sun aria-hidden className="hidden size-4 dark:block" />
    </button>
  );
}

/** Two-tone headline, revealed line by line. */
export function Headline({ lead, punch, as: Tag = "h1" }: { lead: string; punch: string; as?: "h1" | "h2" }) {
  return (
    <Tag className="headline">
      {[lead, punch].filter(Boolean).map((line, i) => (
        <motion.span
          key={line} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: i * 0.06 }}
          className={`block ${i === 0 && punch ? "text-ink-3" : ""}`}
        >{line}</motion.span>
      ))}
    </Tag>
  );
}

export const Stat = ({ value, label, note }: { value: React.ReactNode; label: string; note?: string }) => (
  <div><div className="stat tabular-nums">{value}</div><div className="mt-1 text-sm text-ink-2">{label}{note && <span className="block">{note}</span>}</div></div>
);

export const STATUS: Record<RowStatus, { word: string; color: string }> = {
  met: { word: "Met", color: "bg-ok" },
  met_by_exemption: { word: "Exempt", color: "bg-exempt" },
  not_met: { word: "Not met", color: "bg-bad" },
  missing_info: { word: "Missing", color: "bg-warn" },
  unclear: { word: "Unclear", color: "bg-warn" },
  not_applicable: { word: "Not needed", color: "bg-ink-3" },
  needs_checking: { word: "Check it", color: "bg-ink-3" },
};

export const StatusMark = ({ status }: { status: RowStatus }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm">
    <span aria-hidden className={`size-2 shrink-0 ${STATUS[status].color}`} />{STATUS[status].word}
  </span>
);

/** Marks where the page's hairlines cross. */
export const Crosshair = ({ className = "" }: { className?: string }) => (
  <span aria-hidden className={`pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 ${className}`}>
    <span className="absolute left-1/2 top-0 h-full w-px bg-ink" /><span className="absolute left-0 top-1/2 h-px w-full bg-ink" />
  </span>
);

const BLOCKS = [[88, 8, 10, -30, 22], [94, 17, 6, 14, -20], [82, 78, 10, 26, -34], [70, 90, 6, -40, -12], [91, 62, 6, -18, 30]] as const;

/** A few drifting squares: enough life for the black panel, almost no cost. */
export const PixelBlocks = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    {BLOCKS.map(([left, top, size, dx, dy], i) => (
      <span
        key={i} className="absolute bg-on-panel"
        style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, ["--dx" as string]: `${dx}px`, ["--dy" as string]: `${dy}px`, animation: `drift ${5 + i}s steps(6) infinite alternate` }}
      />
    ))}
  </div>
);

export const Corners = () => <><i /><i /><i /><i /></>;

export const DISCLAIMER = "Not legal advice. Confirm with the tender document, its corrigenda and the issuing authority.";

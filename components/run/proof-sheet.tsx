"use client";

import { motion, useDragControls } from "framer-motion";
import { useEffect, useRef } from "react";

type Props = { open: boolean; wide: boolean; onClose: () => void; children: React.ReactNode };
const CLOSE_AFTER_PX = 90;

/** Where the tender page lives: beside the answers on a computer, a side sheet on a tablet, a bottom sheet on a phone. */
export function ProofSheet({ open, wide, onClose, children }: Props) {
  const drag = useDragControls();
  const sheet = useRef<HTMLDivElement>(null);
  const isSheet = !wide;

  useEffect(() => {
    if (!open || !isSheet) return;
    const before = document.activeElement as HTMLElement | null;
    sheet.current?.focus({ preventScroll: true });
    document.documentElement.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [open, isSheet, onClose]);

  return (
    <div className="no-print">
      <button type="button" tabIndex={-1} aria-label="Close the tender page" onClick={onClose} className={`fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 lg:hidden ${open ? "" : "pointer-events-none opacity-0"}`} />
      <motion.div
        ref={sheet} tabIndex={-1} inert={isSheet && !open}
        role={isSheet ? "dialog" : undefined} aria-modal={isSheet || undefined} aria-label="Tender page"
        drag={isSheet ? "y" : false} dragControls={drag} dragListener={false} dragSnapToOrigin dragConstraints={{ top: 0 }} dragElastic={{ top: 0 }}
        onDragEnd={(_, info) => { if (info.offset.y > CLOSE_AFTER_PX) onClose(); }}
        className={`fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] flex-col bg-panel outline-none duration-300 ease-out
          md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-[62vw]
          lg:visible lg:sticky lg:top-14 lg:z-0 lg:h-[calc(100dvh-56px)] lg:w-auto lg:translate-x-0 lg:translate-y-0 lg:bg-transparent lg:p-4 lg:transition-none
          ${open ? "transition-[translate]" : "invisible translate-y-full transition-[translate,visibility] md:translate-x-full md:translate-y-0"}`}
      >
        <div onPointerDown={(event) => drag.start(event)} className="grid h-7 shrink-0 touch-none place-items-center md:hidden" aria-hidden><span className="h-1 w-10 rounded-full bg-on-panel/40" /></div>
        <div className="min-h-0 flex-1">{children}</div>
      </motion.div>
    </div>
  );
}

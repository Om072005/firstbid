"use client";

import { motion } from "framer-motion";
import { Corners, PixelBlocks } from "./ui";

const LINES = [92, 74, 0, 58, 86, 72, 64];

export function HeroPanel() {
  return (
    <div className="relative flex min-h-[260px] flex-col justify-center gap-4 bg-panel p-8 text-on-panel" aria-hidden>
      <PixelBlocks />
      {LINES.map((width, i) => width ? (
        <span key={i} className="h-1 bg-on-panel/25" style={{ width: `${width}%` }} />
      ) : (
        <motion.div
          key={i} initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5, duration: 0.2 }}
          className="corners relative -mx-3 my-1 border border-on-panel px-3 py-3"
        >
          <Corners />
          <span className="mono">“If the bidder is a Micro or Small Enterprise … the bidder shall be exempted from the requirement of ‘Bidder Turnover’”</span>
        </motion.div>
      ))}
    </div>
  );
}

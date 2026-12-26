"use client";

import { useReducedMotion } from "framer-motion";
import { useState } from "react";
import { HeroGrid } from "@/components/hero-grid";
import RubberSegment from "@/components/reactbits/RubberSegment";
import TrueFocus from "@/components/reactbits/TrueFocus";

/** Three clauses from the first sample tender, and what each one means for a small firm. */
const CLAUSES = [
  { page: 1, text: "Minimum Average Annual Turnover of the bidder (For 3 Years) 500 Lakh (s)", means: "It asks for ₹5 crore turnover. This is where you'd close the tab." },
  { page: 3, text: "If the bidder is a Micro or Small Enterprise … the bidder shall be exempted from the requirement of “Bidder Turnover” criteria", means: "Two pages later, it exempts micro and small firms." },
  { page: 6, text: "An office of the Service Provider must be located in the state of Consignee.", means: "And it wants an office in the buyer's state. So the agent asks you." },
];
const PAGES = CLAUSES.map(({ page }) => ({ value: String(page), label: `p.${page}` }));
const HOLD_SECONDS = 4;

export function HeroPanel() {
  const still = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(false);
  return (
    <figure className="on-black flex h-full flex-col bg-panel text-on-panel">
      <div className="relative flex flex-1 items-end overflow-hidden px-5 pt-6 sm:px-10 sm:pt-10">
        <HeroGrid />
        <div className="relative w-full self-end bg-[#f6f5f0] px-6 pb-7 pt-5 text-[#141414] sm:px-9 lg:pb-10 lg:pt-7">
          <div aria-hidden className="mb-5 flex justify-between border-b border-[#141414]/20 pb-2 text-xs"><span>Bid Document</span><span>46 support staff, Mumbai</span></div>
          <TrueFocus
            items={CLAUSES.map(({ text }) => text)} index={index} onIndexChange={setIndex} manualMode={picked || still !== false}
            focusStyle="highlight" highlightColor="var(--mark)" blurAmount={0} unfocusedOpacity={0.62} pauseBetweenAnimations={HOLD_SECONDS}
            className="grid gap-6 text-[15px] leading-snug sm:text-lg lg:gap-9 lg:text-[clamp(18px,1.75vw,25px)]" itemClassName="z-[1]"
          />
        </div>
      </div>
      <figcaption className="border-t border-on-panel/20 p-5 sm:px-10">
        <p className="min-h-[3lh] text-balance text-lg font-medium leading-snug sm:min-h-[2lh] sm:text-xl">{CLAUSES[index].means}</p>
        <div className="mt-3 flex items-center gap-1">
          <RubberSegment
            items={PAGES} value={PAGES[index].value} onChange={(_, i) => { setPicked(true); setIndex(i); }} aria-label="Pages of a real tender"
            size="lg" radius={0} inset={3} trackColor="#1f1f1d" textColor="#edeDea" thumbColor="#edeDea" activeTextColor="#0a0a0a" className="font-mono"
          />
          <span className="ml-auto text-right text-sm text-panel-2">From a real GeM bid</span>
        </div>
      </figcaption>
    </figure>
  );
}

"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const Scanner = dynamic(() => import("@/components/reactbits/Scanner"), { ssr: false });
const ROOMY = "(min-width: 768px)";
const subscribe = (notify: () => void) => {
  const query = window.matchMedia(ROOMY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

/** A highlighter passing over the page while the agent reads it. Phones get a plain CSS band instead of WebGL. */
export function ScanOverlay() {
  const roomy = useSyncExternalStore(subscribe, () => window.matchMedia(ROOMY).matches, () => false);
  return (
    <div aria-hidden data-scan className={`pointer-events-none absolute inset-0 overflow-hidden ${roomy ? "mix-blend-multiply" : ""}`}>
      {roomy
        ? <Scanner color1="#ffe45c" color2="#ffe45c" color3="#ffd400" lightMode sweepSpeed={0.28} speed={0.3} sweepWidth={2.4} trail={0.25} scale={1} ripple={0.03} bandDensity={26} lineWidth={5} glow={1} colorSpread={0} vignette={0} scanline={false} grain={false} mouseInteraction={false} clickEffect="none" intro={false} dpr={1} />
        : <div className="scan-band" />}
    </div>
  );
}

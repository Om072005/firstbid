"use client";

import dynamic from "next/dynamic";
import { useWide } from "@/lib/client/use-wide";

const ShapeGrid = dynamic(() => import("@/components/reactbits/ShapeGrid"), { ssr: false });

/** Ledger paper behind the tender. Phones have no empty space to fill, so they never download it. */
export function HeroGrid() {
  if (!useWide()) return null;
  return (
    <div aria-hidden className="absolute inset-0">
      <ShapeGrid shape="square" cellSize={44} lineWidth={1} direction="diagonal" speed={0.25} lineColor="#2b2b29" hoverFillColor="#ffe45c" hoverColor="#ffe45c" fillOpacity={0.22} trail={6} glow={0} fade={0} clickCascade={false} intro={false} />
    </div>
  );
}

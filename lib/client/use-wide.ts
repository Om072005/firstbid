"use client";

import { useSyncExternalStore } from "react";

const WIDE = "(min-width: 1024px)";
const subscribe = (notify: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

/** True when the tender page fits beside the answers. */
export const isWide = () => window.matchMedia(WIDE).matches;
export const useWide = () => useSyncExternalStore(subscribe, isWide, () => false);

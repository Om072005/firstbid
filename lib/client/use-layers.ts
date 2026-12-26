"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Layer = "chat" | "document";

/**
 * Sheets stacked over the page. Each one adds a history entry, so Android's Back button and the iOS swipe
 * close the top sheet instead of leaving the tender.
 */
export function useLayers() {
  const stack = useRef<Layer[]>([]);
  const [layers, setLayers] = useState<Layer[]>([]);

  const update = useCallback((next: Layer[]) => {
    stack.current = next;
    setLayers(next);
  }, []);

  useEffect(() => {
    const onBack = () => { if (stack.current.length) update(stack.current.slice(0, -1)); };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [update]);

  const open = useCallback((layer: Layer) => {
    if (stack.current.includes(layer)) return;
    window.history.pushState(window.history.state, "");
    update([...stack.current, layer]);
  }, [update]);

  const close = useCallback(() => { if (stack.current.length) window.history.back(); }, []);
  return { layers, open, close };
}

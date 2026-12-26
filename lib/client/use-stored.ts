"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { z } from "zod";
import { readRaw, subscribe, writeRaw } from "./storage";

/** A validated value kept in localStorage and shared between components and tabs. */
export function useStored<T>(key: string, schema: z.ZodType<T>, fallback: T): [T, (next: T) => void] {
  const raw = useSyncExternalStore(
    useCallback((notify) => subscribe(key, notify), [key]),
    () => readRaw(key),
    () => null,
  );
  const value = useMemo(() => parse(raw, schema) ?? fallback, [raw, schema, fallback]);
  const set = useCallback((next: T) => writeRaw(key, JSON.stringify(next)), [key]);
  return [value, set];
}

function parse<T>(raw: string | null, schema: z.ZodType<T>): T | undefined {
  if (!raw) return undefined;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

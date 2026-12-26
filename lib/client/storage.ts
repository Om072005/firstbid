"use client";

/** localStorage with an in-memory fallback, so a blocked or full store never breaks the app. */
const memory = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();
const PREFIX = "tenderlens:";
let persistent = true;

export const isPersistent = () => persistent;

export function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return window.localStorage.getItem(PREFIX + key);
  } catch {
    persistent = false;
    return null;
  }
}

export function writeRaw(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, value);
    memory.delete(key);
  } catch {
    persistent = false;
    if (value === null) memory.delete(key);
    else memory.set(key, value);
  }
  listeners.get(key)?.forEach((notify) => notify());
}

export function subscribe(key: string, notify: () => void): () => void {
  const set = listeners.get(key) ?? new Set();
  listeners.set(key, set.add(notify));
  const onStorage = (event: StorageEvent) => {
    if (event.key === PREFIX + key || event.key === null) notify();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    set.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

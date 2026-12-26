import { AppError } from "./errors";

const HOUR_MS = 3_600_000;
const MAX_KEYS = 5000;
const hits = new Map<string, number[]>();

/** Small per-IP limiter in memory: enough for judging traffic, no extra service. */
export function enforceLimit(request: Request, bucket: string, perHour: number, now = Date.now()): void {
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${bucket}:${ip}`;
  const recent = (hits.get(key) ?? []).filter((time) => now - time < HOUR_MS);
  if (recent.length >= perHour) throw new AppError("rate_limited");
  if (hits.size >= MAX_KEYS && !hits.has(key)) hits.delete(hits.keys().next().value!);
  hits.set(key, [...recent, now]);
}

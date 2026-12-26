import { AppError } from "./errors";

const HOUR_MS = 3_600_000;
const MAX_KEYS = 5000;
const hits = new Map<string, number[]>();

/** One IPv6 customer holds a whole /64, so those addresses count as one client. */
export function clientOf(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::").map((part) => (part ? part.split(":") : []));
  const groups = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

/** Small per-IP limiter in memory: enough for judging traffic, no extra service. */
export function enforceLimit(request: Request, bucket: string, perHour: number, now = Date.now()): void {
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${bucket}:${clientOf(ip)}`;
  const recent = (hits.get(key) ?? []).filter((time) => now - time < HOUR_MS);
  if (recent.length >= perHour) throw new AppError("rate_limited");
  if (hits.size >= MAX_KEYS && !hits.has(key)) hits.delete(hits.keys().next().value!);
  hits.set(key, [...recent, now]);
}

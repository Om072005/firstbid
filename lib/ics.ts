import type { Deadline } from "./schema";

const escape = (text: string) => text.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Calendar lines may hold at most 75 bytes; longer ones continue after a space. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 73) {
      out += "\r\n ";
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

export function buildCalendar(title: string, hash: string, deadlines: Deadline[], now = new Date()): string {
  const events = deadlines.flatMap(({ label, at }, i) => (at ? [
    "BEGIN:VEVENT", `UID:${hash.slice(0, 16)}-${i}@tenderlens`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(new Date(at))}`,
    `SUMMARY:${escape(`${label}: ${title}`)}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(label)}`, "TRIGGER:-P1D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(label)}`, "TRIGGER:-PT3H", "END:VALARM", "END:VEVENT",
  ] : []));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TenderLens//EN", ...events, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}

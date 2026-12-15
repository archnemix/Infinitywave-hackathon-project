/**
 * Human labels used by the AI layer (agent-backend-ai). Pure helpers so the
 * same wording appears in tool results, cards and progress lines.
 */
import { isoDate, isoTime } from "@/lib/clinic";

const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "Fri 18 Dec 2026, 11:00" — the shared SlotOption.label format. */
export function formatSlotLabel(iso: string): string {
  const date = isoDate(iso);
  const time = isoTime(iso);
  const y = date.slice(0, 4);
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const dow = new Date(Date.UTC(Number(y), m - 1, d)).getUTCDay();
  return `${DAYS_SHORT[dow]} ${d} ${MONTHS_SHORT[m - 1]} ${y}, ${time}`;
}

/** "11:00" → "11:00"; defensive against undefined input. */
export function safeTime(iso: string): string {
  return typeof iso === "string" && iso.length >= 16 ? isoTime(iso) : "";
}

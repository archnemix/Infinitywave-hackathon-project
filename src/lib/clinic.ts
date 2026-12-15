/**
 * Clinic clock & date formatting — OWNED BY THE MAIN AI.
 *
 * The hackathon requires the app to treat "now" as a FIXED instant:
 *   Tuesday 15 December 2026, 09:00 (Asia/Karachi, UTC+05:00, no DST).
 * The date comes from ONE env var (NEXT_PUBLIC_CLINIC_TODAY) — never hardcode
 * it anywhere else, organizers may change it.
 *
 * All functions operate on clinic-local strings so behaviour is deterministic
 * regardless of the server's or browser's timezone.
 */

export const CLINIC_UTC_OFFSET = "+05:00";
export const SLOT_MINUTES = 30;

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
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
] as const;
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2})?$/;

/** "YYYY-MM-DD" of the fixed hackathon clinic date. Throws if env missing/invalid. */
export function getClinicToday(): string {
  const raw =
    process.env.NEXT_PUBLIC_CLINIC_TODAY ?? process.env.CLINIC_TODAY ?? "";
  if (!DATE_RE.test(raw)) {
    throw new Error(
      "NEXT_PUBLIC_CLINIC_TODAY is missing or invalid (expected YYYY-MM-DD)"
    );
  }
  return raw;
}

/** Fixed clinic "now": clinic date at 09:00 +05:00, ISO-8601. */
export function getClinicNow(): string {
  return `${getClinicToday()}T09:00:00${CLINIC_UTC_OFFSET}`;
}

function parts(dateStr: string): { y: number; m: number; d: number } {
  // Tolerate full ISO datetimes ("2026-12-16T16:00:00+05:00") by using
  // their date part — callers sometimes pass appointment start timestamps.
  const day =
    dateStr.length > 10 && (dateStr[10] === "T" || dateStr[10] === " ")
      ? dateStr.slice(0, 10)
      : dateStr;
  if (!DATE_RE.test(day)) {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  return { y, m, d };
}

/** ISO weekday of a YYYY-MM-DD date: 0=Sunday … 6=Saturday (timezone-safe). */
export function dayOfWeek(dateStr: string): number {
  const { y, m, d } = parts(dateStr);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Add n days to a YYYY-MM-DD date (n may be negative). */
export function addDays(dateStr: string, n: number): string {
  const { y, m, d } = parts(dateStr);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  const yy = t.getUTCFullYear();
  const mm = String(t.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(t.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** True when the clinic is closed all day (Saturday / Sunday). */
export function isWeekend(dateStr: string): boolean {
  const dow = dayOfWeek(dateStr);
  return dow === 0 || dow === 6;
}

/**
 * Normalize any accepted datetime string to the canonical form used
 * everywhere: "YYYY-MM-DDTHH:mm:ss+05:00". Returns null when unparseable.
 */
export function normalizeIso(input: string): string | null {
  const m = ISO_RE.exec(input.trim());
  if (!m) return null;
  let [date, time] = input.trim().split("T") as [string, string];
  // strip any offset from the time part — we always interpret clinic-local
  time = time.replace(/([+-]\d{2}:\d{2}|Z)$/, "");
  const [hhRaw, mmRaw] = time.split(":");
  const hh = hhRaw.padStart(2, "0");
  const mm = (mmRaw ?? "0").padStart(2, "0");
  if (Number(hh) > 23 || Number(mm) > 59) return null;
  return `${date}T${hh}:${mm}:00${CLINIC_UTC_OFFSET}`;
}

/** Date part ("YYYY-MM-DD") of a normalized or raw ISO string. */
export function isoDate(iso: string): string {
  return iso.slice(0, 10);
}

/** Time part ("HH:mm") of a normalized or raw ISO string. */
export function isoTime(iso: string): string {
  return iso.slice(11, 16);
}

/** "Fri 18 Dec 2026" */
export function formatDateShort(dateStr: string): string {
  const { y, m, d } = parts(dateStr);
  const dow = dayOfWeek(dateStr);
  return `${WEEKDAYS_SHORT[dow]} ${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "Friday 18 December 2026" */
export function formatDateLong(dateStr: string): string {
  const { y, m, d } = parts(dateStr);
  const dow = dayOfWeek(dateStr);
  return `${WEEKDAYS_LONG[dow]} ${d} ${MONTHS_LONG[m - 1]} ${y}`;
}

/** "Fri 18 Dec 2026, 11:00" */
export function formatDateTimeShort(iso: string): string {
  return `${formatDateShort(isoDate(iso))}, ${isoTime(iso)}`;
}

/** "Friday 18 December 2026 at 11:00" — the assistant's preferred full form. */
export function formatDateTimeLong(iso: string): string {
  return `${formatDateLong(isoDate(iso))} at ${isoTime(iso)}`;
}

/** Compare two canonical ISO strings safely (lexicographic works: same format). */
export function isBefore(a: string, b: string): boolean {
  return a < b;
}

/**
 * Deterministic progress text for the chat SSE stream (agent-backend-ai).
 *
 * §8 of the architecture: progress events are generated SERVER-SIDE from the
 * tool name + arguments — never from the model's text. These strings are pure
 * functions of the input, which makes them unit-testable and predictable for
 * the UI (e.g. "Checking Dr. Nadia's availability on Friday 18 December…").
 */
import type { Doctor } from "@/lib/types";
import { formatDateLong, formatDateTimeLong, isoDate } from "@/lib/clinic";

/** "Dr. Nadia Rehman" → "Dr. Nadia" (keeps titles, drops the surname). */
export function shortDoctorName(fullName: string): string {
  const name = String(fullName ?? "").trim();
  if (!name) return "the doctor";
  const parts = name.split(/\s+/);
  if (parts.length >= 3 && /^Dr\.?$/i.test(parts[0])) {
    return `${parts[0]} ${parts[1]}`;
  }
  if (parts.length >= 2 && /^Dr\.?$/i.test(parts[0])) return name;
  return name;
}

/** "Friday 18 December 2026" → "Friday 18 December" (progress lines drop the year). */
export function withoutYear(label: string): string {
  return String(label ?? "").replace(/\s\d{4}$/, "");
}

/** "Friday 18 December 2026 at 11:00" → "Friday 18 December at 11:00". */
export function dateTimeWithoutYear(iso: string): string {
  return formatDateTimeLong(iso).replace(/\s\d{4}\s/, " ");
}

export function dateWithoutYear(dateStr: string): string {
  return withoutYear(formatDateLong(dateStr));
}

function safeDateLabel(date: unknown): string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return "that day";
  }
  try {
    return dateWithoutYear(date);
  } catch {
    return "that day";
  }
}

function safeDateTimeLabel(value: unknown): string {
  if (typeof value !== "string" || value.length < 16) return "that time";
  try {
    return dateTimeWithoutYear(value);
  } catch {
    return "that time";
  }
}

function doctorLabel(
  slug: unknown,
  doctors?: Doctor[]
): { possessive: string; plain: string } | null {
  if (typeof slug !== "string" || !slug.trim()) return null;
  const clean = slug.trim().toLowerCase();
  const match = (doctors ?? []).find((d) => d.slug === clean);
  const full = match?.name ?? (clean.startsWith("dr") ? clean : `the ${clean}`);
  const short = shortDoctorName(full);
  return { possessive: short, plain: short };
}

/** Tool arg reader that tolerates either snake_case or camelCase keys. */
function arg(args: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (args && Object.prototype.hasOwnProperty.call(args, key)) {
      const value = args[key];
      if (value !== undefined && value !== null) return value;
    }
  }
  return undefined;
}

/**
 * Progress line shown while a tool runs.
 *
 * get_available_slots(nadia, 2026-12-18)
 *   → "Checking Dr. Nadia's availability on Friday 18 December…"
 */
export function progressTextFor(
  toolName: string,
  rawArgs: unknown,
  doctors?: Doctor[]
): string {
  const args =
    rawArgs && typeof rawArgs === "object"
      ? (rawArgs as Record<string, unknown>)
      : {};

  switch (toolName) {
    case "list_doctors":
      return "Looking up the clinic's doctors…";

    case "get_available_slots": {
      const who = doctorLabel(arg(args, "doctor_slug", "doctorSlug"), doctors);
      const day = safeDateLabel(arg(args, "date"));
      return who
        ? `Checking ${who.possessive}'s availability on ${day}…`
        : `Checking availability on ${day}…`;
    }

    case "get_my_appointments":
      return "Looking up your appointments…";

    case "propose_booking": {
      const who = doctorLabel(arg(args, "doctor_slug", "doctorSlug"), doctors);
      const when = safeDateTimeLabel(
        arg(args, "start_at", "startAt", "new_start_at", "newStartAt")
      );
      return who
        ? `Preparing a booking with ${who.plain} for ${when}…`
        : `Preparing a booking for ${when}…`;
    }

    case "propose_reschedule": {
      const when = safeDateTimeLabel(
        arg(args, "new_start_at", "newStartAt", "start_at", "startAt")
      );
      return `Preparing to move your appointment to ${when}…`;
    }

    case "propose_cancel":
      return "Preparing to cancel your appointment…";

    default:
      return "Working on that…";
  }
}

/** Date string (YYYY-MM-DD) of an ISO start, tolerant of bad input. */
export function startDate(iso: unknown): string {
  if (typeof iso !== "string" || iso.length < 10) return "";
  const date = isoDate(iso);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
}

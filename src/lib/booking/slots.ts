/**
 * Slot math & booking validation — OWNED BY THE MAIN AI (shared contract).
 *
 * This is the enforcement point for the challenge's hard rules:
 *   - clinic closed Sat/Sun
 *   - doctor only works on their working days
 *   - slots are 30 minutes, aligned to :00/:30, inside working hours
 *   - last bookable slot starts 30 minutes before closing
 *   - nothing in the past (relative to the fixed clinic now)
 *   - slot still free (double-booking is also enforced by a DB unique index)
 *
 * Pure functions only — no I/O. Used by API routes (agent: backend-ai) and
 * testable in isolation (vitest).
 */

import type { Doctor, SlotOption } from "@/lib/types";
import {
  CLINIC_UTC_OFFSET,
  SLOT_MINUTES,
  addDays,
  dayOfWeek,
  getClinicNow,
  isWeekend,
  isoDate,
  normalizeIso,
} from "@/lib/clinic";

export type SlotValidation =
  | { ok: true; startAt: string }
  | {
      ok: false;
      code:
        | "CLINIC_CLOSED"
        | "DOCTOR_NOT_WORKING"
        | "OUTSIDE_HOURS"
        | "BAD_SLOT_ALIGNMENT"
        | "SLOT_IN_PAST"
        | "SLOT_TAKEN";
      message: string;
    };

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/**
 * All slot START times for a doctor on a date, as canonical ISO strings.
 * e.g. Nadia on 2026-12-18 → ["2026-12-18T10:00:00+05:00", ..., "2026-12-18T12:30:00+05:00"]
 * Returns [] when the clinic is closed that day or the doctor doesn't work.
 */
export function enumerateSlotStarts(doctor: Doctor, dateStr: string): string[] {
  if (isWeekend(dateStr)) return [];
  if (!doctor.workingDays.includes(dayOfWeek(dateStr))) return [];

  const open = toMinutes(doctor.startTime);
  const close = toMinutes(doctor.endTime);
  const out: string[] = [];
  for (let m = open; m + SLOT_MINUTES <= close; m += SLOT_MINUTES) {
    const hh = String(Math.floor(m / 60)).padStart(2, "0");
    const mm = String(m % 60).padStart(2, "0");
    out.push(`${dateStr}T${hh}:${mm}:00${CLINIC_UTC_OFFSET}`);
  }
  return out;
}

/**
 * Validate a requested start time for a doctor. `bookedSet` (canonical ISO
 * starts for that doctor) is used to also detect taken slots.
 */
export function validateStart(
  doctor: Doctor,
  requested: string,
  opts: { clinicNow?: string; bookedSet?: Set<string> } = {}
): SlotValidation {
  const clinicNow = opts.clinicNow ?? getClinicNow();
  const startAt = normalizeIso(requested);
  if (!startAt) {
    return {
      ok: false,
      code: "BAD_SLOT_ALIGNMENT",
      message: "That date/time could not be understood.",
    };
  }

  const dateStr = isoDate(startAt);

  if (isWeekend(dateStr)) {
    return {
      ok: false,
      code: "CLINIC_CLOSED",
      message: `The clinic is closed on ${dateStr} (Saturday/Sunday).`,
    };
  }
  if (!doctor.workingDays.includes(dayOfWeek(dateStr))) {
    return {
      ok: false,
      code: "DOCTOR_NOT_WORKING",
      message: `${doctor.name} does not work on that day.`,
    };
  }

  const allowed = enumerateSlotStarts(doctor, dateStr);
  if (!allowed.includes(startAt)) {
    const open = doctor.startTime.slice(0, 5);
    const close = doctor.endTime.slice(0, 5);
    return {
      ok: false,
      code: "OUTSIDE_HOURS",
      message: `${doctor.name} works ${open}–${close} on that day, in 30-minute slots.`,
    };
  }

  // past check (clinic now is fixed — string compare is safe, same format)
  if (startAt <= clinicNow) {
    return {
      ok: false,
      code: "SLOT_IN_PAST",
      message: "That time is in the past relative to the clinic date.",
    };
  }

  if (opts.bookedSet?.has(startAt)) {
    return {
      ok: false,
      code: "SLOT_TAKEN",
      message: "That slot is already booked.",
    };
  }

  return { ok: true, startAt };
}

/** Free slots for a doctor on one date (excludes past & booked). */
export function freeSlotsOnDate(
  doctor: Doctor,
  dateStr: string,
  bookedSet: Set<string>,
  opts: { clinicNow?: string } = {}
): string[] {
  const clinicNow = opts.clinicNow ?? getClinicNow();
  return enumerateSlotStarts(doctor, dateStr).filter(
    (s) => s > clinicNow && !bookedSet.has(s)
  );
}

/**
 * Nearest free slots for a doctor starting from `fromDate` (inclusive),
 * scanning forward up to `horizonDays`. Skips closed days and past times.
 * Used to answer "slot taken / doctor not working / clinic closed" with
 * REAL alternatives from the database.
 */
export function nearestFreeSlots(
  doctor: Doctor,
  fromDate: string,
  bookedSet: Set<string>,
  opts: { limit?: number; horizonDays?: number; clinicNow?: string } = {}
): string[] {
  const limit = opts.limit ?? 3;
  const horizon = opts.horizonDays ?? 21;
  const clinicNow = opts.clinicNow ?? getClinicNow();
  const out: string[] = [];
  for (let i = 0; i < horizon && out.length < limit; i++) {
    const date = addDays(fromDate, i);
    out.push(...freeSlotsOnDate(doctor, date, bookedSet, { clinicNow }));
  }
  return out.slice(0, limit);
}

/** Build display options from ISO starts (shared by APIs and AI tools). */
export function toSlotOptions(
  doctor: Doctor,
  starts: string[]
): SlotOption[] {
  return starts.map((startAt) => ({
    startAt,
    label: formatSlotLabel(startAt),
    doctorSlug: doctor.slug,
    doctorName: doctor.name,
  }));
}

function formatSlotLabel(iso: string): string {
  // kept local to avoid a circular import with formatting helpers
  const dateStr = isoDate(iso);
  const time = iso.slice(11, 16);
  const [y, m, d] = [dateStr.slice(0, 4), dateStr.slice(5, 7), dateStr.slice(8, 10)];
  const dow = dayOfWeek(dateStr);
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return `${DAYS[dow]} ${Number(d)} ${MONTHS[Number(m) - 1]} ${y}, ${time}`;
}

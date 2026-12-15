/**
 * Row → wire-type mapping (agent-backend-ai).
 *
 * PostgREST returns timestamptz values in UTC ("2026-12-17T06:00:00+00:00");
 * the wire contract promises clinic-local ISO strings with a +05:00 offset on
 * a 30-minute boundary. All conversions live here so every route and the AI
 * tools agree. Pure functions — unit tested.
 */
import type {
  AppointmentDTO,
  ChatMessageDTO,
  Doctor,
  DoctorDTO,
} from "@/lib/types";
import { CLINIC_UTC_OFFSET } from "@/lib/clinic";

/** Shape of a `doctors` row. */
export interface DoctorRow {
  id: string;
  slug: string;
  name: string;
  specialty: string;
  working_days: number[] | null;
  start_time: string;
  end_time: string;
  display_order: number | null;
}

/** Shape of a `profiles` row as embedded in appointment queries. */
export interface ProfileLiteRow {
  id: string;
  display_name: string;
  email: string;
}

/** Shape of an `appointments` row (optionally with embeds). */
export interface AppointmentRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  start_at: string;
  status: "BOOKED" | "CANCELLED";
  reason: string | null;
  created_at?: string | null;
  doctor?: DoctorRow | DoctorRow[] | null;
  patient?: ProfileLiteRow | ProfileLiteRow[] | null;
}

/** Shape of a `chat_messages` row. */
export interface ChatMessageRow {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

/** Shape of a `change_logs` row. */
export interface ChangeLogRow {
  appointment_id: string;
  action: "CREATE" | "RESCHEDULE" | "CANCEL";
  old_start: string | null;
  new_start: string | null;
  by_role: string;
  created_at: string;
}

const CLINIC_OFFSET_MINUTES = 5 * 60;

/**
 * PostgREST timestamptz → canonical clinic ISO
 * ("2026-12-18T11:00:00+05:00"). Falls back to the input when unparseable so a
 * formatting problem can never throw inside a route.
 */
export function toClinicIso(timestamp: string): string {
  if (typeof timestamp !== "string" || timestamp.length === 0) return "";
  // Already canonical? Keep the (offset-bearing) string verbatim.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:00$/.test(timestamp)) {
    return timestamp;
  }
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return timestamp;
  const shifted = new Date(parsed.getTime() + CLINIC_OFFSET_MINUTES * 60_000);
  const iso = shifted.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  return `${iso.slice(0, 19)}${CLINIC_UTC_OFFSET}`;
}

/** "10:00:00" → "10:00". */
export function toHhMm(time: string): string {
  return typeof time === "string" ? time.slice(0, 5) : "";
}

/** First element of an embedded to-one relation (PostgREST may return arrays). */
export function one<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function toDoctor(row: DoctorRow): Doctor {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    specialty: row.specialty,
    workingDays: (row.working_days ?? []).map(Number).sort((a, b) => a - b),
    startTime: toHhMm(row.start_time),
    endTime: toHhMm(row.end_time),
    displayOrder: row.display_order ?? 0,
  };
}

export function toDoctorDTO(row: DoctorRow): DoctorDTO {
  const doctor = toDoctor(row);
  return {
    id: doctor.id,
    slug: doctor.slug,
    name: doctor.name,
    specialty: doctor.specialty,
    workingDays: doctor.workingDays,
    startTime: doctor.startTime,
    endTime: doctor.endTime,
  };
}

/**
 * Appointment row → AppointmentDTO. `patient` is included whenever the row
 * carries an embedded profile (reception view, or the patient viewing self).
 * `lastChange` is passed in by the route when change logs were loaded.
 */
export function toAppointmentDTO(
  row: AppointmentRow,
  opts: { lastChange?: string | null } = {}
): AppointmentDTO {
  const doctor = one(row.doctor);
  const patient = one(row.patient);
  const dto: AppointmentDTO = {
    id: row.id,
    startAt: toClinicIso(row.start_at),
    status: row.status,
    reason: row.reason ?? null,
    doctor: doctor
      ? {
          id: doctor.id,
          slug: doctor.slug,
          name: doctor.name,
          specialty: doctor.specialty,
        }
      : { id: row.doctor_id, slug: "", name: "Unknown doctor", specialty: "" },
  };
  if (patient) {
    dto.patient = {
      id: patient.id,
      fullName: patient.display_name,
      email: patient.email,
    };
  }
  if (opts.lastChange !== undefined) dto.lastChange = opts.lastChange;
  return dto;
}

export function toChatMessageDTO(row: ChatMessageRow): ChatMessageDTO {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  };
}

/** Human one-liner for a change_logs row (reception history column). */
export function toChangeSummary(
  row: ChangeLogRow,
  formatShort: (iso: string) => string
): string {
  const who = row.by_role === "reception" ? "reception" : row.by_role;
  if (row.action === "CREATE") {
    const when = row.new_start ? formatShort(toClinicIso(row.new_start)) : "?";
    return `Booked ${when} by ${who}`;
  }
  if (row.action === "RESCHEDULE") {
    const from = row.old_start ? formatShort(toClinicIso(row.old_start)) : "?";
    const to = row.new_start ? formatShort(toClinicIso(row.new_start)) : "?";
    return `Moved ${from} → ${to} by ${who}`;
  }
  const when = row.old_start ? formatShort(toClinicIso(row.old_start)) : "?";
  return `Cancelled ${when} by ${who}`;
}

/** Latest change summary per appointment id. */
export function latestChangeByAppointment(
  rows: ChangeLogRow[],
  formatShort: (iso: string) => string
): Map<string, string> {
  const sorted = [...rows].sort((a, b) =>
    String(a.created_at).localeCompare(String(b.created_at))
  );
  const out = new Map<string, string>();
  for (const row of sorted) {
    out.set(row.appointment_id, toChangeSummary(row, formatShort));
  }
  return out;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a syntactically valid "YYYY-MM-DD" that is also a real calendar day. */
export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const y = Number(value.slice(0, 4));
  const m = Number(value.slice(5, 7));
  const d = Number(value.slice(8, 10));
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

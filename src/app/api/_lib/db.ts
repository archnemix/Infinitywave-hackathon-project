/**
 * Database access helpers (agent-backend-ai). Read-only helpers used by
 * routes and AI tools; every function takes the CALLER'S user-scoped client,
 * so RLS applies to each query.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Doctor, SlotOption } from "@/lib/types";
import { addDays } from "@/lib/clinic";
import { toClinicIso, toDoctor, type DoctorRow } from "./dto";

export interface DbFailure {
  ok: false;
  status: number;
  code: string;
  message: string;
  alternatives?: SlotOption[];
}

const DOCTOR_COLUMNS =
  "id, slug, name, specialty, working_days, start_time, end_time, display_order";

/** All doctors, ordered as the clinic lists them. */
export async function loadDoctors(
  db: SupabaseClient
): Promise<{ doctors: Doctor[]; rows: DoctorRow[]; error: unknown }> {
  const { data, error } = await db
    .from("doctors")
    .select(DOCTOR_COLUMNS)
    .order("display_order", { ascending: true });
  if (error) return { doctors: [], rows: [], error };
  const rows = (data ?? []) as unknown as DoctorRow[];
  return {
    doctors: rows.map(toDoctor),
    rows,
    error: null,
  };
}

/**
 * One doctor by slug (case-insensitive). `doctor === null` with `error === null`
 * means "no such doctor" — callers turn that into a friendly 404.
 */
export async function findDoctorBySlug(
  db: SupabaseClient,
  slug: string
): Promise<{ doctor: Doctor | null; row: DoctorRow | null; error: unknown }> {
  const clean = String(slug ?? "").trim().toLowerCase();
  if (!clean) return { doctor: null, row: null, error: null };
  const { data, error } = await db
    .from("doctors")
    .select(DOCTOR_COLUMNS)
    .eq("slug", clean)
    .maybeSingle();
  if (error) return { doctor: null, row: null, error };
  if (!data) return { doctor: null, row: null, error: null };
  const row = data as unknown as DoctorRow;
  return { doctor: toDoctor(row), row, error: null };
}

/** Clinic-local day bounds as ISO strings with +05:00 ("[start, end)"). */
export function dayBounds(dateStr: string): { start: string; end: string } {
  return {
    start: `${dateStr}T00:00:00+05:00`,
    end: `${addDays(dateStr, 1)}T00:00:00+05:00`,
  };
}

/**
 * Canonical clinic ISO starts that are already BOOKED for a doctor in the
 * window starting at `fromDate` (inclusive), `days` days long.
 * The set works for `freeSlotsOnDate` / `nearestFreeSlots` because each entry
 * carries its own date.
 */
export async function loadBookedStarts(
  db: SupabaseClient,
  doctorId: string,
  fromDate: string,
  days = 1
): Promise<{ booked: Set<string>; error: unknown }> {
  const { start } = dayBounds(fromDate);
  const { end } = dayBounds(addDays(fromDate, Math.max(1, days) - 1));
  const { data, error } = await db
    .from("appointments")
    .select("start_at")
    .eq("doctor_id", doctorId)
    .eq("status", "BOOKED")
    .gte("start_at", start)
    .lt("start_at", end);
  if (error) return { booked: new Set<string>(), error };
  const booked = new Set<string>(
    ((data ?? []) as { start_at: string }[]).map((r) => toClinicIso(r.start_at))
  );
  return { booked, error: null };
}

/** Postgres error code for a unique-index violation. */
export const PG_UNIQUE_VIOLATION = "23505";
/** Postgres error code for "insufficient privilege" (e.g. RLS denial). */
export const PG_INSUFFICIENT_PRIVILEGE = "42501";

export function pgErrorCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

export function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === PG_UNIQUE_VIOLATION;
}

export function isPermissionError(error: unknown): boolean {
  const code = pgErrorCode(error);
  if (code === PG_INSUFFICIENT_PRIVILEGE) return true;
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  return /row-level security|permission denied|insufficient privilege/i.test(
    message
  );
}

/** Log server-side details (never returned to the user) and map to a friendly failure. */
export function dbFailure(error: unknown, context: string): DbFailure {
  console.error(`[api] ${context}:`, describeError(error));
  if (isPermissionError(error)) {
    return {
      ok: false,
      status: 503,
      code: "DB_PERMISSION",
      message:
        "Saving is temporarily unavailable. Please try again or ask reception for help.",
    };
  }
  return {
    ok: false,
    status: 503,
    code: "DB_ERROR",
    message: "The clinic database is busy. Please try again in a moment.",
  };
}

/** Short, secret-free description of an unknown error for server logs. */
export function describeError(error: unknown): string {
  if (!error) return "unknown error";
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const e = error as { message?: unknown; code?: unknown; details?: unknown };
    const parts = [e.code, e.message, e.details]
      .filter((p) => typeof p === "string" && p.length > 0)
      .join(" | ");
    return parts || "error object";
  }
  return String(error);
}

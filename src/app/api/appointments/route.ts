import type { SupabaseClient } from "@supabase/supabase-js";
import { requireCaller } from "@/app/api/_lib/auth";
import {
  dayBounds,
  dbFailure,
  findDoctorBySlug,
  loadDoctors,
  describeError,
} from "@/app/api/_lib/db";
import {
  isDateString,
  latestChangeByAppointment,
  toAppointmentDTO,
  type AppointmentRow,
  type ChangeLogRow,
} from "@/app/api/_lib/dto";
import { formatDateTimeShort } from "@/lib/clinic";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

const APPOINTMENT_COLUMNS = `id, patient_id, doctor_id, start_at, status, reason, created_at,
  doctor:doctors!appointments_doctor_id_fkey(id, slug, name, specialty, working_days, start_time, end_time, display_order),
  patient:profiles!appointments_patient_id_fkey(id, display_name, email)`;

/**
 * GET /api/appointments → { appointments: AppointmentDTO[] }
 *
 * * patient  — own appointments only (explicit patient_id filter + RLS)
 * * reception — all appointments, optionally filtered by
 *               ?doctorSlug=nadia&date=2026-12-18
 * * doctor   — RLS restricts the rows; no extra filter is applied here.
 */
export async function GET(req: Request) {
  const auth = await requireCaller(req);
  if (!auth.ok) return auth.response;
  const { db, profile, caller } = auth.ctx;

  const url = new URL(req.url);
  const doctorSlug =
    (url.searchParams.get("doctorSlug") ?? url.searchParams.get("doctor_slug") ?? "").trim();
  const date = (url.searchParams.get("date") ?? "").trim();

  if (date && !isDateString(date)) {
    return jsonError(422, "VALIDATION", "Use date=YYYY-MM-DD (for example 2026-12-18).");
  }

  let query = db
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .order("start_at", { ascending: true });

  if (profile.role === "patient") {
    // Explicit ownership filter (defence in depth on top of the RLS policy).
    query = query.eq("patient_id", caller.id);
  } else if (profile.role === "reception") {
    if (doctorSlug) {
      const found = await findDoctorBySlug(db, doctorSlug);
      if (found.error) {
        const failure = dbFailure(found.error, "resolve doctor filter");
        return jsonError(failure.status, failure.code, failure.message);
      }
      if (!found.doctor) {
        const { doctors } = await loadDoctors(db);
        return jsonError(
          404,
          "DOCTOR_NOT_FOUND",
          `No doctor with the slug “${doctorSlug}”.`,
          { doctors: doctors.map((d) => ({ slug: d.slug, name: d.name })) }
        );
      }
      query = query.eq("doctor_id", found.doctor.id);
    }
    if (date) {
      const { start, end } = dayBounds(date);
      query = query.gte("start_at", start).lt("start_at", end);
    }
  }

  const { data, error } = await query;
  if (error) {
    const failure = dbFailure(error, "list appointments");
    console.error("[api] appointments query failed:", describeError(error));
    return jsonError(failure.status, failure.code, failure.message);
  }

  const rows = ((data ?? []) as unknown as AppointmentRow[]).map(normalizeEmbeds);
  const changes = await loadLastChanges(db, rows.map((r) => r.id));

  return Response.json({
    appointments: rows.map((row) =>
      toAppointmentDTO(row, { lastChange: changes.get(row.id) ?? null })
    ),
  });
}

/** PostgREST can return to-one embeds as a single object or a 1-element array. */
function normalizeEmbeds(row: AppointmentRow): AppointmentRow {
  const doctor = Array.isArray(row.doctor) ? (row.doctor[0] ?? null) : row.doctor;
  const patient = Array.isArray(row.patient) ? (row.patient[0] ?? null) : row.patient;
  return { ...row, doctor, patient };
}

/** Latest change_logs summary per appointment (RLS lets the patient/reception read them). */
async function loadLastChanges(
  db: SupabaseClient,
  ids: string[]
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db
    .from("change_logs")
    .select("appointment_id, action, old_start, new_start, by_role, created_at")
    .in("appointment_id", ids)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[api] change_logs query failed:", describeError(error));
    return new Map();
  }
  return latestChangeByAppointment(
    (data ?? []) as unknown as ChangeLogRow[],
    formatDateTimeShort
  );
}

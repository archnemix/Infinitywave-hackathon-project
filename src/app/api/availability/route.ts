import { requireCaller } from "@/app/api/_lib/auth";
import {
  dbFailure,
  findDoctorBySlug,
  loadBookedStarts,
  loadDoctors,
  describeError,
} from "@/app/api/_lib/db";
import { isDateString } from "@/app/api/_lib/dto";
import { freeSlotsOnDate, toSlotOptions } from "@/lib/booking/slots";
import { formatDateLong, getClinicNow } from "@/lib/clinic";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

/**
 * GET /api/availability?doctorSlug=nadia&date=2026-12-18
 *   → { slots: SlotOption[] }  (FREE slots only, clinic now respected)
 */
export async function GET(req: Request) {
  const auth = await requireCaller(req);
  if (!auth.ok) return auth.response;
  const { db } = auth.ctx;

  const url = new URL(req.url);
  const doctorSlug = (
    url.searchParams.get("doctorSlug") ??
    url.searchParams.get("doctor_slug") ??
    ""
  ).trim();
  const date = (url.searchParams.get("date") ?? "").trim();

  if (!doctorSlug) {
    return jsonError(422, "VALIDATION", "Add ?doctorSlug=nadia to the request.");
  }
  if (!date) {
    return jsonError(422, "VALIDATION", "Add ?date=YYYY-MM-DD to the request.");
  }
  if (!isDateString(date)) {
    return jsonError(422, "VALIDATION", "Use date=YYYY-MM-DD (for example 2026-12-18).");
  }

  const found = await findDoctorBySlug(db, doctorSlug);
  if (found.error) {
    const failure = dbFailure(found.error, "availability doctor lookup");
    console.error("[api] availability doctor lookup failed:", describeError(found.error));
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
  const doctor = found.doctor;

  const { booked, error } = await loadBookedStarts(db, doctor.id, date, 1);
  if (error) {
    const failure = dbFailure(error, "availability booked lookup");
    console.error("[api] availability booked lookup failed:", describeError(error));
    return jsonError(failure.status, failure.code, failure.message);
  }

  const clinicNow = getClinicNow();
  const starts = freeSlotsOnDate(doctor, date, booked, { clinicNow });

  return Response.json({
    slots: toSlotOptions(doctor, starts),
    doctor: {
      slug: doctor.slug,
      name: doctor.name,
      specialty: doctor.specialty,
      workingDays: doctor.workingDays,
      startTime: doctor.startTime,
      endTime: doctor.endTime,
    },
    date,
    dateLabel: formatDateLong(date),
    clinicNow,
  });
}

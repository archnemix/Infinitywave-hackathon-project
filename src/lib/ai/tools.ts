/**
 * AI tool definitions + execution (agent-backend-ai).
 *
 * THE AI NEVER MUTATES DATA. Read tools look things up; propose_* tools only
 * INSERT a PENDING row into `pending_actions` and hand back a ConfirmationCard.
 * All validation here mirrors /api/proposals/:id/confirm, which re-validates
 * everything again before any appointment row changes.
 *
 * Tool names and argument names are fixed by ARCHITECTURE.md §8.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import type { ConfirmationCard, Doctor, SlotOption } from "@/lib/types";
import {
  dayOfWeek,
  formatDateLong,
  formatDateTimeLong,
  getClinicNow,
  isoDate,
  isWeekend,
  normalizeIso,
} from "@/lib/clinic";
import {
  freeSlotsOnDate,
  nearestFreeSlots,
  toSlotOptions,
  validateStart,
} from "@/lib/booking/slots";
import {
  dbFailure,
  describeError,
  findDoctorBySlug,
  loadBookedStarts,
} from "@/app/api/_lib/db";
import { isDateString, isUuid, toClinicIso, toDoctor, type DoctorRow } from "@/app/api/_lib/dto";
import { buildBookingCard, buildCancelCard, buildRescheduleCard } from "./cards";
import { formatSlotLabel } from "./labels";
import { describeWorkingDays } from "./prompt";

export interface ToolContext {
  db: SupabaseClient;
  /** Caller's profile id — tools can only ever see this patient's rows. */
  patientId: string;
  doctors: Doctor[];
  /** Fixed clinic now (defaults to getClinicNow()). */
  clinicNow?: string;
}

export interface ToolOutcome {
  /** JSON-serialisable payload returned to the model. */
  result: Record<string, unknown>;
  /** Card to show the patient when a proposal was prepared. */
  card?: ConfirmationCard;
}

/* ── definitions (OpenAI tool-calling schema) ──────────────────────────────── */

export const TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_doctors",
      description:
        "List the clinic's doctors with their specialty and weekly schedule (working days and hours). Use before suggesting a doctor.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_available_slots",
      description:
        "Get the REAL free 30-minute appointment slots for one doctor on one date. Always call this before proposing a time.",
      parameters: {
        type: "object",
        properties: {
          doctor_slug: {
            type: "string",
            description: 'Doctor slug from list_doctors, e.g. "nadia", "kashif", "amna".',
          },
          date: {
            type: "string",
            description: "Clinic-local date in YYYY-MM-DD format, e.g. 2026-12-18.",
          },
        },
        required: ["doctor_slug", "date"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_my_appointments",
      description:
        "List the signed-in patient's own upcoming (BOOKED) appointments with their appointment ids. Never returns other patients' data.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_booking",
      description:
        "Prepare a booking proposal (does NOT book). Creates a pending confirmation card for the patient to confirm. Only use a start_at that get_available_slots returned as free.",
      parameters: {
        type: "object",
        properties: {
          doctor_slug: { type: "string", description: "Doctor slug, e.g. nadia." },
          start_at: {
            type: "string",
            description:
              'Chosen slot start, clinic-local ISO, e.g. "2026-12-18T11:00:00+05:00".',
          },
          reason: {
            type: "string",
            description: "Short reason for the visit (optional).",
          },
        },
        required: ["doctor_slug", "start_at"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_reschedule",
      description:
        "Prepare a move (reschedule) proposal for one of the patient's own appointments. Does NOT move anything — the patient must confirm.",
      parameters: {
        type: "object",
        properties: {
          appointment_id: {
            type: "string",
            description: "Appointment id from get_my_appointments.",
          },
          new_start_at: {
            type: "string",
            description:
              'New slot start, clinic-local ISO, e.g. "2026-12-18T11:00:00+05:00".',
          },
        },
        required: ["appointment_id", "new_start_at"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_cancel",
      description:
        "Prepare a cancellation proposal for one of the patient's own appointments. Does NOT cancel anything — the patient must confirm.",
      parameters: {
        type: "object",
        properties: {
          appointment_id: {
            type: "string",
            description: "Appointment id from get_my_appointments.",
          },
        },
        required: ["appointment_id"],
        additionalProperties: false,
      },
    },
  },
];

export const TOOL_NAMES = TOOL_DEFINITIONS.map((t) => t.function.name);

/* ── helpers ───────────────────────────────────────────────────────────────── */

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/** Parse tool arguments (the API passes a JSON string) into an object. */
export function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    if (!raw.trim()) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

function failure(code: string, message: string, extra?: Record<string, unknown>) {
  return { ok: false as const, error: { code, message }, ...(extra ?? {}) };
}

interface SlotJson {
  start_at: string;
  start_at_long: string;
  label: string;
}

function slotJson(startAt: string): SlotJson {
  return {
    start_at: startAt,
    start_at_long: formatDateTimeLong(startAt),
    label: formatSlotLabel(startAt),
  };
}

function slotsJson(starts: string[]): SlotJson[] {
  return starts.map(slotJson);
}

function doctorJson(doctor: Doctor) {
  return {
    slug: doctor.slug,
    name: doctor.name,
    specialty: doctor.specialty,
    working_days: describeWorkingDays(doctor.workingDays),
    hours: `${doctor.startTime}–${doctor.endTime}`,
    clinic_time: "Asia/Karachi (UTC+05:00)",
  };
}

function doctorCatalog(doctors: Doctor[]) {
  return doctors.map((d) => ({
    slug: d.slug,
    name: d.name,
    specialty: d.specialty,
  }));
}

async function resolveDoctor(
  ctx: ToolContext,
  slug: string
): Promise<{ doctor: Doctor | null; error: unknown }> {
  const clean = slug.trim().toLowerCase();
  const cached = ctx.doctors.find((d) => d.slug === clean);
  if (cached) return { doctor: cached, error: null };
  const found = await findDoctorBySlug(ctx.db, clean);
  return { doctor: found.doctor, error: found.error };
}

function slotOptionsJson(options: SlotOption[]) {
  return options.map((o) => ({
    start_at: o.startAt,
    start_at_long: formatDateTimeLong(o.startAt),
    label: o.label,
    doctor: o.doctorName,
  }));
}

interface AppointmentJsonRow {
  id: string;
  start_at: string;
  status: string;
  reason: string | null;
  doctor?: { slug?: string; name?: string; specialty?: string } | null;
}

const MY_APPOINTMENT_COLUMNS = `id, start_at, status, reason,
  doctor:doctors!appointments_doctor_id_fkey(slug, name, specialty)`;

async function loadMyBookedAppointments(
  ctx: ToolContext
): Promise<{ rows: AppointmentJsonRow[]; error: unknown }> {
  const { data, error } = await ctx.db
    .from("appointments")
    .select(MY_APPOINTMENT_COLUMNS)
    .eq("patient_id", ctx.patientId)
    .eq("status", "BOOKED")
    .order("start_at", { ascending: true });
  if (error) return { rows: [], error };
  return {
    rows: ((data ?? []) as unknown as AppointmentJsonRow[]).map((row) => ({
      ...row,
      doctor: Array.isArray(row.doctor) ? (row.doctor[0] ?? null) : (row.doctor ?? null),
    })),
    error: null,
  };
}

function appointmentJson(row: AppointmentJsonRow) {
  const startAt = toClinicIso(row.start_at);
  return {
    appointment_id: row.id,
    start_at: startAt,
    start_at_long: formatDateTimeLong(startAt),
    label: formatSlotLabel(startAt),
    status: row.status,
    reason: row.reason ?? null,
    doctor: row.doctor?.name ?? "your doctor",
    doctor_slug: row.doctor?.slug ?? null,
    specialty: row.doctor?.specialty ?? null,
  };
}

/* ── tool implementations ──────────────────────────────────────────────────── */

async function toolListDoctors(ctx: ToolContext): Promise<ToolOutcome> {
  return {
    result: {
      ok: true,
      clinic_now: formatDateTimeLong(ctx.clinicNow ?? getClinicNow()),
      doctors: ctx.doctors.map(doctorJson),
      note: "The clinic is closed Saturday and Sunday. Appointments are 30 minutes.",
    },
  };
}

async function toolGetAvailableSlots(
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<ToolOutcome> {
  const clinicNow = ctx.clinicNow ?? getClinicNow();
  const slug = str(args.doctor_slug) ?? str(args.doctorSlug);
  const dateRaw = str(args.date);

  if (!slug) {
    return {
      result: failure("VALIDATION", "Which doctor do you mean? Please give their name.", {
        doctors: doctorCatalog(ctx.doctors),
      }),
    };
  }
  if (!dateRaw || !isDateString(dateRaw)) {
    return {
      result: failure(
        "VALIDATION",
        `Give the date as YYYY-MM-DD (today is ${isoDate(clinicNow)}).`
      ),
    };
  }

  const { doctor, error } = await resolveDoctor(ctx, slug);
  if (error) {
    const dbFail = dbFailure(error, "tool get_available_slots doctor");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  if (!doctor) {
    return {
      result: failure("DOCTOR_NOT_FOUND", `There is no doctor "${slug}" at this clinic.`, {
        doctors: doctorCatalog(ctx.doctors),
      }),
    };
  }

  const { booked, error: bookedError } = await loadBookedStarts(
    ctx.db,
    doctor.id,
    dateRaw,
    1
  );
  if (bookedError) {
    const dbFail = dbFailure(bookedError, "tool get_available_slots booked");
    return { result: failure(dbFail.code, dbFail.message) };
  }

  const free = freeSlotsOnDate(doctor, dateRaw, booked, { clinicNow });
  const dateLong = formatDateLong(dateRaw);

  if (free.length > 0) {
    return {
      result: {
        ok: true,
        doctor: doctorJson(doctor),
        date: dateRaw,
        date_long: dateLong,
        slots: slotsJson(free),
        note: "Only these slots are free. Use one exactly as start_at when proposing.",
      },
    };
  }

  const today = isoDate(clinicNow);
  let reason: string;
  if (isWeekend(dateRaw)) {
    reason = `The clinic is closed on ${dateLong} (Saturday/Sunday).`;
  } else if (!doctor.workingDays.includes(dayOfWeek(dateRaw))) {
    reason = `${doctor.name} does not see patients on ${dateLong}. They work ${describeWorkingDays(
      doctor.workingDays
    )}, ${doctor.startTime}–${doctor.endTime}.`;
  } else if (dateRaw < today) {
    reason = `${dateLong} is in the past — the clinic clock is at ${formatDateTimeLong(clinicNow)}.`;
  } else {
    reason = `Every slot for ${doctor.name} on ${dateLong} is taken or already past.`;
  }

  const fromDate = dateRaw < today ? today : dateRaw;
  const horizon = await loadBookedStarts(ctx.db, doctor.id, fromDate, 21);
  if (horizon.error) {
    const dbFail = dbFailure(horizon.error, "tool get_available_slots horizon");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  const next = nearestFreeSlots(doctor, fromDate, horizon.booked, {
    limit: 4,
    horizonDays: 21,
    clinicNow,
  });

  return {
    result: {
      ok: true,
      doctor: doctorJson(doctor),
      date: dateRaw,
      date_long: dateLong,
      slots: [],
      reason,
      next_available: slotsJson(next),
      note:
        next.length > 0
          ? "Offer these real free slots to the patient — do not invent others."
          : "No free slots in the next three weeks; suggest calling reception.",
    },
  };
}

async function toolGetMyAppointments(ctx: ToolContext): Promise<ToolOutcome> {
  const { rows, error } = await loadMyBookedAppointments(ctx);
  if (error) {
    const dbFail = dbFailure(error, "tool get_my_appointments");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  return {
    result: {
      ok: true,
      count: rows.length,
      appointments: rows.map(appointmentJson),
      note:
        rows.length === 0
          ? "This patient has no booked appointments."
          : "These are the only appointments this patient has. Use appointment_id for move/cancel.",
    },
  };
}

async function toolProposeBooking(
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<ToolOutcome> {
  const clinicNow = ctx.clinicNow ?? getClinicNow();
  const slug = str(args.doctor_slug) ?? str(args.doctorSlug);
  const startRaw = str(args.start_at) ?? str(args.startAt);
  const reason = str(args.reason)?.slice(0, 200) ?? null;

  if (!slug) {
    return {
      result: failure("VALIDATION", "Which doctor should the appointment be with?", {
        doctors: doctorCatalog(ctx.doctors),
      }),
    };
  }
  const startAt = startRaw ? normalizeIso(startRaw) : null;
  if (!startAt) {
    return {
      result: failure(
        "VALIDATION",
        `Give the start time as clinic-local ISO, e.g. "2026-12-18T11:00:00+05:00".`
      ),
    };
  }

  const { doctor, error } = await resolveDoctor(ctx, slug);
  if (error) {
    const dbFail = dbFailure(error, "tool propose_booking doctor");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  if (!doctor) {
    return {
      result: failure("DOCTOR_NOT_FOUND", `There is no doctor "${slug}" at this clinic.`, {
        doctors: doctorCatalog(ctx.doctors),
      }),
    };
  }

  const date = isoDate(startAt);
  const { booked, error: bookedError } = await loadBookedStarts(ctx.db, doctor.id, date, 21);
  if (bookedError) {
    const dbFail = dbFailure(bookedError, "tool propose_booking booked");
    return { result: failure(dbFail.code, dbFail.message) };
  }

  const validation = validateStart(doctor, startAt, { clinicNow, bookedSet: booked });
  if (!validation.ok) {
    const alternatives = toSlotOptions(
      doctor,
      nearestFreeSlots(doctor, date < isoDate(clinicNow) ? isoDate(clinicNow) : date, booked, {
        limit: 3,
        horizonDays: 21,
        clinicNow,
      })
    );
    return {
      result: failure(validation.code, validation.message, {
        alternatives: slotOptionsJson(alternatives),
        note:
          alternatives.length > 0
            ? "Explain why, then offer these real free slots."
            : "No free slots in the next three weeks with this doctor.",
      }),
    };
  }

  const { data, error: insertError } = await ctx.db
    .from("pending_actions")
    .insert({
      patient_id: ctx.patientId,
      action: "BOOK",
      payload: {
        doctorId: doctor.id,
        doctorSlug: doctor.slug,
        doctorName: doctor.name,
        startAt: validation.startAt,
        reason,
      },
      status: "PENDING",
    })
    .select("id")
    .maybeSingle();

  if (insertError) {
    const dbFail = dbFailure(insertError, "tool propose_booking insert");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  const proposalId = (data as { id?: string } | null)?.id;
  if (!proposalId) {
    return { result: failure("DB_ERROR", "The proposal could not be saved. Please try again.") };
  }

  const card = buildBookingCard({
    proposalId,
    doctorName: doctor.name,
    specialty: doctor.specialty,
    startAt: validation.startAt,
    reason,
  });

  return {
    result: {
      ok: true,
      proposal_id: proposalId,
      action: "BOOK",
      summary: `${doctor.name} (${doctor.specialty}) on ${formatDateTimeLong(
        validation.startAt
      )}`,
      card_shown: true,
      note:
        "A confirmation card is now on screen. Nothing is booked until the patient presses the button — say that clearly.",
    },
    card,
  };
}

async function toolProposeReschedule(
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<ToolOutcome> {
  const clinicNow = ctx.clinicNow ?? getClinicNow();
  const appointmentId = str(args.appointment_id) ?? str(args.appointmentId);
  const newRaw = str(args.new_start_at) ?? str(args.newStartAt);

  if (!isUuid(appointmentId)) {
    return {
      result: failure(
        "VALIDATION",
        "Which appointment should be moved? Call get_my_appointments first."
      ),
    };
  }
  const newStart = newRaw ? normalizeIso(newRaw) : null;
  if (!newStart) {
    return {
      result: failure(
        "VALIDATION",
        `Give the new start time as clinic-local ISO, e.g. "2026-12-18T11:00:00+05:00".`
      ),
    };
  }

  const { data, error } = await ctx.db
    .from("appointments")
    .select(
      `id, patient_id, doctor_id, start_at, status,
       doctor:doctors!appointments_doctor_id_fkey(id, slug, name, specialty, working_days, start_time, end_time, display_order)`
    )
    .eq("id", appointmentId)
    .eq("patient_id", ctx.patientId)
    .maybeSingle();

  if (error) {
    const dbFail = dbFailure(error, "tool propose_reschedule load appointment");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  if (!data) {
    const mine = await loadMyBookedAppointments(ctx);
    return {
      result: failure("APPOINTMENT_NOT_FOUND", "I could not find that appointment on your account.", {
        your_appointments: mine.rows.map(appointmentJson),
      }),
    };
  }

  const row = data as unknown as {
    id: string;
    doctor_id: string;
    start_at: string;
    status: string;
    doctor?: DoctorRow | DoctorRow[] | null;
  };
  if (row.status !== "BOOKED") {
    return { result: failure("APPOINTMENT_NOT_BOOKED", "That appointment is already cancelled.") };
  }

  const embedded = Array.isArray(row.doctor) ? (row.doctor[0] ?? null) : row.doctor;
  const doctor = embedded ? toDoctor(embedded) : ctx.doctors.find((d) => d.id === row.doctor_id) ?? null;
  if (!doctor) {
    return { result: failure("DOCTOR_NOT_FOUND", "That doctor is no longer at the clinic.") };
  }

  const oldStart = toClinicIso(row.start_at);
  if (oldStart === newStart) {
    return {
      result: failure("SAME_SLOT", "That is the same time as the current appointment."),
    };
  }

  const date = isoDate(newStart);
  const { booked, error: bookedError } = await loadBookedStarts(ctx.db, doctor.id, date, 21);
  if (bookedError) {
    const dbFail = dbFailure(bookedError, "tool propose_reschedule booked");
    return { result: failure(dbFail.code, dbFail.message) };
  }

  const validation = validateStart(doctor, newStart, { clinicNow, bookedSet: booked });
  if (!validation.ok) {
    const alternatives = toSlotOptions(
      doctor,
      nearestFreeSlots(doctor, date < isoDate(clinicNow) ? isoDate(clinicNow) : date, booked, {
        limit: 3,
        horizonDays: 21,
        clinicNow,
      })
    );
    return {
      result: failure(validation.code, validation.message, {
        current_appointment: appointmentJson({
          id: row.id,
          start_at: row.start_at,
          status: row.status,
          reason: null,
          doctor: { slug: doctor.slug, name: doctor.name, specialty: doctor.specialty },
        }),
        alternatives: slotOptionsJson(alternatives),
      }),
    };
  }

  const { data: inserted, error: insertError } = await ctx.db
    .from("pending_actions")
    .insert({
      patient_id: ctx.patientId,
      action: "RESCHEDULE",
      payload: {
        appointmentId: row.id,
        doctorId: doctor.id,
        doctorSlug: doctor.slug,
        doctorName: doctor.name,
        oldStart,
        newStart: validation.startAt,
      },
      status: "PENDING",
    })
    .select("id")
    .maybeSingle();

  if (insertError) {
    const dbFail = dbFailure(insertError, "tool propose_reschedule insert");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  const proposalId = (inserted as { id?: string } | null)?.id;
  if (!proposalId) {
    return { result: failure("DB_ERROR", "The proposal could not be saved. Please try again.") };
  }

  const card = buildRescheduleCard({
    proposalId,
    doctorName: doctor.name,
    oldStart,
    newStart: validation.startAt,
  });

  return {
    result: {
      ok: true,
      proposal_id: proposalId,
      action: "RESCHEDULE",
      from: formatDateTimeLong(oldStart),
      to: formatDateTimeLong(validation.startAt),
      doctor: doctor.name,
      card_shown: true,
      note:
        "Nothing has moved yet — the patient must press the confirm button. Say both the old and new full dates.",
    },
    card,
  };
}

async function toolProposeCancel(
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<ToolOutcome> {
  const appointmentId = str(args.appointment_id) ?? str(args.appointmentId);
  if (!isUuid(appointmentId)) {
    return {
      result: failure(
        "VALIDATION",
        "Which appointment should be cancelled? Call get_my_appointments first."
      ),
    };
  }

  const { data, error } = await ctx.db
    .from("appointments")
    .select(
      `id, patient_id, doctor_id, start_at, status,
       doctor:doctors!appointments_doctor_id_fkey(id, slug, name, specialty, working_days, start_time, end_time, display_order)`
    )
    .eq("id", appointmentId)
    .eq("patient_id", ctx.patientId)
    .maybeSingle();

  if (error) {
    const dbFail = dbFailure(error, "tool propose_cancel load appointment");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  if (!data) {
    const mine = await loadMyBookedAppointments(ctx);
    return {
      result: failure("APPOINTMENT_NOT_FOUND", "I could not find that appointment on your account.", {
        your_appointments: mine.rows.map(appointmentJson),
      }),
    };
  }

  const row = data as unknown as {
    id: string;
    doctor_id: string;
    start_at: string;
    status: string;
    doctor?: DoctorRow | DoctorRow[] | null;
  };
  if (row.status !== "BOOKED") {
    return { result: failure("APPOINTMENT_NOT_BOOKED", "That appointment is already cancelled.") };
  }

  const embedded = Array.isArray(row.doctor) ? (row.doctor[0] ?? null) : row.doctor;
  const doctorName = embedded?.name ?? "your doctor";
  const doctorSlug = embedded?.slug ?? null;
  const startAt = toClinicIso(row.start_at);

  const { data: inserted, error: insertError } = await ctx.db
    .from("pending_actions")
    .insert({
      patient_id: ctx.patientId,
      action: "CANCEL",
      payload: {
        appointmentId: row.id,
        doctorId: row.doctor_id,
        doctorSlug,
        doctorName,
        oldStart: startAt,
      },
      status: "PENDING",
    })
    .select("id")
    .maybeSingle();

  if (insertError) {
    const dbFail = dbFailure(insertError, "tool propose_cancel insert");
    return { result: failure(dbFail.code, dbFail.message) };
  }
  const proposalId = (inserted as { id?: string } | null)?.id;
  if (!proposalId) {
    return { result: failure("DB_ERROR", "The proposal could not be saved. Please try again.") };
  }

  const card = buildCancelCard({ proposalId, doctorName, startAt });

  return {
    result: {
      ok: true,
      proposal_id: proposalId,
      action: "CANCEL",
      appointment: `${doctorName} on ${formatDateTimeLong(startAt)}`,
      card_shown: true,
      note: "Nothing is cancelled yet — the patient must press the confirm button.",
    },
    card,
  };
}

/**
 * Execute one tool call. Never throws: every problem becomes a friendly
 * `{ ok:false, error:{ code, message } }` result the model can explain.
 */
export async function executeTool(
  name: string,
  rawArgs: unknown,
  ctx: ToolContext
): Promise<ToolOutcome> {
  const args = parseToolArguments(rawArgs);
  try {
    switch (name) {
      case "list_doctors":
        return await toolListDoctors(ctx);
      case "get_available_slots":
        return await toolGetAvailableSlots(args, ctx);
      case "get_my_appointments":
        return await toolGetMyAppointments(ctx);
      case "propose_booking":
        return await toolProposeBooking(args, ctx);
      case "propose_reschedule":
        return await toolProposeReschedule(args, ctx);
      case "propose_cancel":
        return await toolProposeCancel(args, ctx);
      default:
        return {
          result: failure(
            "UNKNOWN_TOOL",
            "That action does not exist. I can check slots, show your appointments, or prepare a booking, move or cancellation."
          ),
        };
    }
  } catch (error) {
    console.error(`[ai-tool] ${name} failed:`, describeError(error));
    return {
      result: failure(
        "TOOL_ERROR",
        "Something went wrong while checking the clinic schedule. Please try again."
      ),
    };
  }
}

/** Safe JSON string for the `tool` message sent back to the model. */
export function toolResultJson(outcome: ToolOutcome): string {
  try {
    return JSON.stringify(outcome.result);
  } catch {
    return JSON.stringify({
      ok: false,
      error: { code: "TOOL_ERROR", message: "The result could not be read. Please try again." },
    });
  }
}

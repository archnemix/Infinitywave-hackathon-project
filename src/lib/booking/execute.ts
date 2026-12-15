/**
 * Proposal execution — the ONLY code path that mutates appointment data
 * (agent-backend-ai).
 *
 * The AI can only create PENDING rows in `pending_actions`. When the patient
 * presses Confirm, POST /api/proposals/:id/confirm calls `executeProposal`,
 * which re-loads the proposal, RE-VALIDATES every rule with the shared
 * `validateStart()` (working day, hours, 30-minute alignment, not in the past,
 * still free) and only then writes:
 *
 *   appointments (INSERT / UPDATE)
 *   change_logs  (CREATE / RESCHEDULE / CANCEL)
 *   pending_actions.status → CONFIRMED
 *
 * A unique-index race (two patients confirming the same slot) is mapped to
 * 409 SLOT_TAKEN with real alternatives from `nearestFreeSlots()`.
 *
 * Every query uses the CALLER'S user-scoped client, so RLS applies on top of
 * the explicit ownership checks in this module.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppointmentDTO, Doctor, ProposalAction, SlotOption } from "@/lib/types";
import {
  nearestFreeSlots,
  toSlotOptions,
  validateStart,
  type SlotValidation,
} from "@/lib/booking/slots";
import { getClinicNow, isoDate, normalizeIso } from "@/lib/clinic";
import {
  dbFailure,
  findDoctorBySlug,
  isUniqueViolation,
  loadBookedStarts,
  describeError,
  type DbFailure,
} from "@/app/api/_lib/db";
import {
  isUuid,
  toAppointmentDTO,
  toClinicIso,
  toDoctor,
  type AppointmentRow,
  type DoctorRow,
  type ProfileLiteRow,
} from "@/app/api/_lib/dto";

/* ── proposal payloads ─────────────────────────────────────────────────────── */

export interface BookPayload {
  doctorId?: string;
  doctorSlug: string;
  doctorName?: string;
  startAt: string;
  reason: string | null;
}

export interface ReschedulePayload {
  appointmentId: string;
  doctorId?: string;
  doctorSlug?: string;
  doctorName?: string;
  oldStart: string;
  newStart: string;
}

export interface CancelPayload {
  appointmentId: string;
  doctorId?: string;
  doctorSlug?: string;
  doctorName?: string;
  oldStart: string;
}

export type ProposalPayload = BookPayload | ReschedulePayload | CancelPayload;

export type ExecuteFailure = DbFailure;

export type ParseResult =
  | { ok: true; payload: ProposalPayload }
  | { ok: false; message: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

/**
 * Validate the stored jsonb payload of a pending action. Pure — a corrupt or
 * hand-crafted payload can never reach a write.
 */
export function parseProposalPayload(
  action: ProposalAction,
  raw: unknown
): ParseResult {
  const payload = asRecord(raw);
  if (!payload) {
    return { ok: false, message: "This request could not be read. Please start again." };
  }

  if (action === "BOOK") {
    const doctorSlug = str(payload.doctorSlug) ?? str(payload.doctor_slug);
    const startAt = str(payload.startAt) ?? str(payload.start_at);
    if (!doctorSlug) {
      return { ok: false, message: "This booking request is missing a doctor. Please ask again." };
    }
    if (!startAt || !normalizeIso(startAt)) {
      return { ok: false, message: "This booking request is missing a valid time. Please ask again." };
    }
    return {
      ok: true,
      payload: {
        doctorSlug,
        doctorId: str(payload.doctorId) ?? str(payload.doctor_id) ?? undefined,
        doctorName: str(payload.doctorName) ?? str(payload.doctor_name) ?? undefined,
        startAt,
        reason: str(payload.reason),
      },
    };
  }

  if (action === "RESCHEDULE") {
    const appointmentId = str(payload.appointmentId) ?? str(payload.appointment_id);
    const newStart = str(payload.newStart) ?? str(payload.new_start);
    const oldStart = str(payload.oldStart) ?? str(payload.old_start);
    if (!isUuid(appointmentId)) {
      return { ok: false, message: "This move request is missing an appointment. Please ask again." };
    }
    if (!newStart || !normalizeIso(newStart)) {
      return { ok: false, message: "This move request is missing a valid new time. Please ask again." };
    }
    return {
      ok: true,
      payload: {
        appointmentId,
        newStart,
        oldStart: oldStart ?? "",
        doctorId: str(payload.doctorId) ?? str(payload.doctor_id) ?? undefined,
        doctorSlug: str(payload.doctorSlug) ?? str(payload.doctor_slug) ?? undefined,
        doctorName: str(payload.doctorName) ?? str(payload.doctor_name) ?? undefined,
      },
    };
  }

  const appointmentId = str(payload.appointmentId) ?? str(payload.appointment_id);
  if (!isUuid(appointmentId)) {
    return { ok: false, message: "This cancellation is missing an appointment. Please ask again." };
  }
  return {
    ok: true,
    payload: {
      appointmentId,
      oldStart: str(payload.oldStart) ?? str(payload.old_start) ?? "",
      doctorId: str(payload.doctorId) ?? str(payload.doctor_id) ?? undefined,
      doctorSlug: str(payload.doctorSlug) ?? str(payload.doctor_slug) ?? undefined,
      doctorName: str(payload.doctorName) ?? str(payload.doctor_name) ?? undefined,
    },
  };
}

/* ── failure mapping (pure) ────────────────────────────────────────────────── */

/**
 * Map a failed `validateStart()` to the HTTP-ish failure the route returns.
 * Always attaches REAL free slots as `alternatives` so the UI can offer them.
 */
export function failureFromSlotValidation(
  doctor: Doctor,
  failure: Extract<SlotValidation, { ok: false }>,
  booked: Set<string>,
  opts: { fromDate: string; clinicNow?: string; limit?: number }
): ExecuteFailure {
  const clinicNow = opts.clinicNow ?? getClinicNow();
  const alternatives = toSlotOptions(
    doctor,
    nearestFreeSlots(doctor, opts.fromDate, booked, {
      limit: opts.limit ?? 3,
      horizonDays: 21,
      clinicNow,
    })
  );

  if (failure.code === "BAD_SLOT_ALIGNMENT") {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION",
      message: "That date and time could not be understood. Please ask again.",
      ...(alternatives.length > 0 ? { alternatives } : {}),
    };
  }

  const headline: Record<string, string> = {
    CLINIC_CLOSED: "The clinic is closed on that day.",
    DOCTOR_NOT_WORKING: `${doctor.name} does not work on that day.`,
    OUTSIDE_HOURS: `${doctor.name} sees patients ${doctor.startTime}–${doctor.endTime}, in 30-minute slots.`,
    SLOT_IN_PAST: "That time is in the past — the clinic clock has already moved past it.",
    SLOT_TAKEN: "That slot has just been taken by someone else.",
  };

  const message =
    alternatives.length > 0
      ? `${headline[failure.code] ?? failure.message} The next free times with ${doctor.name} are available below.`
      : `${headline[failure.code] ?? failure.message} There are no free slots with ${doctor.name} in the next three weeks.`;

  return {
    ok: false,
    status: 409,
    code: failure.code,
    message,
    ...(alternatives.length > 0 ? { alternatives } : {}),
  };
}

function notFound(code: string, message: string): ExecuteFailure {
  return { ok: false, status: 404, code, message };
}

/* ── DB shapes used by the executor ────────────────────────────────────────── */

interface ProposalRow {
  id: string;
  patient_id: string;
  action: ProposalAction;
  payload: unknown;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
}

interface AppointmentWithRelations {
  id: string;
  patient_id: string;
  doctor_id: string;
  start_at: string;
  status: "BOOKED" | "CANCELLED";
  reason: string | null;
  doctor?: DoctorRow | DoctorRow[] | null;
  patient?: ProfileLiteRow | ProfileLiteRow[] | null;
}

const APPOINTMENT_COLUMNS = `id, patient_id, doctor_id, start_at, status, reason,
  doctor:doctors!appointments_doctor_id_fkey(id, slug, name, specialty, working_days, start_time, end_time, display_order),
  patient:profiles!appointments_patient_id_fkey(id, display_name, email)`;

async function loadAppointment(
  db: SupabaseClient,
  appointmentId: string,
  patientId: string
): Promise<{ row: AppointmentWithRelations | null; error: unknown }> {
  const { data, error } = await db
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .eq("id", appointmentId)
    .eq("patient_id", patientId)
    .maybeSingle();
  if (error) return { row: null, error };
  return { row: (data as unknown as AppointmentWithRelations) ?? null, error: null };
}

async function loadAppointmentById(
  db: SupabaseClient,
  appointmentId: string
): Promise<{ row: AppointmentWithRelations | null; error: unknown }> {
  const { data, error } = await db
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .eq("id", appointmentId)
    .maybeSingle();
  if (error) return { row: null, error };
  return { row: (data as unknown as AppointmentWithRelations) ?? null, error: null };
}

/** change_logs write. Failing to log must never undo a real appointment change. */
async function writeChangeLog(
  db: SupabaseClient,
  entry: {
    appointmentId: string;
    action: "CREATE" | "RESCHEDULE" | "CANCEL";
    oldStart: string | null;
    newStart: string | null;
    byUserId: string;
    note?: string | null;
  }
): Promise<void> {
  const { error } = await db.from("change_logs").insert({
    appointment_id: entry.appointmentId,
    action: entry.action,
    old_start: entry.oldStart,
    new_start: entry.newStart,
    by_user_id: entry.byUserId,
    by_role: "patient",
    note: entry.note ?? null,
  });
  if (error) {
    // Do not fail the confirmed change: the appointment row is already correct.
    console.error("[execute] change_logs insert failed:", describeError(error));
  }
}

async function markProposalConfirmed(
  db: SupabaseClient,
  proposalId: string
): Promise<void> {
  const { error } = await db
    .from("pending_actions")
    .update({ status: "CONFIRMED", decided_at: new Date().toISOString() })
    .eq("id", proposalId)
    .eq("status", "PENDING");
  if (error) {
    console.error("[execute] marking proposal CONFIRMED failed:", describeError(error));
  }
}

/* ── the executor ──────────────────────────────────────────────────────────── */

export interface ExecuteArgs {
  proposalId: string;
  /** Caller's profile id — proposals are strictly per-patient. */
  patientId: string;
  clinicNow?: string;
}

export type ExecuteResult =
  | { ok: true; action: ProposalAction; appointment: AppointmentDTO }
  | ExecuteFailure;

/**
 * Re-validate and execute a PENDING proposal. Idempotent-ish: a proposal that
 * is no longer PENDING returns 409 and never mutates anything.
 */
export async function executeProposal(
  db: SupabaseClient,
  args: ExecuteArgs
): Promise<ExecuteResult> {
  const clinicNow = args.clinicNow ?? getClinicNow();

  const { data: proposalData, error: proposalError } = await db
    .from("pending_actions")
    .select("id, patient_id, action, payload, status")
    .eq("id", args.proposalId)
    .eq("patient_id", args.patientId)
    .maybeSingle();

  if (proposalError) return dbFailure(proposalError, "load proposal");
  if (!proposalData) {
    return notFound(
      "PROPOSAL_NOT_FOUND",
      "This confirmation is no longer available. Please ask the assistant again."
    );
  }

  const proposal = proposalData as unknown as ProposalRow;
  if (proposal.status !== "PENDING") {
    return {
      ok: false,
      status: 409,
      code: "PROPOSAL_NOT_PENDING",
      message:
        proposal.status === "CONFIRMED"
          ? "This request was already confirmed."
          : "This request was already cancelled.",
    };
  }

  const parsed = parseProposalPayload(proposal.action, proposal.payload);
  if (!parsed.ok) {
    return { ok: false, status: 422, code: "VALIDATION", message: parsed.message };
  }

  if (proposal.action === "BOOK") {
    return executeBook(db, args, parsed.payload as BookPayload, clinicNow, proposal.id);
  }
  if (proposal.action === "RESCHEDULE") {
    return executeReschedule(
      db,
      args,
      parsed.payload as ReschedulePayload,
      clinicNow,
      proposal.id
    );
  }
  return executeCancel(db, args, parsed.payload as CancelPayload, proposal.id);
}

async function resolveDoctor(
  db: SupabaseClient,
  payload: { doctorSlug?: string; doctorId?: string }
): Promise<{ doctor: Doctor | null; error: unknown }> {
  if (payload.doctorSlug) {
    const found = await findDoctorBySlug(db, payload.doctorSlug);
    return { doctor: found.doctor, error: found.error };
  }
  if (payload.doctorId) {
    const { data, error } = await db
      .from("doctors")
      .select("id, slug, name, specialty, working_days, start_time, end_time, display_order")
      .eq("id", payload.doctorId)
      .maybeSingle();
    if (error) return { doctor: null, error };
    if (!data) return { doctor: null, error: null };
    const row = data as unknown as DoctorRow;
    return { doctor: toDoctor(row), error: null };
  }
  return { doctor: null, error: null };
}

async function executeBook(
  db: SupabaseClient,
  args: ExecuteArgs,
  payload: BookPayload,
  clinicNow: string,
  proposalId: string
): Promise<ExecuteResult> {
  const { doctor, error: doctorError } = await resolveDoctor(db, payload);
  if (doctorError) return dbFailure(doctorError, "load doctor for booking");
  if (!doctor) {
    return notFound(
      "DOCTOR_NOT_FOUND",
      "That doctor is no longer available at the clinic. Please ask again."
    );
  }

  const startAt = normalizeIso(payload.startAt);
  if (!startAt) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION",
      message: "That date and time could not be understood. Please ask again.",
    };
  }

  const date = isoDate(startAt);
  const { booked, error: bookedError } = await loadBookedStarts(
    db,
    doctor.id,
    date,
    21
  );
  if (bookedError) return dbFailure(bookedError, "load booked slots");

  const validation = validateStart(doctor, startAt, { clinicNow, bookedSet: booked });
  if (!validation.ok) {
    return failureFromSlotValidation(doctor, validation, booked, {
      fromDate: date,
      clinicNow,
    });
  }

  const { data: inserted, error: insertError } = await db
    .from("appointments")
    .insert({
      patient_id: args.patientId,
      doctor_id: doctor.id,
      start_at: validation.startAt,
      status: "BOOKED",
      reason: payload.reason,
    })
    .select("id")
    .maybeSingle();

  if (insertError) {
    if (isUniqueViolation(insertError)) {
      const fresh = await loadBookedStarts(db, doctor.id, date, 21);
      return failureFromSlotValidation(
        doctor,
        {
          ok: false,
          code: "SLOT_TAKEN",
          message: "That slot is already booked.",
        },
        fresh.booked,
        { fromDate: date, clinicNow }
      );
    }
    return dbFailure(insertError, "insert appointment");
  }

  const appointmentId = (inserted as { id?: string } | null)?.id ?? "";
  if (!appointmentId) return dbFailure(null, "insert appointment (no id returned)");

  await writeChangeLog(db, {
    appointmentId,
    action: "CREATE",
    oldStart: null,
    newStart: validation.startAt,
    byUserId: args.patientId,
    note: payload.reason,
  });
  await markProposalConfirmed(db, proposalId);

  const loaded = await loadAppointmentById(db, appointmentId);
  if (!loaded.row || loaded.error) return dbFailure(loaded.error, "reload appointment");
  return {
    ok: true,
    action: "BOOK",
    appointment: toAppointmentDTO(loaded.row as unknown as AppointmentRow),
  };
}

async function executeReschedule(
  db: SupabaseClient,
  args: ExecuteArgs,
  payload: ReschedulePayload,
  clinicNow: string,
  proposalId: string
): Promise<ExecuteResult> {
  const { row, error } = await loadAppointment(db, payload.appointmentId, args.patientId);
  if (error) return dbFailure(error, "load appointment for reschedule");
  if (!row) {
    return notFound(
      "APPOINTMENT_NOT_FOUND",
      "I could not find that appointment on your account. Please ask again."
    );
  }
  if (row.status !== "BOOKED") {
    return {
      ok: false,
      status: 409,
      code: "APPOINTMENT_NOT_BOOKED",
      message: "That appointment was already cancelled, so it cannot be moved.",
    };
  }

  const oldStart = toClinicIso(row.start_at);
  const newStart = normalizeIso(payload.newStart);
  if (!newStart) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION",
      message: "The new date and time could not be understood. Please ask again.",
    };
  }

  const embedded = Array.isArray(row.doctor) ? row.doctor[0] : row.doctor;
  const doctorRef = payload.doctorSlug ?? embedded?.slug;
  const { doctor, error: doctorError } = await resolveDoctor(db, {
    doctorSlug: doctorRef,
    doctorId: payload.doctorId ?? row.doctor_id,
  });
  if (doctorError) return dbFailure(doctorError, "load doctor for reschedule");
  if (!doctor) {
    return notFound(
      "DOCTOR_NOT_FOUND",
      "That doctor is no longer available at the clinic. Please ask again."
    );
  }

  const date = isoDate(newStart);
  const { booked, error: bookedError } = await loadBookedStarts(db, doctor.id, date, 21);
  if (bookedError) return dbFailure(bookedError, "load booked slots");

  if (newStart === oldStart) {
    const failure = failureFromSlotValidation(
      doctor,
      {
        ok: false,
        code: "SLOT_TAKEN",
        message: "That is the same time as the current appointment.",
      },
      booked,
      { fromDate: date, clinicNow }
    );
    return { ...failure, code: "SAME_SLOT", message: "That is the same time as your current appointment. Would you like a different time instead?" };
  }

  const validation = validateStart(doctor, newStart, {
    clinicNow,
    bookedSet: booked,
  });
  if (!validation.ok) {
    return failureFromSlotValidation(doctor, validation, booked, {
      fromDate: date,
      clinicNow,
    });
  }

  const { error: updateError } = await db
    .from("appointments")
    .update({ start_at: validation.startAt, updated_at: new Date().toISOString() })
    .eq("id", payload.appointmentId)
    .eq("patient_id", args.patientId)
    .eq("status", "BOOKED");

  if (updateError) {
    if (isUniqueViolation(updateError)) {
      const fresh = await loadBookedStarts(db, doctor.id, date, 21);
      return failureFromSlotValidation(
        doctor,
        { ok: false, code: "SLOT_TAKEN", message: "That slot is already booked." },
        fresh.booked,
        { fromDate: date, clinicNow }
      );
    }
    return dbFailure(updateError, "reschedule appointment");
  }

  await writeChangeLog(db, {
    appointmentId: payload.appointmentId,
    action: "RESCHEDULE",
    oldStart,
    newStart: validation.startAt,
    byUserId: args.patientId,
  });
  await markProposalConfirmed(db, proposalId);

  const loaded = await loadAppointmentById(db, payload.appointmentId);
  if (!loaded.row || loaded.error) return dbFailure(loaded.error, "reload appointment");
  return {
    ok: true,
    action: "RESCHEDULE",
    appointment: toAppointmentDTO(loaded.row as unknown as AppointmentRow),
  };
}

async function executeCancel(
  db: SupabaseClient,
  args: ExecuteArgs,
  payload: CancelPayload,
  proposalId: string
): Promise<ExecuteResult> {
  const { row, error } = await loadAppointment(db, payload.appointmentId, args.patientId);
  if (error) return dbFailure(error, "load appointment for cancel");
  if (!row) {
    return notFound(
      "APPOINTMENT_NOT_FOUND",
      "I could not find that appointment on your account. Please ask again."
    );
  }
  if (row.status !== "BOOKED") {
    return {
      ok: false,
      status: 409,
      code: "APPOINTMENT_NOT_BOOKED",
      message: "That appointment is already cancelled.",
    };
  }

  const oldStart = toClinicIso(row.start_at);

  const { error: updateError } = await db
    .from("appointments")
    .update({ status: "CANCELLED", updated_at: new Date().toISOString() })
    .eq("id", payload.appointmentId)
    .eq("patient_id", args.patientId)
    .eq("status", "BOOKED");
  if (updateError) return dbFailure(updateError, "cancel appointment");

  await writeChangeLog(db, {
    appointmentId: payload.appointmentId,
    action: "CANCEL",
    oldStart,
    newStart: null,
    byUserId: args.patientId,
  });
  await markProposalConfirmed(db, proposalId);

  const loaded = await loadAppointmentById(db, payload.appointmentId);
  if (!loaded.row || loaded.error) return dbFailure(loaded.error, "reload appointment");
  return {
    ok: true,
    action: "CANCEL",
    appointment: toAppointmentDTO(loaded.row as unknown as AppointmentRow),
  };
}

/* ── proposal cancellation (no appointment data changes) ───────────────────── */

export type CancelProposalResult = { ok: true } | ExecuteFailure;

/**
 * POST /api/proposals/:id/cancel — marks the proposal CANCELLED only.
 * Never touches appointments or change_logs.
 */
export async function cancelProposal(
  db: SupabaseClient,
  args: { proposalId: string; patientId: string }
): Promise<CancelProposalResult> {
  const { data, error } = await db
    .from("pending_actions")
    .select("id, status")
    .eq("id", args.proposalId)
    .eq("patient_id", args.patientId)
    .maybeSingle();

  if (error) return dbFailure(error, "load proposal for cancel");
  if (!data) {
    return notFound(
      "PROPOSAL_NOT_FOUND",
      "This confirmation is no longer available."
    );
  }
  const status = (data as { status: string }).status;
  if (status !== "PENDING") {
    return {
      ok: false,
      status: 409,
      code: "PROPOSAL_NOT_PENDING",
      message:
        status === "CONFIRMED"
          ? "That request was already confirmed, so it cannot be cancelled."
          : "That request was already cancelled.",
    };
  }

  const { error: updateError } = await db
    .from("pending_actions")
    .update({ status: "CANCELLED", decided_at: new Date().toISOString() })
    .eq("id", args.proposalId)
    .eq("patient_id", args.patientId)
    .eq("status", "PENDING");
  if (updateError) return dbFailure(updateError, "cancel proposal");

  return { ok: true };
}

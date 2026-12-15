import { describe, it, expect } from "vitest";
import type { Doctor } from "@/lib/types";
import {
  cancelProposal,
  failureFromSlotValidation,
  parseProposalPayload,
} from "@/lib/booking/execute";

const NOW = "2026-12-15T09:00:00+05:00"; // Tue 15 Dec 2026, 09:00 clinic time

const nadia: Doctor = {
  id: "d1",
  slug: "nadia",
  name: "Dr. Nadia Rehman",
  specialty: "General Physician",
  workingDays: [1, 2, 3, 4, 5],
  startTime: "10:00",
  endTime: "13:00",
  displayOrder: 1,
};

const APPOINTMENT_ID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";

describe("parseProposalPayload", () => {
  it("accepts a well-formed BOOK payload", () => {
    const parsed = parseProposalPayload("BOOK", {
      doctorSlug: "nadia",
      doctorId: "d1",
      doctorName: "Dr. Nadia Rehman",
      startAt: "2026-12-18T11:00:00+05:00",
      reason: "Fever",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload).toMatchObject({
        doctorSlug: "nadia",
        startAt: "2026-12-18T11:00:00+05:00",
        reason: "Fever",
      });
    }
  });

  it("accepts snake_case payload keys (defensive)", () => {
    const parsed = parseProposalPayload("BOOK", {
      doctor_slug: "kashif",
      start_at: "2026-12-16T16:00:00+05:00",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect((parsed.payload as { doctorSlug: string }).doctorSlug).toBe("kashif");
    }
  });

  it("rejects BOOK payloads without a doctor, time or valid time", () => {
    expect(parseProposalPayload("BOOK", null).ok).toBe(false);
    expect(parseProposalPayload("BOOK", []).ok).toBe(false);
    expect(parseProposalPayload("BOOK", { startAt: "2026-12-18T11:00:00+05:00" }).ok).toBe(false);
    expect(parseProposalPayload("BOOK", { doctorSlug: "nadia" }).ok).toBe(false);
    expect(
      parseProposalPayload("BOOK", { doctorSlug: "nadia", startAt: "Friday" }).ok
    ).toBe(false);
  });

  it("validates RESCHEDULE payloads", () => {
    const ok = parseProposalPayload("RESCHEDULE", {
      appointmentId: APPOINTMENT_ID,
      oldStart: "2026-12-17T11:00:00+05:00",
      newStart: "2026-12-18T11:00:00+05:00",
    });
    expect(ok.ok).toBe(true);
    expect(parseProposalPayload("RESCHEDULE", { newStart: "2026-12-18T11:00:00+05:00" }).ok).toBe(
      false
    );
    expect(
      parseProposalPayload("RESCHEDULE", {
        appointmentId: "not-a-uuid",
        newStart: "2026-12-18T11:00:00+05:00",
      }).ok
    ).toBe(false);
    expect(parseProposalPayload("RESCHEDULE", { appointmentId: APPOINTMENT_ID }).ok).toBe(
      false
    );
  });

  it("validates CANCEL payloads", () => {
    const ok = parseProposalPayload("CANCEL", {
      appointmentId: APPOINTMENT_ID,
      oldStart: "2026-12-17T11:00:00+05:00",
      doctorName: "Dr. Nadia Rehman",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect((ok.payload as { appointmentId: string }).appointmentId).toBe(APPOINTMENT_ID);
    }
    expect(parseProposalPayload("CANCEL", { appointmentId: 42 }).ok).toBe(false);
  });
});

describe("failureFromSlotValidation (409 + real alternatives)", () => {
  const booked = new Set<string>(["2026-12-18T10:00:00+05:00", "2026-12-18T10:30:00+05:00"]);

  it("maps a taken slot to 409 with alternatives from the DB slots", () => {
    const failure = failureFromSlotValidation(
      nadia,
      { ok: false, code: "SLOT_TAKEN", message: "That slot is already booked." },
      booked,
      { fromDate: "2026-12-18", clinicNow: NOW }
    );
    expect(failure.ok).toBe(false);
    expect(failure.status).toBe(409);
    expect(failure.code).toBe("SLOT_TAKEN");
    expect(failure.message).toContain("taken");
    expect(failure.alternatives?.length).toBe(3);
    // 10:00 and 10:30 are booked, so the first offer is 11:00
    expect(failure.alternatives?.[0].startAt).toBe("2026-12-18T11:00:00+05:00");
    expect(failure.alternatives?.[0].doctorSlug).toBe("nadia");
    expect(failure.alternatives?.[0].label).toBe("Fri 18 Dec 2026, 11:00");
  });

  it("maps closed days / off days / hours to 409 with alternatives", () => {
    const closed = failureFromSlotValidation(
      nadia,
      { ok: false, code: "CLINIC_CLOSED", message: "closed" },
      new Set(),
      { fromDate: "2026-12-19", clinicNow: NOW } // Saturday
    );
    expect(closed.status).toBe(409);
    expect(closed.code).toBe("CLINIC_CLOSED");
    expect(closed.message).toContain("closed");
    // next bookable day after Saturday is Monday 21 December
    expect(closed.alternatives?.[0].startAt).toBe("2026-12-21T10:00:00+05:00");

    const off = failureFromSlotValidation(
      nadia,
      { ok: false, code: "DOCTOR_NOT_WORKING", message: "off" },
      new Set(),
      { fromDate: "2026-12-19", clinicNow: NOW }
    );
    expect(off.code).toBe("DOCTOR_NOT_WORKING");
    expect(off.message).toContain("Dr. Nadia Rehman");

    const hours = failureFromSlotValidation(
      nadia,
      { ok: false, code: "OUTSIDE_HOURS", message: "hours" },
      new Set(),
      { fromDate: "2026-12-18", clinicNow: NOW }
    );
    expect(hours.code).toBe("OUTSIDE_HOURS");
    expect(hours.message).toContain("10:00–13:00");

    const past = failureFromSlotValidation(
      nadia,
      { ok: false, code: "SLOT_IN_PAST", message: "past" },
      new Set(),
      { fromDate: "2026-12-14", clinicNow: NOW }
    );
    expect(past.code).toBe("SLOT_IN_PAST");
    expect(past.message).toContain("past");
  });

  it("maps unparseable datetimes to 422 VALIDATION", () => {
    const failure = failureFromSlotValidation(
      nadia,
      { ok: false, code: "BAD_SLOT_ALIGNMENT", message: "bad" },
      new Set(),
      { fromDate: "2026-12-18", clinicNow: NOW }
    );
    expect(failure.status).toBe(422);
    expect(failure.code).toBe("VALIDATION");
  });

  it("explains when no alternatives exist inside the horizon", () => {
    const failure = failureFromSlotValidation(
      nadia,
      { ok: false, code: "SLOT_TAKEN", message: "taken" },
      new Set(),
      // clinic clock far beyond the 21-day horizon → every candidate is past
      { fromDate: "2026-12-18", clinicNow: "2027-06-01T09:00:00+05:00" }
    );
    expect(failure.alternatives).toBeUndefined();
    expect(failure.message).toContain("three weeks");
  });
});

describe("cancelProposal (no appointment data changes)", () => {
  it("returns 404 for an unknown proposal", async () => {
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof cancelProposal>[0];

    const result = await cancelProposal(db, {
      proposalId: APPOINTMENT_ID,
      patientId: "p1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(404);
      expect(result.code).toBe("PROPOSAL_NOT_FOUND");
    }
  });

  it("returns 409 when the proposal is no longer pending", async () => {
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: APPOINTMENT_ID, status: "CONFIRMED" },
                error: null,
              }),
            }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof cancelProposal>[0];

    const result = await cancelProposal(db, {
      proposalId: APPOINTMENT_ID,
      patientId: "p1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.code).toBe("PROPOSAL_NOT_PENDING");
    }
  });
});

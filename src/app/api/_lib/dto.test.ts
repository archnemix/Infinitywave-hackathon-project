import { describe, it, expect } from "vitest";
import {
  isDateString,
  isUuid,
  latestChangeByAppointment,
  one,
  toAppointmentDTO,
  toChangeSummary,
  toChatMessageDTO,
  toClinicIso,
  toDoctor,
  toDoctorDTO,
  toHhMm,
  type AppointmentRow,
  type ChangeLogRow,
  type DoctorRow,
} from "@/app/api/_lib/dto";
import { dayBounds } from "@/app/api/_lib/db";
import { formatDateTimeShort } from "@/lib/clinic";

const NADIA_ROW: DoctorRow = {
  id: "d1",
  slug: "nadia",
  name: "Dr. Nadia Rehman",
  specialty: "General Physician",
  working_days: [5, 1, 3, 2, 4],
  start_time: "10:00:00",
  end_time: "13:00:00",
  display_order: 1,
};

describe("clinic time conversion", () => {
  it("maps PostgREST UTC timestamps to +05:00 clinic ISO", () => {
    expect(toClinicIso("2026-12-17T06:00:00+00:00")).toBe(
      "2026-12-17T11:00:00+05:00"
    );
    expect(toClinicIso("2026-12-15T19:00:00+00:00")).toBe(
      "2026-12-16T00:00:00+05:00"
    );
    expect(toClinicIso("2026-12-18T11:00:00+05:00")).toBe(
      "2026-12-18T11:00:00+05:00"
    );
  });

  it("never throws on junk", () => {
    expect(toClinicIso("")).toBe("");
    expect(toClinicIso("not-a-date")).toBe("not-a-date");
  });

  it("builds half-open day bounds in clinic time", () => {
    expect(dayBounds("2026-12-18")).toEqual({
      start: "2026-12-18T00:00:00+05:00",
      end: "2026-12-19T00:00:00+05:00",
    });
    expect(dayBounds("2026-12-31").end).toBe("2027-01-01T00:00:00+05:00");
  });
});

describe("row → wire mapping", () => {
  it("maps doctor rows (time truncation, sorted working days)", () => {
    const doctor = toDoctor(NADIA_ROW);
    expect(doctor.workingDays).toEqual([1, 2, 3, 4, 5]);
    expect(doctor.startTime).toBe("10:00");
    expect(doctor.endTime).toBe("13:00");
    expect(toHhMm("15:30:00")).toBe("15:30");

    const dto = toDoctorDTO(NADIA_ROW);
    expect(dto).toEqual({
      id: "d1",
      slug: "nadia",
      name: "Dr. Nadia Rehman",
      specialty: "General Physician",
      workingDays: [1, 2, 3, 4, 5],
      startTime: "10:00",
      endTime: "13:00",
    });
  });

  it("maps appointment rows with doctor, patient and last change", () => {
    const row: AppointmentRow = {
      id: "a1",
      patient_id: "p1",
      doctor_id: "d1",
      start_at: "2026-12-17T06:00:00+00:00",
      status: "BOOKED",
      reason: null,
      doctor: NADIA_ROW,
      patient: { id: "p1", display_name: "Bilal Hassan", email: "bilal@shifacare.example" },
    };
    const dto = toAppointmentDTO(row, { lastChange: "Booked Thu 17 Dec 2026, 11:00 by patient" });
    expect(dto.startAt).toBe("2026-12-17T11:00:00+05:00");
    expect(dto.doctor).toEqual({
      id: "d1",
      slug: "nadia",
      name: "Dr. Nadia Rehman",
      specialty: "General Physician",
    });
    expect(dto.patient).toEqual({
      id: "p1",
      fullName: "Bilal Hassan",
      email: "bilal@shifacare.example",
    });
    expect(dto.lastChange).toBe("Booked Thu 17 Dec 2026, 11:00 by patient");
    expect(dto.reason).toBeNull();
  });

  it("handles array-shaped embeds and missing embeds", () => {
    const row: AppointmentRow = {
      id: "a2",
      patient_id: "p1",
      doctor_id: "d1",
      start_at: "2026-12-16T11:00:00+00:00",
      status: "CANCELLED",
      reason: "unwell",
      doctor: [NADIA_ROW],
      patient: [],
    };
    const dto = toAppointmentDTO(row, { lastChange: null });
    expect(dto.doctor.name).toBe("Dr. Nadia Rehman");
    expect(dto.patient).toBeUndefined();
    expect(dto.lastChange).toBeNull();
    expect(dto.status).toBe("CANCELLED");

    const bare = toAppointmentDTO({
      id: "a3",
      patient_id: "p1",
      doctor_id: "dz",
      start_at: "2026-12-16T11:00:00+00:00",
      status: "BOOKED",
      reason: null,
    });
    expect(bare.doctor.name).toBe("Unknown doctor");
    expect("lastChange" in bare).toBe(false);
    expect(one([NADIA_ROW])).toBe(NADIA_ROW);
    expect(one([])).toBeNull();
  });

  it("maps chat messages", () => {
    expect(
      toChatMessageDTO({
        id: "m1",
        role: "user",
        content: "hi",
        created_at: "2026-12-15T04:00:00+00:00",
      })
    ).toEqual({
      id: "m1",
      role: "user",
      content: "hi",
      createdAt: "2026-12-15T04:00:00+00:00",
    });
  });
});

describe("change log summaries", () => {
  const logs: ChangeLogRow[] = [
    {
      appointment_id: "a1",
      action: "CREATE",
      old_start: null,
      new_start: "2026-12-17T06:00:00+00:00",
      by_role: "patient",
      created_at: "2026-12-15T04:00:00+00:00",
    },
    {
      appointment_id: "a1",
      action: "RESCHEDULE",
      old_start: "2026-12-17T06:00:00+00:00",
      new_start: "2026-12-18T06:00:00+00:00",
      by_role: "patient",
      created_at: "2026-12-15T05:00:00+00:00",
    },
    {
      appointment_id: "a2",
      action: "CANCEL",
      old_start: "2026-12-16T11:00:00+00:00",
      new_start: null,
      by_role: "reception",
      created_at: "2026-12-15T06:00:00+00:00",
    },
  ];

  it("formats each action with clinic-local times", () => {
    expect(toChangeSummary(logs[0], formatDateTimeShort)).toBe(
      "Booked Thu 17 Dec 2026, 11:00 by patient"
    );
    expect(toChangeSummary(logs[1], formatDateTimeShort)).toBe(
      "Moved Thu 17 Dec 2026, 11:00 → Fri 18 Dec 2026, 11:00 by patient"
    );
    expect(toChangeSummary(logs[2], formatDateTimeShort)).toBe(
      "Cancelled Wed 16 Dec 2026, 16:00 by reception"
    );
  });

  it("keeps only the latest change per appointment", () => {
    const map = latestChangeByAppointment(logs, formatDateTimeShort);
    expect(map.get("a1")).toBe(
      "Moved Thu 17 Dec 2026, 11:00 → Fri 18 Dec 2026, 11:00 by patient"
    );
    expect(map.get("a2")).toBe("Cancelled Wed 16 Dec 2026, 16:00 by reception");
    expect(map.size).toBe(2);
  });
});

describe("input validation helpers", () => {
  it("accepts only real calendar dates", () => {
    expect(isDateString("2026-12-18")).toBe(true);
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("2026-13-01")).toBe(false);
    expect(isDateString("18-12-2026")).toBe(false);
    expect(isDateString("2026-12-18T00:00:00Z")).toBe(false);
    expect(isDateString(42)).toBe(false);
  });

  it("accepts only UUIDs", () => {
    expect(isUuid("3f2504e0-4f89-11d3-9a0c-0305e82c3301")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});

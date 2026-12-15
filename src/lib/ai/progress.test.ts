import { describe, it, expect } from "vitest";
import type { Doctor } from "@/lib/types";
import {
  dateTimeWithoutYear,
  dateWithoutYear,
  progressTextFor,
  shortDoctorName,
} from "@/lib/ai/progress";

const DOCTORS: Doctor[] = [
  {
    id: "d1",
    slug: "nadia",
    name: "Dr. Nadia Rehman",
    specialty: "General Physician",
    workingDays: [1, 2, 3, 4, 5],
    startTime: "10:00",
    endTime: "13:00",
    displayOrder: 1,
  },
  {
    id: "d2",
    slug: "kashif",
    name: "Dr. Kashif Mir",
    specialty: "Dentist",
    workingDays: [1, 3, 5],
    startTime: "15:00",
    endTime: "18:00",
    displayOrder: 2,
  },
];

describe("progress text (§8 deterministic, server-side)", () => {
  it("matches the contract example exactly", () => {
    expect(
      progressTextFor(
        "get_available_slots",
        { doctor_slug: "nadia", date: "2026-12-18" },
        DOCTORS
      )
    ).toBe("Checking Dr. Nadia's availability on Friday 18 December…");
  });

  it("accepts camelCase arguments as well", () => {
    expect(
      progressTextFor(
        "get_available_slots",
        { doctorSlug: "kashif", date: "2026-12-16" },
        DOCTORS
      )
    ).toBe("Checking Dr. Kashif's availability on Wednesday 16 December…");
  });

  it("describes proposal steps with doctor and full-ish time", () => {
    expect(
      progressTextFor(
        "propose_booking",
        { doctor_slug: "nadia", start_at: "2026-12-18T11:00:00+05:00" },
        DOCTORS
      )
    ).toBe("Preparing a booking with Dr. Nadia for Friday 18 December at 11:00…");

    expect(
      progressTextFor(
        "propose_reschedule",
        { appointment_id: "a", new_start_at: "2026-12-18T11:00:00+05:00" },
        DOCTORS
      )
    ).toBe("Preparing to move your appointment to Friday 18 December at 11:00…");

    expect(progressTextFor("propose_cancel", { appointment_id: "a" }, DOCTORS)).toBe(
      "Preparing to cancel your appointment…"
    );
  });

  it("covers read tools and unknown tools", () => {
    expect(progressTextFor("list_doctors", {}, DOCTORS)).toBe(
      "Looking up the clinic's doctors…"
    );
    expect(progressTextFor("get_my_appointments", {}, DOCTORS)).toBe(
      "Looking up your appointments…"
    );
    expect(progressTextFor("something_else", {}, DOCTORS)).toBe("Working on that…");
  });

  it("never throws on malformed arguments", () => {
    expect(progressTextFor("get_available_slots", null, DOCTORS)).toBe(
      "Checking availability on that day…"
    );
    expect(progressTextFor("get_available_slots", { date: "not-a-date" }, DOCTORS)).toBe(
      "Checking availability on that day…"
    );
    expect(
      progressTextFor("propose_booking", { doctor_slug: "zzz", start_at: 42 }, DOCTORS)
    ).toBe("Preparing a booking with the zzz for that time…");
  });

  it("shortens doctor names and drops years for progress lines", () => {
    expect(shortDoctorName("Dr. Nadia Rehman")).toBe("Dr. Nadia");
    expect(shortDoctorName("")).toBe("the doctor");
    expect(dateWithoutYear("2026-12-18")).toBe("Friday 18 December");
    expect(dateTimeWithoutYear("2026-12-18T11:00:00+05:00")).toBe(
      "Friday 18 December at 11:00"
    );
  });
});

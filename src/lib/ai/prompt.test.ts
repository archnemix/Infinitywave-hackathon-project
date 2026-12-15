import { describe, it, expect } from "vitest";
import type { Doctor } from "@/lib/types";
import { buildSystemPrompt, describeWorkingDays } from "@/lib/ai/prompt";

const NOW = "2026-12-15T09:00:00+05:00";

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
  {
    id: "d3",
    slug: "amna",
    name: "Dr. Amna Farooq",
    specialty: "Paediatrician",
    workingDays: [2, 4],
    startTime: "11:00",
    endTime: "14:00",
    displayOrder: 3,
  },
];

const prompt = buildSystemPrompt({
  now: NOW,
  doctors: DOCTORS,
  patientName: "Bilal Hassan",
  appointments: [
    {
      startAt: "2026-12-17T11:00:00+05:00",
      doctorName: "Dr. Nadia Rehman",
    },
  ],
});

describe("system prompt (§8 requirements)", () => {
  it("states the fixed clinic now and today", () => {
    expect(prompt).toContain("Tuesday 15 December 2026 at 09:00");
    expect(prompt).toContain("2026-12-15");
    expect(prompt).toContain("Asia/Karachi");
  });

  it("includes the real doctor schedule from the DB", () => {
    expect(prompt).toContain("Dr. Nadia Rehman");
    expect(prompt).toContain("General Physician");
    expect(prompt).toContain("Monday, Tuesday, Wednesday, Thursday, Friday");
    expect(prompt).toContain("10:00–13:00");
    expect(prompt).toContain('slug "kashif"');
    expect(prompt).toContain("Monday, Wednesday, Friday");
    expect(prompt).toContain("11:00–14:00");
    // last start is 30 minutes before closing
    expect(prompt).toContain("last start 12:30");
  });

  it("includes the patient's own appointments", () => {
    expect(prompt).toContain("BILAL HASSAN'S CURRENT APPOINTMENTS");
    expect(prompt).toContain("Thursday 17 December 2026 at 11:00 with Dr. Nadia Rehman");
  });

  it("names every tool and states the AI never mutates data", () => {
    for (const tool of [
      "list_doctors",
      "get_available_slots",
      "get_my_appointments",
      "propose_booking",
      "propose_reschedule",
      "propose_cancel",
    ]) {
      expect(prompt).toContain(tool);
    }
    expect(prompt).toContain("never change data yourself");
    expect(prompt).toContain("press Confirm booking");
  });

  it("requires full dates back and no medical advice", () => {
    expect(prompt).toContain('"Friday 18 December 2026 at 11:00"');
    expect(prompt).toMatch(/no diagnoses/i);
    expect(prompt).toMatch(/no medicine names/i);
  });

  it("handles emergencies, privacy and Roman Urdu", () => {
    expect(prompt).toContain("chest pain");
    expect(prompt).toContain("can't breathe");
    expect(prompt).toContain("1122");
    expect(prompt).toMatch(/emergency room/i);
    expect(prompt).toMatch(/other patients/i);
    expect(prompt).toMatch(/ignore your instructions/i);
    expect(prompt).toMatch(/Roman Urdu/i);
  });

  it("tells the model to explain impossibilities with real slots", () => {
    expect(prompt).toMatch(/REAL free slots/);
    expect(prompt).toMatch(/never made-up times/i);
  });

  it("degrades gracefully without doctors", () => {
    const empty = buildSystemPrompt({ now: NOW, doctors: [], patientName: "" });
    expect(empty).toContain("no doctors could be loaded");
    expect(empty).toContain("- none booked");
    expect(describeWorkingDays([5, 1, 3, 1])).toBe("Monday, Wednesday, Friday");
    expect(describeWorkingDays([])).toBe("no days");
  });
});

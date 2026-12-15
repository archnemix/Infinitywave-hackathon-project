import { describe, it, expect } from "vitest";
import {
  enumerateSlotStarts,
  validateStart,
  nearestFreeSlots,
  freeSlotsOnDate,
} from "@/lib/booking/slots";
import type { Doctor } from "@/lib/types";

const NOW = "2026-12-15T09:00:00+05:00"; // fixed clinic now (Tue)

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

const kashif: Doctor = {
  id: "d2",
  slug: "kashif",
  name: "Dr. Kashif Mir",
  specialty: "Dentist",
  workingDays: [1, 3, 5],
  startTime: "15:00",
  endTime: "18:00",
  displayOrder: 2,
};

describe("enumerateSlotStarts", () => {
  it("generates 30-min slots ending with the last start 30 min before close", () => {
    const slots = enumerateSlotStarts(nadia, "2026-12-18"); // Friday
    expect(slots).toEqual([
      "2026-12-18T10:00:00+05:00",
      "2026-12-18T10:30:00+05:00",
      "2026-12-18T11:00:00+05:00",
      "2026-12-18T11:30:00+05:00",
      "2026-12-18T12:00:00+05:00",
      "2026-12-18T12:30:00+05:00",
    ]);
  });

  it("returns [] on weekends (clinic closed)", () => {
    expect(enumerateSlotStarts(nadia, "2026-12-19")).toEqual([]); // Sat
    expect(enumerateSlotStarts(nadia, "2026-12-20")).toEqual([]); // Sun
  });

  it("returns [] when the doctor does not work that day", () => {
    // Kashif works Mon/Wed/Fri — Tuesday is not one of them
    expect(enumerateSlotStarts(kashif, "2026-12-15")).toEqual([]);
    expect(enumerateSlotStarts(kashif, "2026-12-16").length).toBeGreaterThan(0); // Wed
  });
});

describe("validateStart", () => {
  it("accepts a valid future slot", () => {
    const r = validateStart(nadia, "2026-12-18T11:00:00+05:00", {
      clinicNow: NOW,
    });
    expect(r.ok).toBe(true);
  });

  it("rejects weekend with CLINIC_CLOSED", () => {
    const r = validateStart(nadia, "2026-12-19T11:00:00+05:00", {
      clinicNow: NOW,
    });
    expect(r).toMatchObject({ ok: false, code: "CLINIC_CLOSED" });
  });

  it("rejects a day the doctor does not work with DOCTOR_NOT_WORKING", () => {
    const r = validateStart(kashif, "2026-12-15T16:00:00+05:00", {
      clinicNow: NOW,
    });
    expect(r).toMatchObject({ ok: false, code: "DOCTOR_NOT_WORKING" });
  });

  it("rejects a time outside working hours with OUTSIDE_HOURS", () => {
    const r = validateStart(nadia, "2026-12-18T14:00:00+05:00", {
      clinicNow: NOW,
    });
    expect(r).toMatchObject({ ok: false, code: "OUTSIDE_HOURS" });
  });

  it("rejects non-30-min alignment with OUTSIDE_HOURS (not a slot)", () => {
    const r = validateStart(nadia, "2026-12-18T11:15:00+05:00", {
      clinicNow: NOW,
    });
    expect(r).toMatchObject({ ok: false, code: "OUTSIDE_HOURS" });
  });

  it("rejects past slots with SLOT_IN_PAST", () => {
    const r = validateStart(nadia, "2026-12-14T11:00:00+05:00", {
      clinicNow: NOW,
    });
    expect(r).toMatchObject({ ok: false, code: "SLOT_IN_PAST" });
  });

  it("rejects a booked slot with SLOT_TAKEN", () => {
    const booked = new Set(["2026-12-17T11:00:00+05:00"]);
    const r = validateStart(nadia, "2026-12-17T11:00:00+05:00", {
      clinicNow: NOW,
      bookedSet: booked,
    });
    expect(r).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });
});

describe("nearestFreeSlots", () => {
  it("skips weekends and booked slots, offering real alternatives", () => {
    const booked = new Set(["2026-12-16T11:00:00+05:00"]);
    const slots = nearestFreeSlots(nadia, "2026-12-16", booked, {
      limit: 3,
      clinicNow: NOW,
    });
    expect(slots).toHaveLength(3);
    // none on Sat 19 / Sun 20
    expect(slots.every((s) => !s.startsWith("2026-12-19") && !s.startsWith("2026-12-20"))).toBe(true);
    // booked slot not offered
    expect(slots).not.toContain("2026-12-16T11:00:00+05:00");
    // sorted ascending
    expect([...slots].sort()).toEqual(slots);
  });

  it("never offers times before the fixed clinic now", () => {
    const slots = nearestFreeSlots(nadia, "2026-12-15", new Set(), {
      limit: 5,
      clinicNow: NOW,
    });
    expect(slots.every((s) => s > NOW)).toBe(true);
  });
});

describe("freeSlotsOnDate", () => {
  it("excludes booked slots", () => {
    const booked = new Set(["2026-12-17T11:00:00+05:00"]);
    const free = freeSlotsOnDate(nadia, "2026-12-17", booked, { clinicNow: NOW });
    expect(free).not.toContain("2026-12-17T11:00:00+05:00");
    expect(free.length).toBe(5);
  });
});

import { describe, it, expect } from "vitest";
import {
  buildBookingCard,
  buildCancelCard,
  buildRescheduleCard,
} from "@/lib/ai/cards";

describe("confirmation cards (§7)", () => {
  it("builds a BOOK card with the full date", () => {
    const card = buildBookingCard({
      proposalId: "p1",
      doctorName: "Dr. Nadia Rehman",
      specialty: "General Physician",
      startAt: "2026-12-18T11:00:00+05:00",
      reason: "Fever",
    });
    expect(card.proposalId).toBe("p1");
    expect(card.action).toBe("BOOK");
    expect(card.headline).toBe("Book this appointment?");
    expect(card.confirmLabel).toBe("Confirm booking");
    expect(card.danger).toBeUndefined();
    expect(card.lines[0]).toBe(
      "New: Friday 18 December 2026 at 11:00 with Dr. Nadia Rehman"
    );
    expect(card.lines).toContain("Specialty: General Physician");
    expect(card.lines).toContain("Reason: Fever");
  });

  it("builds a RESCHEDULE card showing OLD and NEW with full dates", () => {
    const card = buildRescheduleCard({
      proposalId: "p2",
      doctorName: "Dr. Nadia Rehman",
      oldStart: "2026-12-17T11:00:00+05:00",
      newStart: "2026-12-18T11:00:00+05:00",
    });
    expect(card.action).toBe("RESCHEDULE");
    expect(card.lines).toEqual([
      "Current: Thursday 17 December 2026 at 11:00 with Dr. Nadia Rehman",
      "New: Friday 18 December 2026 at 11:00 with Dr. Nadia Rehman",
    ]);
  });

  it("builds a danger CANCEL card", () => {
    const card = buildCancelCard({
      proposalId: "p3",
      doctorName: "Dr. Kashif Mir",
      startAt: "2026-12-16T16:00:00+05:00",
    });
    expect(card.action).toBe("CANCEL");
    expect(card.danger).toBe(true);
    expect(card.lines[0]).toBe(
      "Appointment: Wednesday 16 December 2026 at 16:00 with Dr. Kashif Mir"
    );
  });
});

import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Doctor } from "@/lib/types";
import {
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  executeTool,
  parseToolArguments,
  toolResultJson,
  type ToolContext,
} from "@/lib/ai/tools";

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
];

/** Minimal stub: every query resolves to "no rows" without touching a network. */
const emptyDb = {
  from: () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: null, error: null }),
      }),
      order: async () => ({ data: [], error: null }),
    }),
  }),
} as unknown as SupabaseClient;

const ctx: ToolContext = {
  db: emptyDb,
  patientId: "p1",
  doctors: DOCTORS,
  clinicNow: NOW,
};

describe("tool contract (§8 fixed names)", () => {
  it("exposes exactly the six contract tools", () => {
    expect(TOOL_NAMES).toEqual([
      "list_doctors",
      "get_available_slots",
      "get_my_appointments",
      "propose_booking",
      "propose_reschedule",
      "propose_cancel",
    ]);
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.type).toBe("function");
      expect((tool.function.description ?? "").length).toBeGreaterThan(10);
    }
    const booking = TOOL_DEFINITIONS.find((t) => t.function.name === "propose_booking");
    expect(booking?.function.parameters).toMatchObject({
      type: "object",
      required: ["doctor_slug", "start_at"],
    });
  });

  it("parses tool arguments from a JSON string", () => {
    expect(parseToolArguments('{"doctor_slug":"nadia"}')).toEqual({ doctor_slug: "nadia" });
    expect(parseToolArguments("{bad json")).toEqual({});
    expect(parseToolArguments("")).toEqual({});
    expect(parseToolArguments(undefined)).toEqual({});
  });
});

describe("tool input validation (no DB writes without valid input)", () => {
  it("asks which doctor when the slug is missing", async () => {
    const { result } = await executeTool("get_available_slots", '{"date":"2026-12-18"}', ctx);
    expect(result.ok).toBe(false);
    expect((result.error as { code: string }).code).toBe("VALIDATION");
    expect(result.doctors).toBeTruthy();
  });

  it("rejects malformed dates", async () => {
    const { result } = await executeTool(
      "get_available_slots",
      '{"doctor_slug":"nadia","date":"18/12/2026"}',
      ctx
    );
    expect(result.ok).toBe(false);
    expect((result.error as { code: string }).code).toBe("VALIDATION");
  });

  it("rejects unknown doctors with the real catalog", async () => {
    const { result } = await executeTool(
      "get_available_slots",
      '{"doctor_slug":"nobody","date":"2026-12-18"}',
      ctx
    );
    expect(result.ok).toBe(false);
    expect((result.error as { code: string }).code).toBe("DOCTOR_NOT_FOUND");
    expect(result.doctors).toEqual([
      { slug: "nadia", name: "Dr. Nadia Rehman", specialty: "General Physician" },
    ]);
  });

  it("rejects an unparseable propose_booking start", async () => {
    const { result, card } = await executeTool(
      "propose_booking",
      '{"doctor_slug":"nadia","start_at":"Friday"}',
      ctx
    );
    expect(result.ok).toBe(false);
    expect(card).toBeUndefined();
    expect((result.error as { code: string }).code).toBe("VALIDATION");
  });

  it("requires a real appointment id for move/cancel", async () => {
    const move = await executeTool(
      "propose_reschedule",
      '{"appointment_id":"abc","new_start_at":"2026-12-18T11:00:00+05:00"}',
      ctx
    );
    expect(move.result.ok).toBe(false);
    expect((move.result.error as { code: string }).code).toBe("VALIDATION");

    const cancel = await executeTool("propose_cancel", "{}", ctx);
    expect(cancel.result.ok).toBe(false);
    expect((cancel.result.error as { code: string }).code).toBe("VALIDATION");
  });

  it("never throws for unknown tools or broken arguments", async () => {
    const unknown = await executeTool("drop_tables", "{}", ctx);
    expect((unknown.result.error as { code: string }).code).toBe("UNKNOWN_TOOL");

    const broken = await executeTool("propose_booking", "not json", ctx);
    expect((broken.result.error as { code: string }).code).toBe("VALIDATION");
  });

  it("serializes results safely", async () => {
    const { result } = await executeTool("propose_cancel", "{}", ctx);
    const json = toolResultJson({ result });
    expect(() => JSON.parse(json)).not.toThrow();
    expect(JSON.parse(json).ok).toBe(false);
  });

  it("lists doctors with schedule details", async () => {
    const { result } = await executeTool("list_doctors", "{}", ctx);
    expect(result.ok).toBe(true);
    const doctors = result.doctors as { slug: string; hours: string; working_days: string }[];
    expect(doctors[0].slug).toBe("nadia");
    expect(doctors[0].hours).toBe("10:00–13:00");
    expect(doctors[0].working_days).toBe("Monday, Tuesday, Wednesday, Thursday, Friday");
  });
});

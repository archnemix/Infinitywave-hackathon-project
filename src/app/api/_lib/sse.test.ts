import { describe, it, expect } from "vitest";
import { sseEvent } from "@/app/api/_lib/sse";
import { fallbackContent, MAX_TOOL_ITERATIONS } from "@/lib/ai/chat";
import { buildBookingCard } from "@/lib/ai/cards";

describe("SSE wire format (§7/§8)", () => {
  it("formats a progress event exactly as the client parser expects", () => {
    expect(sseEvent("progress", { text: "Checking Dr. Nadia's availability on Friday 18 December…" })).toBe(
      'event: progress\ndata: {"text":"Checking Dr. Nadia\'s availability on Friday 18 December…"}\n\n'
    );
  });

  it("matches the parser: event line, data line, blank line", () => {
    const raw = sseEvent("message", { content: "Done", card: null });
    const [first, second, third] = raw.split("\n");
    expect(first).toBe("event: message");
    expect(second.startsWith("data: ")).toBe(true);
    expect(JSON.parse(second.slice(6))).toEqual({ content: "Done", card: null });
    expect(third).toBe("");
    expect(raw.endsWith("\n\n")).toBe(true);
  });

  it("serializes an error event", () => {
    expect(sseEvent("error", { message: "The AI assistant is temporarily unavailable." })).toBe(
      'event: error\ndata: {"message":"The AI assistant is temporarily unavailable."}\n\n'
    );
  });

  it("keeps the tool loop capped at six iterations", () => {
    expect(MAX_TOOL_ITERATIONS).toBe(6);
  });
});

describe("fallback assistant text", () => {
  it("points at the confirmation card when one exists", () => {
    const card = buildBookingCard({
      proposalId: "p1",
      doctorName: "Dr. Nadia Rehman",
      startAt: "2026-12-18T11:00:00+05:00",
    });
    expect(fallbackContent(card)).toContain("Confirm booking");
    expect(fallbackContent({ ...card, action: "RESCHEDULE" })).toContain("Confirm move");
    expect(
      fallbackContent({ ...card, action: "CANCEL", danger: true })
    ).toContain("Cancel appointment");
  });

  it("asks the patient to repeat themselves when nothing came back", () => {
    expect(fallbackContent(null)).toMatch(/couldn't put that together/i);
  });
});

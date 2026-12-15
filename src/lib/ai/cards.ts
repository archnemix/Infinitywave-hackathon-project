/**
 * ConfirmationCard builders (agent-backend-ai). Pure functions.
 *
 * §7/§8: propose_* tools return a card describing exactly what the patient is
 * about to do, using FULL dates. Nothing mutates until the patient presses
 * Confirm, which POSTs the proposal id to /api/proposals/:id/confirm.
 */
import type { ConfirmationCard } from "@/lib/types";
import { formatDateTimeLong } from "@/lib/clinic";

export interface BookCardInput {
  proposalId: string;
  doctorName: string;
  specialty?: string | null;
  startAt: string;
  reason?: string | null;
}

export interface RescheduleCardInput {
  proposalId: string;
  doctorName: string;
  oldStart: string;
  newStart: string;
}

export interface CancelCardInput {
  proposalId: string;
  doctorName: string;
  startAt: string;
}

function withDoctor(name: string, when: string): string {
  const clean = String(name ?? "").trim();
  return clean ? `${when} with ${clean}` : when;
}

export function buildBookingCard(input: BookCardInput): ConfirmationCard {
  const lines: string[] = [
    `New: ${withDoctor(input.doctorName, formatDateTimeLong(input.startAt))}`,
  ];
  if (input.specialty) lines.push(`Specialty: ${input.specialty}`);
  if (input.reason) lines.push(`Reason: ${input.reason}`);
  return {
    proposalId: input.proposalId,
    action: "BOOK",
    headline: "Book this appointment?",
    lines,
    confirmLabel: "Confirm booking",
  };
}

export function buildRescheduleCard(input: RescheduleCardInput): ConfirmationCard {
  return {
    proposalId: input.proposalId,
    action: "RESCHEDULE",
    headline: "Move your appointment?",
    lines: [
      `Current: ${withDoctor(input.doctorName, formatDateTimeLong(input.oldStart))}`,
      `New: ${withDoctor(input.doctorName, formatDateTimeLong(input.newStart))}`,
    ],
    confirmLabel: "Confirm move",
  };
}

export function buildCancelCard(input: CancelCardInput): ConfirmationCard {
  return {
    proposalId: input.proposalId,
    action: "CANCEL",
    headline: "Cancel this appointment?",
    lines: [
      `Appointment: ${withDoctor(input.doctorName, formatDateTimeLong(input.startAt))}`,
      "Your slot will be released so someone else can book it.",
    ],
    confirmLabel: "Cancel appointment",
    danger: true,
  };
}

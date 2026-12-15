"use client";

import { formatDateShort } from "@/lib/clinic";

/**
 * "Clinic date: Tue 15 Dec 2026" — required on screen by the challenge.
 * Reads the single source of truth: NEXT_PUBLIC_CLINIC_TODAY.
 */
export function ClinicDateBadge({ className = "" }: { className?: string }) {
  const today = process.env.NEXT_PUBLIC_CLINIC_TODAY ?? "";
  let label = "";
  try {
    label = today ? formatDateShort(today) : "";
  } catch {
    label = "";
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 ${className}`}
      data-testid="clinic-date-badge"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-teal-500" aria-hidden />
      {label ? `Clinic date: ${label}` : "Clinic date"}
    </span>
  );
}

"use client";

import type { AppointmentStatus } from "@/lib/types";

const STYLES: Record<AppointmentStatus, string> = {
  BOOKED: "bg-emerald-100 text-emerald-800 ring-emerald-600/20",
  CANCELLED: "bg-slate-200 text-slate-600 ring-slate-500/20",
};

const LABELS: Record<AppointmentStatus, string> = {
  BOOKED: "BOOKED",
  CANCELLED: "CANCELLED",
};

/** Green BOOKED / grey CANCELLED pill for appointment status. */
export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STYLES[status]}`}
      data-testid="status-badge"
      data-status={status}
    >
      {LABELS[status]}
    </span>
  );
}

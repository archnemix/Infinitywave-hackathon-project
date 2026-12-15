"use client";

import { formatDateTimeShort, isoTime } from "@/lib/clinic";
import type { AppointmentDTO } from "@/lib/types";
import { StatusBadge } from "@/components/reception/StatusBadge";

const COLUMNS = ["Patient", "Doctor", "Date", "Time", "Status", "History"];

interface AppointmentsTableProps {
  appointments: AppointmentDTO[];
  loading: boolean;
}

/** Reception view of every appointment (+ its last change, when known). */
export function AppointmentsTable({
  appointments,
  loading,
}: AppointmentsTableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table
        className={`min-w-full divide-y divide-slate-200 text-sm transition-opacity ${
          loading ? "opacity-60" : ""
        }`}
        data-testid="appointments-table"
      >
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            {COLUMNS.map((col) => (
              <th key={col} scope="col" className="px-4 py-3">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {appointments.length === 0 ? (
            <tr>
              <td
                colSpan={COLUMNS.length}
                className="px-4 py-10 text-center text-slate-500"
              >
                {loading
                  ? "Loading appointments…"
                  : "No appointments match these filters."}
              </td>
            </tr>
          ) : (
            appointments.map((a) => (
              <tr
                key={a.id}
                className={a.status === "CANCELLED" ? "text-slate-500" : ""}
                data-testid="appointment-row"
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">
                    {a.patient?.fullName ?? "—"}
                  </div>
                  <div className="text-xs text-slate-500">
                    {a.patient?.email ?? ""}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{a.doctor.name}</div>
                  <div className="text-xs text-slate-500">
                    {a.doctor.specialty}
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {formatDateTimeShort(a.startAt)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                  {isoTime(a.startAt)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={a.status} />
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {a.lastChange ?? "—"}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

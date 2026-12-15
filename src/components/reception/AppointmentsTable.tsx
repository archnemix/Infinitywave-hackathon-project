"use client";

import { formatDateShort, formatDateTimeShort, isoDate, isoTime } from "@/lib/clinic";
import type { AppointmentDTO } from "@/lib/types";
import { StatusBadge } from "@/components/reception/StatusBadge";

const COLUMNS = ["Patient", "Doctor", "Date", "Time", "Status", "History"];
const SKELETON_ROWS = 5;

interface AppointmentsTableProps {
  appointments: AppointmentDTO[];
  /** True while a fetch is in flight. */
  loading: boolean;
  /** Shown when the result is empty, e.g. "No appointments for Dr. Nadia Rehman." */
  emptyMessage: string;
}

/**
 * Reception view of every appointment. Table on md+ screens, stacked cards on
 * phones. Skeleton rows on first load; dimmed (not blanked) on refetch.
 */
export function AppointmentsTable({
  appointments,
  loading,
  emptyMessage,
}: AppointmentsTableProps) {
  const initialLoad = loading && appointments.length === 0;
  const empty = !loading && appointments.length === 0;

  return (
    <div
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      aria-busy={loading}
    >
      <div
        className={`transition-opacity duration-150 ${
          loading && !initialLoad ? "opacity-60" : "opacity-100"
        }`}
      >
        {empty ? (
          <EmptyState message={emptyMessage} />
        ) : (
          <>
            {/* Desktop / tablet: full table */}
            <div className="hidden overflow-x-auto md:block">
              <table
                className="min-w-full divide-y divide-slate-200 text-sm"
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
                  {initialLoad
                    ? Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                        <SkeletonRow key={i} />
                      ))
                    : appointments.map((a) => (
                        <AppointmentRow key={a.id} appointment={a} />
                      ))}
                </tbody>
              </table>
            </div>

            {/* Phones: stacked cards */}
            <ul
              className="divide-y divide-slate-100 md:hidden"
              data-testid="appointments-cards"
            >
              {initialLoad
                ? Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                    <li key={i} className="space-y-2 px-4 py-4">
                      <SkeletonBar className="h-4 w-40" />
                      <SkeletonBar className="h-3 w-56" />
                      <SkeletonBar className="h-3 w-32" />
                    </li>
                  ))
                : appointments.map((a) => (
                    <AppointmentCard key={a.id} appointment={a} />
                  ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function AppointmentRow({ appointment: a }: { appointment: AppointmentDTO }) {
  const cancelled = a.status === "CANCELLED";
  return (
    <tr
      className={cancelled ? "bg-slate-50/60 text-slate-500" : "hover:bg-slate-50/60"}
      data-testid="appointment-row"
    >
      <td className="px-4 py-3">
        <div className={`font-medium ${cancelled ? "text-slate-600" : "text-slate-900"}`}>
          {a.patient?.fullName ?? "—"}
        </div>
        <div className="text-xs text-slate-500">{a.patient?.email ?? ""}</div>
      </td>
      <td className="px-4 py-3">
        <div className="font-medium text-slate-900">{a.doctor.name}</div>
        <div className="text-xs text-slate-500">{a.doctor.specialty}</div>
      </td>
      <td className="whitespace-nowrap px-4 py-3">{formatDateShort(isoDate(a.startAt))}</td>
      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
        {isoTime(a.startAt)}
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={a.status} />
      </td>
      <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
        {a.lastChange ? a.lastChange : <span className="text-slate-400">—</span>}
      </td>
    </tr>
  );
}

function AppointmentCard({ appointment: a }: { appointment: AppointmentDTO }) {
  const cancelled = a.status === "CANCELLED";
  return (
    <li className={`space-y-2 px-4 py-4 ${cancelled ? "bg-slate-50/60" : ""}`} data-testid="appointment-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`truncate font-medium ${cancelled ? "text-slate-600" : "text-slate-900"}`}>
            {a.patient?.fullName ?? "—"}
          </div>
          <div className="truncate text-xs text-slate-500">{a.patient?.email ?? ""}</div>
        </div>
        <StatusBadge status={a.status} />
      </div>
      <div className="text-sm text-slate-700">
        {a.doctor.name} · {a.doctor.specialty}
      </div>
      <div className="font-mono text-sm tabular-nums text-slate-900">
        {formatDateTimeShort(a.startAt)}
      </div>
      {a.lastChange && <div className="text-xs text-slate-600">{a.lastChange}</div>}
    </li>
  );
}

function SkeletonRow() {
  return (
    <tr aria-hidden>
      {COLUMNS.map((col) => (
        <td key={col} className="px-4 py-4">
          <SkeletonBar className="h-4 w-full max-w-[9rem]" />
        </td>
      ))}
    </tr>
  );
}

function SkeletonBar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-slate-200 ${className}`} />;
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center" data-testid="appointments-empty">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-5 w-5">
          <rect x="3.5" y="5" width="17" height="15" rx="2" />
          <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
        </svg>
      </span>
      <p className="text-sm font-medium text-slate-700">{message}</p>
      <p className="text-xs text-slate-500">Try a different doctor or date, or reset the demo data.</p>
    </div>
  );
}

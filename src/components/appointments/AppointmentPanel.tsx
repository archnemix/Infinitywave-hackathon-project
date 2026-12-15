"use client";

import type { AppointmentDTO } from "@/lib/types";
import { formatDateTimeShort } from "@/lib/clinic";

interface AppointmentPanelProps {
  appointments: AppointmentDTO[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function AppointmentPanel({
  appointments,
  loading,
  refreshing,
  error,
  onRefresh,
}: AppointmentPanelProps) {
  const sortedAppointments = [...appointments].sort((a, b) => {
    if (a.status !== b.status) return a.status === "BOOKED" ? -1 : 1;
    return a.startAt.localeCompare(b.startAt);
  });
  const bookedCount = appointments.filter((appointment) => appointment.status === "BOOKED").length;

  return (
    <section
      aria-labelledby="appointments-heading"
      className="flex h-full min-h-[370px] flex-col overflow-hidden rounded-[1.75rem] border border-slate-200/80 bg-white shadow-[0_18px_50px_-32px_rgba(15,23,42,0.24)]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="appointments-heading" className="text-lg font-semibold tracking-tight text-slate-900">
              My appointments
            </h2>
            {!loading && appointments.length > 0 && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                {bookedCount} booked
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">Your visits with the ShifaCare team</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh appointments"
          title="Refresh appointments"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshIcon spinning={refreshing} />
        </button>
      </header>

      <div className="flex-1 px-5 py-5 sm:px-6">
        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
            <p>{error}</p>
            <button type="button" onClick={onRefresh} className="mt-2 font-semibold underline underline-offset-2 hover:no-underline">
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-3" aria-label="Loading appointments" aria-busy="true">
            {[0, 1].map((item) => (
              <div key={item} className="animate-pulse rounded-2xl border border-slate-100 p-4">
                <div className="h-4 w-36 rounded bg-slate-100" />
                <div className="mt-3 h-3 w-48 rounded bg-slate-100" />
                <div className="mt-2 h-3 w-28 rounded bg-slate-100" />
              </div>
            ))}
            <p className="sr-only">Loading your appointments…</p>
          </div>
        ) : sortedAppointments.length === 0 ? (
          <div className="flex min-h-[250px] flex-col items-center justify-center px-3 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <CalendarIcon />
            </div>
            <p className="mt-4 max-w-[250px] text-sm font-semibold leading-6 text-slate-800">
              No appointments yet — ask the assistant to book one.
            </p>
            <p className="mt-1.5 max-w-[250px] text-xs leading-5 text-slate-500">
              Once you confirm a visit, you’ll find the date and doctor here.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {sortedAppointments.map((appointment) => (
              <li
                key={appointment.id}
                className={`rounded-2xl border p-4 transition ${
                  appointment.status === "BOOKED"
                    ? "border-emerald-100 bg-emerald-50/45"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-800 shadow-sm ring-1 ring-slate-100">
                      <StethoscopeIcon />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{appointment.doctor.name}</p>
                      <p className="mt-0.5 text-xs leading-5 text-slate-500">{appointment.doctor.specialty}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      appointment.status === "BOOKED"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {appointment.status === "BOOKED" ? "Booked" : "Cancelled"}
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-slate-200/70 pt-3 text-sm font-medium text-slate-700">
                  <CalendarIcon />
                  <time dateTime={appointment.startAt}>{formatDateTimeShort(appointment.startAt)}</time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!loading && appointments.length > 0 && (
        <footer className="border-t border-slate-100 px-5 py-3.5 text-xs leading-5 text-slate-500 sm:px-6">
          Need to make a change? Tell the assistant and confirm it here in chat.
        </footer>
      )}
    </section>
  );
}

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`h-5 w-5 ${spinning ? "animate-spin" : ""}`} aria-hidden="true">
      <path d="M20 7v5h-5M4 17v-5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5.7 9a7 7 0 0 1 11.8-2L20 9M4 15l2.5 2.1a7 7 0 0 0 11.8-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path d="M7 3.5v3m10-3v3M4.5 9h15M5 5.5h14A1.5 1.5 0 0 1 20.5 7v12A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V7A1.5 1.5 0 0 1 5 5.5Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StethoscopeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
      <path d="M6 4.5h3v5a3 3 0 0 1-6 0v-5h3Zm12 0h3v5a3 3 0 0 1-6 0v-5h3ZM6 12.5v1a4 4 0 0 0 8 0v-1m0 0a3 3 0 1 1 3 3h-1m0 0v2a3 3 0 0 0 6 0v-1" transform="translate(-2 -1)" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

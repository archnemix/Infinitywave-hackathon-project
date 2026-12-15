"use client";

import { useState } from "react";
import { getClinicToday } from "@/lib/clinic";
import type { DoctorDTO } from "@/lib/types";

const SELECT_CLASS =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-500";

/** Clinic "today" for the date picker's starting value; empty if misconfigured. */
function defaultPickDate(): string {
  try {
    return getClinicToday();
  } catch {
    return "";
  }
}

interface ReceptionFiltersProps {
  doctors: DoctorDTO[];
  /** "" means all doctors. */
  doctorSlug: string;
  onDoctorSlugChange: (slug: string) => void;
  /** "YYYY-MM-DD", or "" for all dates. */
  date: string;
  onDateChange: (date: string) => void;
}

/** Doctor + date filters. Changing either re-queries the appointments list. */
export function ReceptionFilters({
  doctors,
  doctorSlug,
  onDoctorSlugChange,
  date,
  onDateChange,
}: ReceptionFiltersProps) {
  // Local mode so the date input stays visible while the user is editing it.
  const [dateMode, setDateMode] = useState<"all" | "pick">(
    date ? "pick" : "all"
  );

  function handleModeChange(mode: "all" | "pick") {
    setDateMode(mode);
    if (mode === "all") {
      onDateChange("");
    } else if (!date) {
      onDateChange(defaultPickDate());
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-4">
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
        Doctor
        <select
          className={SELECT_CLASS}
          value={doctorSlug}
          onChange={(e) => onDoctorSlugChange(e.target.value)}
          data-testid="filter-doctor"
        >
          <option value="">All doctors</option>
          {doctors.map((d) => (
            <option key={d.slug} value={d.slug}>
              {d.name} — {d.specialty}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
        <span>Date</span>
        <div className="flex items-center gap-2">
          <select
            className={SELECT_CLASS}
            value={dateMode}
            onChange={(e) =>
              handleModeChange(e.target.value === "pick" ? "pick" : "all")
            }
            aria-label="Date filter"
            data-testid="filter-date-mode"
          >
            <option value="all">All dates</option>
            <option value="pick">Specific date</option>
          </select>
          {dateMode === "pick" && (
            <input
              type="date"
              className={SELECT_CLASS}
              value={date}
              onChange={(e) => onDateChange(e.target.value)}
              aria-label="Appointment date"
              data-testid="filter-date"
            />
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { formatDateShort } from "@/lib/clinic";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { AppointmentDTO, DoctorDTO, Profile } from "@/lib/types";
import { ClinicDateBadge } from "@/components/ClinicDateBadge";
import { AppointmentsTable } from "@/components/reception/AppointmentsTable";
import { ReceptionFilters } from "@/components/reception/ReceptionFilters";
import { ResetDemoButton } from "@/components/reception/ResetDemoButton";
import { StatCards } from "@/components/reception/StatCards";
import { Toast, type ToastState } from "@/components/reception/Toast";

type AuthState = "checking" | "ready" | "error";

function messageOf(err: unknown): string {
  return err instanceof Error && err.message
    ? err.message
    : "Something went wrong. Please try again.";
}

/** "2026-12-18" → "Fri 18 Dec 2026"; falls back to the raw value if invalid. */
function safeDateShort(date: string): string {
  try {
    return formatDateShort(date);
  } catch {
    return date;
  }
}

/** Describes the current filter in the empty state, e.g. "for Dr. Nadia Rehman on Fri 18 Dec 2026". */
function emptyMessageFor(doctor: DoctorDTO | undefined, date: string): string {
  const parts: string[] = [];
  if (doctor) parts.push(`for ${doctor.name}`);
  if (date) parts.push(`on ${safeDateShort(date)}`);
  return parts.length
    ? `No appointments ${parts.join(" ")}.`
    : "No appointments yet.";
}

/**
 * /reception — every appointment in the clinic, with doctor/date filters and
 * the demo reset. Role guard: signed out → /login, non-reception → /patient.
 */
export default function ReceptionPage() {
  const router = useRouter();

  const [auth, setAuth] = useState<AuthState>("checking");
  const [authError, setAuthError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const [doctors, setDoctors] = useState<DoctorDTO[]>([]);
  const [doctorSlug, setDoctorSlug] = useState("");
  const [date, setDate] = useState("");

  const [appointments, setAppointments] = useState<AppointmentDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [toast, setToast] = useState<ToastState | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);

  function showToast(tone: ToastState["tone"], message: string) {
    setToast({ id: Date.now(), tone, message });
  }

  // Role guard.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const {
          data: { session },
        } = await supabaseBrowser.auth.getSession();
        if (!session) {
          router.replace("/login");
          return;
        }
        const { user } = await api<{ user: Profile }>("/api/me");
        if (cancelled) return;
        if (user.role !== "reception") {
          router.replace("/patient");
          return;
        }
        setProfile(user);
        setAuth("ready");
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        setAuthError(messageOf(err));
        setAuth("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Doctor list for the filter dropdown.
  useEffect(() => {
    if (auth !== "ready") return;
    let cancelled = false;
    api<{ doctors: DoctorDTO[] }>("/api/doctors")
      .then((res) => {
        if (!cancelled) setDoctors(res.doctors);
      })
      .catch((err) => {
        if (!cancelled) setListError(messageOf(err));
      });
    return () => {
      cancelled = true;
    };
  }, [auth]);

  // Appointments — loaded on mount and re-queried whenever a filter or reload changes.
  useEffect(() => {
    if (auth !== "ready") return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (doctorSlug) params.set("doctorSlug", doctorSlug);
    if (date) params.set("date", date);
    const qs = params.toString();

    setLoading(true);
    setListError(null);
    api<{ appointments: AppointmentDTO[] }>(
      `/api/appointments${qs ? `?${qs}` : ""}`
    )
      .then((res) => {
        if (!cancelled) setAppointments(res.appointments);
      })
      .catch((err) => {
        if (!cancelled) setListError(messageOf(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [auth, doctorSlug, date, reloadKey]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.slug === doctorSlug),
    [doctors, doctorSlug]
  );
  const emptyMessage = emptyMessageFor(selectedDoctor, date);

  const bookedCount = appointments.filter((a) => a.status === "BOOKED").length;
  const cancelledCount = appointments.length - bookedCount;

  async function handleLogout() {
    await supabaseBrowser.auth.signOut();
    router.replace("/login");
  }

  /** Throws on failure so the reset dialog can show the error. */
  async function handleReset() {
    await api<{ ok: true }>("/api/reception/reset", { method: "POST" });
    setReloadKey((k) => k + 1);
    showToast("success", "Demo data reset. The three seed appointments are back.");
  }

  if (auth === "checking") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
        <p className="text-sm text-slate-500">Checking your session…</p>
        <ClinicDateBadge />
      </main>
    );
  }

  if (auth === "error") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <p className="text-sm text-red-700">{authError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          Try again
        </button>
        <ClinicDateBadge />
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              ShifaCare — Reception
            </h1>
            <ClinicDateBadge />
          </div>
          <div className="flex items-center gap-3">
            {profile && (
              <span className="hidden text-sm text-slate-500 lg:inline">
                {profile.email}
              </span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              data-testid="logout"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-end lg:justify-between">
          <ReceptionFilters
            doctors={doctors}
            doctorSlug={doctorSlug}
            onDoctorSlugChange={setDoctorSlug}
            date={date}
            onDateChange={setDate}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Refresh
            </button>
            <ResetDemoButton onReset={handleReset} />
          </div>
        </section>

        <StatCards
          total={appointments.length}
          booked={bookedCount}
          cancelled={cancelledCount}
          loading={loading && appointments.length === 0}
        />

        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">Appointments</h2>
          <p className="text-xs text-slate-500">
            All bookings and changes across the clinic
          </p>
        </div>

        {listError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{listError}</span>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="font-medium underline underline-offset-2"
            >
              Retry
            </button>
          </div>
        )}

        <AppointmentsTable
          appointments={appointments}
          loading={loading}
          emptyMessage={emptyMessage}
        />
      </main>

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

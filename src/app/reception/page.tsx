"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { AppointmentDTO, DoctorDTO, Profile } from "@/lib/types";
import { ClinicDateBadge } from "@/components/ClinicDateBadge";
import { ReceptionFilters } from "@/components/reception/ReceptionFilters";
import { AppointmentsTable } from "@/components/reception/AppointmentsTable";

type AuthState = "checking" | "ready" | "error";

function messageOf(err: unknown): string {
  return err instanceof Error && err.message
    ? err.message
    : "Something went wrong. Please try again.";
}

/**
 * /reception — all appointments with doctor/date filters.
 * Role guard: signed out → /login, non-reception → /patient.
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
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [resetting, setResetting] = useState(false);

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

  // Appointments, re-queried whenever a filter changes.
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

  async function handleLogout() {
    await supabaseBrowser.auth.signOut();
    router.replace("/login");
  }

  async function handleReset() {
    const ok = window.confirm(
      "Reset demo data? All bookings and change history will be removed and the three seed appointments restored."
    );
    if (!ok) return;
    setResetting(true);
    setListError(null);
    try {
      await api<{ ok: true }>("/api/reception/reset", { method: "POST" });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setListError(messageOf(err));
    } finally {
      setResetting(false);
    }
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

  const bookedCount = appointments.filter((a) => a.status === "BOOKED").length;
  const cancelledCount = appointments.length - bookedCount;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold text-slate-900">
              ShifaCare — Reception
            </h1>
            <ClinicDateBadge />
          </div>
          <div className="flex items-center gap-3">
            {profile && (
              <span className="hidden text-sm text-slate-500 sm:inline">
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

      <main className="mx-auto max-w-6xl space-y-5 px-6 py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <ReceptionFilters
            doctors={doctors}
            doctorSlug={doctorSlug}
            onDoctorSlugChange={setDoctorSlug}
            date={date}
            onDateChange={setDate}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              {resetting ? "Resetting…" : "Reset demo data"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            Appointments
          </h2>
          <p className="text-sm text-slate-500" data-testid="appointment-counts">
            {loading && appointments.length === 0
              ? "Loading…"
              : `${bookedCount} booked · ${cancelledCount} cancelled`}
          </p>
        </div>

        {listError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {listError}
          </div>
        )}

        <AppointmentsTable appointments={appointments} loading={loading} />
      </main>
    </div>
  );
}

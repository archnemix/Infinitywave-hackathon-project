"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClinicDateBadge } from "@/components/ClinicDateBadge";
import { supabaseBrowser } from "@/lib/supabase/browser";

type DemoAccount = {
  label: string;
  email: string;
};

// Six primary demo sign-ins; the two remaining seeded provider accounts are
// available below so every account in supabase/seed.sql can still be tested.
const QUICK_DEMO_ACCOUNTS: DemoAccount[] = [
  { label: "Reception", email: "reception@shifacare.example" },
  { label: "Bilal", email: "bilal@shifacare.example" },
  { label: "Usama", email: "usama@shifacare.example" },
  { label: "Rabia", email: "rabia@shifacare.example" },
  { label: "Hira", email: "hira@shifacare.example" },
  { label: "Dr. Nadia", email: "nadia@shifacare.example" },
];

const MORE_DEMO_ACCOUNTS: DemoAccount[] = [
  { label: "Dr. Kashif", email: "kashif@shifacare.example" },
  { label: "Dr. Amna", email: "amna@shifacare.example" },
];

const DEMO_PASSWORD = "Demo123!";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fillDemoAccount(account: DemoAccount) {
    setEmail(account.email);
    setPassword(DEMO_PASSWORD);
    setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const { data, error: authError } = await supabaseBrowser.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (authError || !data.session) {
        setError("Email or password didn’t match. Please check your details and try again.");
        return;
      }

      const response = await fetch("/api/me", {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!response.ok) {
        setError("You’re signed in, but we couldn’t load your ShifaCare profile. Please try again.");
        return;
      }

      const result = (await response.json()) as { user?: { role?: string } };
      router.replace(result.user?.role === "reception" ? "/reception" : "/patient");
    } catch {
      setError("We couldn’t reach ShifaCare just now. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f8f6] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(460px,0.92fr)]">
      <section className="relative hidden min-h-screen overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 px-10 py-10 text-white lg:flex lg:flex-col xl:px-16">
        <div className="pointer-events-none absolute -right-32 -top-28 h-[30rem] w-[30rem] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-16 -top-12 h-[21rem] w-[21rem] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -bottom-28 -left-24 h-[28rem] w-[28rem] rounded-full bg-teal-300/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <BrandMark light />
          <div>
            <p className="text-lg font-semibold tracking-tight">ShifaCare</p>
            <p className="text-xs font-medium text-emerald-100/75">Family Clinic</p>
          </div>
        </div>

        <div className="relative my-auto max-w-xl py-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-emerald-50 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-300" aria-hidden="true" />
            A calmer way to manage your care
          </span>
          <h1 className="mt-7 max-w-lg text-5xl font-semibold leading-[1.1] tracking-tight xl:text-6xl">
            Care that starts with a conversation.
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-emerald-50/80">
            Book, reschedule, or cancel a visit with the ShifaCare team. Your appointment is only changed when you review and confirm it.
          </p>

          <div className="mt-9 space-y-4">
            <FeatureLine text="A real clinic schedule, checked before you book" />
            <FeatureLine text="Clear appointment details before any change" />
            <FeatureLine text="Your appointments, all in one place" />
          </div>
        </div>

        <footer className="relative flex items-center justify-between gap-4 text-xs text-emerald-50/60">
          <span>ShifaCare Family Clinic</span>
          <span>Patient portal</span>
        </footer>
      </section>

      <section className="flex min-h-screen flex-col items-center justify-center px-5 py-10 sm:px-8 lg:px-10">
        <div className="w-full max-w-[480px]">
          <div className="mb-8 flex items-center justify-between gap-4 lg:hidden">
            <div className="flex items-center gap-3">
              <BrandMark />
              <div>
                <p className="text-base font-semibold tracking-tight text-slate-900">ShifaCare</p>
                <p className="text-xs text-slate-500">Family Clinic</p>
              </div>
            </div>
            <ClinicDateBadge className="px-2.5 text-[10px]" />
          </div>

          <div className="rounded-[2rem] border border-white bg-white p-6 shadow-[0_28px_80px_-45px_rgba(15,23,42,0.28)] sm:p-9">
            <div className="hidden lg:block">
              <ClinicDateBadge />
            </div>
            <div className="mt-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Welcome to ShifaCare</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-[2.1rem]">Sign in to continue</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Access your appointments and chat with our booking assistant.
              </p>
            </div>

            <form onSubmit={submit} className="mt-7 space-y-4">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">Email address</label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400">
                    <MailIcon />
                  </span>
                  <input
                    id="email"
                    type="email"
                    name="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="username"
                    required
                    disabled={isSubmitting}
                    placeholder="you@example.com"
                    className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="password" className="block text-sm font-medium text-slate-700">Password</label>
                  <span className="text-xs text-slate-400">Secure sign-in</span>
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400">
                    <LockIcon />
                  </span>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    required
                    disabled={isSubmitting}
                    placeholder="Enter your password"
                    className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-16 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-3 flex items-center px-1 text-xs font-semibold text-slate-500 transition hover:text-emerald-800"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm leading-5 text-rose-800">
                  <ErrorIcon />
                  <p>{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !email.trim() || !password}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white shadow-sm shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:bg-emerald-900 focus:outline-none focus:ring-4 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:translate-y-0 disabled:bg-emerald-300"
              >
                {isSubmitting ? <Spinner /> : null}
                {isSubmitting ? "Signing you in…" : "Sign in"}
                {!isSubmitting && <ArrowIcon />}
              </button>
            </form>

            <div className="my-6 flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-slate-100" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.17em] text-slate-400">Demo access</span>
              <span className="h-px flex-1 bg-slate-100" />
            </div>

            <div>
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">Quick-fill an account</p>
                  <p className="mt-0.5 text-xs text-slate-500">Tap to fill both fields · password: Demo123!</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {QUICK_DEMO_ACCOUNTS.map((account) => (
                  <DemoChip key={account.email} account={account} onClick={fillDemoAccount} />
                ))}
              </div>
              <details className="group mt-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-medium text-slate-600 marker:content-none">
                  <span>More seeded provider accounts</span>
                  <ChevronIcon />
                </summary>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-3">
                  {MORE_DEMO_ACCOUNTS.map((account) => (
                    <DemoChip key={account.email} account={account} onClick={fillDemoAccount} />
                  ))}
                </div>
              </details>
            </div>
          </div>

          <p className="mt-5 text-center text-xs leading-5 text-slate-400">
            By signing in, you’ll access your private ShifaCare appointment space.
          </p>
        </div>
      </section>
    </main>
  );
}

function DemoChip({ account, onClick }: { account: DemoAccount; onClick: (account: DemoAccount) => void }) {
  return (
    <button
      type="button"
      onClick={() => onClick(account)}
      className="min-h-10 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 focus:outline-none focus:ring-4 focus:ring-emerald-100"
    >
      {account.label}
    </button>
  );
}

function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${light ? "bg-white/10 text-white ring-1 ring-white/15" : "bg-emerald-700 text-white shadow-sm"}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6">
        <path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" strokeOpacity=".5" />
      </svg>
    </span>
  );
}

function FeatureLine({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-emerald-50/85">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-300/15 text-teal-200">
        <CheckIcon />
      </span>
      <span>{text}</span>
    </div>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <rect x="2.5" y="4" width="15" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="m3.5 5.5 6.5 5 6.5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <rect x="3.5" y="8" width="13" height="9" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6.5 8V5.7a3.5 3.5 0 0 1 7 0V8m-3.5 3v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="m4 10.5 4 4L16 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M4 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 6.5v4m0 3h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 animate-spin" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeOpacity=".32" strokeWidth="2.5" />
      <path d="M17 10a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0 transition group-open:rotate-180" aria-hidden="true">
      <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

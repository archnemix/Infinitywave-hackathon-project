"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { ClinicDateBadge } from "@/components/ClinicDateBadge";

/**
 * Root page: resolve the signed-in role and send the user to their screen.
 *   patient   -> /patient   (chat + my appointments)
 *   reception -> /reception (all appointments, filters, reset)
 *   doctor    -> /patient   (optional bonus screen lives with patient UI for now)
 *   none      -> /login
 */
export default function Home() {
  const router = useRouter();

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
        const res = await fetch("/api/me", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!res.ok) {
          router.replace("/login");
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        if (data.user?.role === "reception") {
          router.replace("/reception");
        } else {
          router.replace("/patient");
        }
      } catch {
        router.replace("/login");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
      <p className="text-sm text-slate-500">Opening ShifaCare…</p>
      <ClinicDateBadge />
    </main>
  );
}

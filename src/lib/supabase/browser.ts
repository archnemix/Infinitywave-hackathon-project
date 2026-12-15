"use client";

import { createClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client (publishable key only — safe for the bundle).
 * Used ONLY for auth (sign in / session). All data access goes through
 * our /api routes so business rules are enforced server-side.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  // Surface misconfiguration early in dev; runtime still guarded below.
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
  );
}

export const supabaseBrowser = createClient(
  url ?? "https://placeholder.supabase.co",
  key ?? "placeholder",
  { auth: { persistSession: true, autoRefreshToken: true } }
);

/** Current access token for API calls, or null when signed out. */
export async function getAccessToken(): Promise<string | null> {
  const {
    data: { session },
  } = await supabaseBrowser.auth.getSession();
  return session?.access_token ?? null;
}

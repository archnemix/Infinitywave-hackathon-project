import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * User-scoped server client — OWNED BY THE MAIN AI.
 *
 * Every API route creates this with the CALLER's verified access token.
 * Queries then run AS that user: PostgREST enforces the caller's RLS
 * policies (patients own their rows; reception reads everything).
 * There is deliberately NO secret/service-role key in this app —
 * authorization is enforced by RLS + explicit checks in route code,
 * and business rules are validated before any write.
 *
 * Usage in a route:
 *   const { caller, error } = await verifyCaller(req);
 *   const db = userScopedClient(caller.id ... token);
 */
export function userScopedClient(accessToken: string): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Server misconfigured: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY missing"
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

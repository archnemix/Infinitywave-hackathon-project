import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@/lib/types";

export interface Caller {
  id: string;
  email: string;
}

/**
 * Verify the `Authorization: Bearer <jwt>` header of an incoming request.
 * Uses the publishable key + Supabase Auth.getUser(token) (server-side
 * verification against GoTrue — NOT a decoded-but-untrusted JWT).
 */
export async function verifyCaller(req: Request): Promise<{
  caller: Caller | null;
  error: string | null;
}> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : null;
  if (!token) return { caller: null, error: "Missing bearer token" };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { caller: null, error: "Server not configured" };

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return { caller: null, error: "Invalid session" };
  return {
    caller: { id: data.user.id, email: data.user.email ?? "" },
    error: null,
  };
}

/** Load the caller's profile row (role, name). */
export async function loadProfile(
  db: SupabaseClient,
  userId: string
): Promise<Profile | null> {
  const { data, error } = await db
    .from("profiles")
    .select("id, email, display_name, role")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id as string,
    email: data.email as string,
    fullName: data.display_name as string,
    role: data.role as Profile["role"],
  };
}

/** Standard JSON error helper for API routes. */
export function jsonError(
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>
): Response {
  return Response.json({ error: { code, message, ...extra } }, { status });
}

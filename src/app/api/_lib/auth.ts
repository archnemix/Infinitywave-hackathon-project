/**
 * Route plumbing shared by every /api route (agent-backend-ai).
 *
 * Every route starts with `requireCaller(req, roles?)`:
 *   1. read the `Authorization: Bearer <jwt>` header
 *   2. verify it server-side with Supabase Auth (verifyCaller)
 *   3. build a USER-SCOPED client (publishable key + caller's JWT) so all
 *      database access runs under the caller's RLS policies
 *   4. load the caller's profile row and enforce the allowed role(s) in code
 *
 * There is deliberately NO Supabase secret key in this app — never add one.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile, Role } from "@/lib/types";
import { userScopedClient } from "@/lib/supabase/userScoped";
import {
  jsonError,
  loadProfile,
  verifyCaller,
  type Caller,
} from "@/lib/supabase/verify";

export interface RouteContext {
  token: string;
  caller: Caller;
  /** Caller-scoped Supabase client — RLS applies. */
  db: SupabaseClient;
  profile: Profile;
}

export type AuthResult =
  | { ok: true; ctx: RouteContext }
  | { ok: false; response: Response };

/** Raw bearer token of a request, or null when absent/malformed. */
export function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

const ROLE_MESSAGES: Record<string, string> = {
  patient: "This action is available to patients only.",
  reception: "This action is available to reception only.",
  doctor: "This action is available to doctors only.",
};

/**
 * Verify the caller, open a user-scoped client, load the profile and (when
 * `roles` is given) enforce the caller's role. Returns a ready-to-return
 * Response on any failure — routes never throw for auth problems.
 */
export async function requireCaller(
  req: Request,
  roles?: Role[]
): Promise<AuthResult> {
  const token = bearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "Please sign in to continue."),
    };
  }

  const { caller } = await verifyCaller(req);
  if (!caller) {
    return {
      ok: false,
      response: jsonError(
        401,
        "UNAUTHORIZED",
        "Your session has expired. Please sign in again."
      ),
    };
  }

  let db: SupabaseClient;
  try {
    db = userScopedClient(token);
  } catch {
    // Missing NEXT_PUBLIC_SUPABASE_* configuration — never echo details.
    console.error("[api] user-scoped Supabase client could not be created");
    return {
      ok: false,
      response: jsonError(
        503,
        "SERVER_MISCONFIGURED",
        "The clinic server is not configured yet. Please contact reception."
      ),
    };
  }

  const profile = await loadProfile(db, caller.id);
  if (!profile) {
    return {
      ok: false,
      response: jsonError(
        403,
        "FORBIDDEN",
        "No clinic profile is linked to this account. Please contact reception."
      ),
    };
  }

  if (roles && !roles.includes(profile.role)) {
    const message =
      ROLE_MESSAGES[roles[0]] ??
      "You do not have permission to do that with this account.";
    return { ok: false, response: jsonError(403, "FORBIDDEN", message) };
  }

  return { ok: true, ctx: { token, caller, db, profile } };
}

/** Convenience wrapper: require one of `roles` (still verifies the token). */
export function requireRole(req: Request, roles: Role[]): Promise<AuthResult> {
  return requireCaller(req, roles);
}

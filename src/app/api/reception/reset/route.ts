import { requireRole } from "@/app/api/_lib/auth";
import { dbFailure, describeError, isPermissionError } from "@/app/api/_lib/db";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

/**
 * POST /api/reception/reset → { ok: true } — reception only.
 *
 * Calls the security-definer RPC reset_demo_data(), which wipes dynamic data
 * and restores the exact three seeded appointments. The function itself also
 * re-checks the reception role, so it is safe even if this route were bypassed.
 */
export async function POST(req: Request) {
  const auth = await requireRole(req, ["reception"]);
  if (!auth.ok) return auth.response;

  const { error } = await auth.ctx.db.rpc("reset_demo_data");

  if (error) {
    if (isPermissionError(error) || /reception only/i.test(String(error.message ?? ""))) {
      return jsonError(
        403,
        "FORBIDDEN",
        "Only the reception desk can reset the demo data."
      );
    }
    const failure = dbFailure(error, "reset demo data");
    console.error("[api] reset_demo_data failed:", describeError(error));
    // TEMP debug: surface the real error for e2e diagnosis (remove after fix).
    return jsonError(failure.status, failure.code, `${failure.message} :: ${describeError(error)}`);
  }

  return Response.json({ ok: true });
}

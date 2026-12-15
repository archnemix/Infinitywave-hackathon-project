import { requireCaller } from "@/app/api/_lib/auth";
import { isUuid } from "@/app/api/_lib/dto";
import { cancelProposal } from "@/lib/booking/execute";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

/**
 * POST /api/proposals/:id/cancel → { ok: true }
 * Dismisses a pending proposal. Appointment data is NOT touched.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await requireCaller(req, ["patient"]);
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  if (!isUuid(id)) {
    return jsonError(422, "VALIDATION", "That confirmation link is not valid.");
  }

  const result = await cancelProposal(auth.ctx.db, {
    proposalId: id,
    patientId: auth.ctx.caller.id,
  });

  if (!result.ok) {
    return jsonError(result.status, result.code, result.message);
  }

  return Response.json({ ok: true });
}

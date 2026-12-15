import { requireCaller } from "@/app/api/_lib/auth";
import { isUuid } from "@/app/api/_lib/dto";
import { executeProposal } from "@/lib/booking/execute";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

/**
 * POST /api/proposals/:id/confirm → { ok: true, appointment: AppointmentDTO }
 *
 * The ONLY place an appointment is created, moved or cancelled. Re-validates
 * every rule before writing; conflicts return 409 with real `alternatives`.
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

  const result = await executeProposal(auth.ctx.db, {
    proposalId: id,
    patientId: auth.ctx.caller.id,
  });

  if (!result.ok) {
    return jsonError(
      result.status,
      result.code,
      result.message,
      result.alternatives && result.alternatives.length > 0
        ? { alternatives: result.alternatives }
        : undefined
    );
  }

  return Response.json({ ok: true, appointment: result.appointment });
}

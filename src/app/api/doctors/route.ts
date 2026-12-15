import { requireCaller } from "@/app/api/_lib/auth";
import { dbFailure, loadDoctors } from "@/app/api/_lib/db";
import { toDoctorDTO } from "@/app/api/_lib/dto";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

/** GET /api/doctors → { doctors: DoctorDTO[] } (any signed-in user). */
export async function GET(req: Request) {
  const auth = await requireCaller(req);
  if (!auth.ok) return auth.response;

  const { rows, error } = await loadDoctors(auth.ctx.db);
  if (error) {
    const failure = dbFailure(error, "list doctors");
    return jsonError(failure.status, failure.code, failure.message);
  }

  return Response.json({ doctors: rows.map(toDoctorDTO) });
}

import { requireCaller } from "@/app/api/_lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/me → { user: Profile } (id, email, fullName, role). */
export async function GET(req: Request) {
  const auth = await requireCaller(req);
  if (!auth.ok) return auth.response;

  const { profile } = auth.ctx;
  return Response.json({
    user: {
      id: profile.id,
      email: profile.email,
      fullName: profile.fullName ?? "",
      role: profile.role,
    },
  });
}

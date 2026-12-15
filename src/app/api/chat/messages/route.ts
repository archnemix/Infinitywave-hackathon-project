import { requireCaller } from "@/app/api/_lib/auth";
import { dbFailure, describeError } from "@/app/api/_lib/db";
import { toChatMessageDTO, type ChatMessageRow } from "@/app/api/_lib/dto";
import { jsonError } from "@/lib/supabase/verify";

export const dynamic = "force-dynamic";

const MAX_MESSAGES = 100;

/**
 * GET /api/chat/messages → { messages: ChatMessageDTO[] }
 * The caller's own conversation, chronological (oldest first).
 */
export async function GET(req: Request) {
  const auth = await requireCaller(req);
  if (!auth.ok) return auth.response;
  const { db, caller } = auth.ctx;

  const { data, error } = await db
    .from("chat_messages")
    .select("id, role, content, created_at")
    .eq("patient_id", caller.id)
    .order("created_at", { ascending: false })
    .limit(MAX_MESSAGES);

  if (error) {
    const failure = dbFailure(error, "list chat messages");
    console.error("[api] chat messages query failed:", describeError(error));
    return jsonError(failure.status, failure.code, failure.message);
  }

  const rows = ((data ?? []) as unknown as ChatMessageRow[]).slice().reverse();
  return Response.json({ messages: rows.map(toChatMessageDTO) });
}

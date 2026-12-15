import { requireCaller } from "@/app/api/_lib/auth";
import { dbFailure, describeError, loadDoctors } from "@/app/api/_lib/db";
import { toClinicIso, type AppointmentRow, type ChatMessageRow } from "@/app/api/_lib/dto";
import { buildSystemPrompt, type PromptAppointment } from "@/lib/ai/prompt";
import { runAssistantTurn } from "@/lib/ai/chat";
import { AiUnavailableError, AI_UNAVAILABLE_MESSAGE } from "@/lib/ai/client";
import { getClinicNow } from "@/lib/clinic";
import { jsonError } from "@/lib/supabase/verify";
import { SSE_HEADERS, sseEvent, type ChatSseEvent } from "@/app/api/_lib/sse";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_MESSAGE_LENGTH = 2000;
/** §7: "load recent history (last 20)". */
const HISTORY_LIMIT = 20;

/**
 * POST /api/chat — body { message: string } → SSE.
 *
 *   event: progress  data: {"text":"Checking Dr. Nadia's availability on Friday 18 December…"}
 *   event: message   data: {"content":"…","card":ConfirmationCard|null}
 *   event: error     data: {"message":"…friendly error…"}
 *
 * The AI never mutates data: it may only read and create pending proposals.
 */
export async function POST(req: Request) {
  // Patients only (reception uses the dashboard, not the assistant).
  const auth = await requireCaller(req, ["patient"]);
  if (!auth.ok) return auth.response;
  const { db, caller, profile } = auth.ctx;

  // ── input validation (friendly JSON errors, before the stream opens) ──────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(422, "VALIDATION", 'Send a JSON body like {"message": "book me for Friday"}.');
  }
  const raw =
    body && typeof body === "object" && "message" in body
      ? (body as { message?: unknown }).message
      : undefined;
  const message = typeof raw === "string" ? raw.trim() : "";
  if (!message) {
    return jsonError(422, "VALIDATION", "Please type a message first.");
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return jsonError(
      422,
      "VALIDATION",
      `That message is too long — please keep it under ${MAX_MESSAGE_LENGTH} characters.`
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: ChatSseEvent, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(sseEvent(event, data)));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      try {
        const clinicNow = getClinicNow();

        // 1) persist the user message (best effort — chat must survive this)
        let userMessageStored = false;
        {
          const { error } = await db
            .from("chat_messages")
            .insert({ patient_id: caller.id, role: "user", content: message });
          if (error) {
            console.error("[chat] storing user message failed:", describeError(error));
          } else {
            userMessageStored = true;
          }
        }

        // 2) recent history (oldest → newest)
        let history: { role: "user" | "assistant"; content: string }[] = [];
        {
          const { data, error } = await db
            .from("chat_messages")
            .select("id, role, content, created_at")
            .eq("patient_id", caller.id)
            .order("created_at", { ascending: false })
            .limit(HISTORY_LIMIT);
          if (error) {
            console.error("[chat] loading history failed:", describeError(error));
          } else {
            history = ((data ?? []) as unknown as ChatMessageRow[])
              .slice()
              .reverse()
              .map((row) => ({ role: row.role, content: row.content }));
          }
        }
        if (!userMessageStored) {
          history = [...history, { role: "user", content: message }];
        }

        // 3) live schedule for the system prompt
        const { doctors, error: doctorsError } = await loadDoctors(db);
        if (doctorsError) {
          console.error("[chat] loading doctors failed:", describeError(doctorsError));
        }

        // 4) the patient's own booked appointments (context for the model)
        const appointments: PromptAppointment[] = [];
        {
          const { data, error } = await db
            .from("appointments")
            .select(
              `id, patient_id, doctor_id, start_at, status, reason,
               doctor:doctors!appointments_doctor_id_fkey(id, slug, name, specialty, working_days, start_time, end_time, display_order)`
            )
            .eq("patient_id", caller.id)
            .eq("status", "BOOKED")
            .order("start_at", { ascending: true });
          if (error) {
            console.error("[chat] loading appointments failed:", describeError(error));
          }
          for (const row of (data ?? []) as unknown as AppointmentRow[]) {
            const doctor = Array.isArray(row.doctor) ? (row.doctor[0] ?? null) : row.doctor;
            appointments.push({
              startAt: toClinicIso(row.start_at),
              doctorName: doctor?.name ?? "your doctor",
              specialty: doctor?.specialty ?? null,
              reason: row.reason ?? null,
            });
          }
        }

        const systemPrompt = buildSystemPrompt({
          now: clinicNow,
          doctors,
          patientName: profile.fullName,
          patientRole: profile.role,
          appointments,
        });

        // 5) model ↔ tool loop (≤ 6 iterations, progress per tool call)
        const result = await runAssistantTurn({
          db,
          patientId: caller.id,
          doctors,
          clinicNow,
          systemPrompt,
          history,
          onProgress: (text) => send("progress", { text }),
        });

        // 6) persist the assistant reply (best effort)
        {
          const { error } = await db.from("chat_messages").insert({
            patient_id: caller.id,
            role: "assistant",
            content: result.content,
          });
          if (error) {
            console.error("[chat] storing assistant message failed:", describeError(error));
          }
        }

        send("message", { content: result.content, card: result.card });
      } catch (error) {
        if (error instanceof AiUnavailableError) {
          console.error("[chat] AI provider unavailable:", error.detail);
          send("error", { message: error.userMessage });
        } else {
          const mapped = dbFailure(error, "chat turn");
          console.error("[chat] unexpected failure:", describeError(error));
          // Configuration/database problems still get the friendly AI message,
          // because the chat UI only renders the error bubble.
          send("error", {
            message:
              mapped.code === "DB_PERMISSION" || mapped.code === "DB_ERROR"
                ? mapped.message
                : AI_UNAVAILABLE_MESSAGE,
          });
        }
      } finally {
        finish();
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}

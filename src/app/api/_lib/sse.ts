/**
 * Server-Sent Events formatting for POST /api/chat (agent-backend-ai).
 *
 * The wire format is fixed by ARCHITECTURE.md §7–§8 and parsed by
 * src/lib/sse.ts on the client:
 *
 *   event: progress\n data: {"text":"…"}\n\n
 *   event: message\n  data: {"content":"…","card":null}\n\n
 *   event: error\n    data: {"message":"…"}\n\n
 */
export type ChatSseEvent = "progress" | "message" | "error";

/** Serialize one SSE event (event line, data line, terminating blank line). */
export function sseEvent(event: ChatSseEvent, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** Headers that keep proxies (and Next's dev server) from buffering the stream. */
export const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

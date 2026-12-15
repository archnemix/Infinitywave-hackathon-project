"use client";

import { getAccessToken } from "@/lib/supabase/browser";
import type { ChatFinalMessage } from "@/lib/types";

export interface ChatStreamHandlers {
  /** Progress step, e.g. "Checking Dr. Nadia's availability on Friday 18 December…" */
  onProgress: (text: string) => void;
  /** Final assistant message (may include a confirmation card). */
  onMessage: (msg: ChatFinalMessage) => void;
  /** Server or AI failure — show this message in the chat. */
  onError: (message: string) => void;
}

/**
 * POST a chat message and consume the SSE response from /api/chat.
 * Uses fetch + ReadableStream (EventSource cannot send POST bodies).
 *
 * SSE wire format (owned by backend-ai, parsed here):
 *   event: progress\n data: {"text":"…"}\n\n
 *   event: message\n  data: {"content":"…","card":null}\n\n
 *   event: error\n    data: {"message":"…"}\n\n
 */
export async function streamChat(
  message: string,
  handlers: ChatStreamHandlers
): Promise<void> {
  const token = await getAccessToken();
  if (!token) {
    handlers.onError("Your session expired. Please sign in again.");
    return;
  }

  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message }),
    });
  } catch {
    handlers.onError("Network error — please check your connection and try again.");
    return;
  }

  if (!res.ok || !res.body) {
    let msg = `The assistant failed (${res.status}). Please try again.`;
    try {
      const j = await res.json();
      if (j?.error?.message) msg = j.error.message;
    } catch {
      /* keep default */
    }
    handlers.onError(msg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep: number;
      // SSE events are separated by a blank line
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const rawEvent = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        handleRawEvent(rawEvent, handlers);
      }
    }
    // flush any trailing event without a final blank line
    if (buffer.trim()) handleRawEvent(buffer, handlers);
  } catch {
    handlers.onError("Connection lost while waiting for the assistant.");
  }
}

function handleRawEvent(raw: string, handlers: ChatStreamHandlers): void {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (dataLines.length === 0) return;
  let data: unknown;
  try {
    data = JSON.parse(dataLines.join("\n"));
  } catch {
    return;
  }

  if (event === "progress") {
    handlers.onProgress((data as { text?: string }).text ?? "");
  } else if (event === "message") {
    handlers.onMessage(data as ChatFinalMessage);
  } else if (event === "error") {
    handlers.onError((data as { message?: string }).message ?? "Assistant error.");
  }
}

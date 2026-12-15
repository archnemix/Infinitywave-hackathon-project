/**
 * Tool-calling loop for POST /api/chat (agent-backend-ai).
 *
 * Rules from ARCHITECTURE.md §7–§8:
 *   * at most SIX model iterations per user message
 *   * each tool execution emits a deterministic `progress` event first
 *   * the AI may only read data and prepare proposals — never mutate
 *   * the final assistant text + (optional) confirmation card are returned,
 *     never streamed token-by-token
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ChatCompletionMessageParam,
  ChatCompletionMessageToolCall,
} from "openai/resources/chat/completions";
import type { ConfirmationCard, Doctor } from "@/lib/types";
import { AiUnavailableError, runChatCompletion, type Env } from "./client";
import { progressTextFor } from "./progress";
import { executeTool, parseToolArguments, toolResultJson, TOOL_DEFINITIONS } from "./tools";

/** Hard cap from the contract: the model may take at most 6 steps. */
export const MAX_TOOL_ITERATIONS = 6;

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatTurnInput {
  db: SupabaseClient;
  patientId: string;
  doctors: Doctor[];
  clinicNow: string;
  systemPrompt: string;
  /** Last 20 stored messages, oldest first (may include the new user message). */
  history: HistoryMessage[];
  /** Emitted before each tool execution (deterministic server-side text). */
  onProgress: (text: string) => void;
  env?: Env;
}

export interface ChatTurnResult {
  content: string;
  card: ConfirmationCard | null;
  /** Number of model calls made (for logs/tests). */
  iterations: number;
}

/** Text used when the model returns an empty answer. */
export function fallbackContent(card: ConfirmationCard | null): string {
  if (!card) {
    return "Sorry, I couldn't put that together. Could you say it again in a few words?";
  }
  switch (card.action) {
    case "BOOK":
      return "I've prepared that booking — please press “Confirm booking” to finish.";
    case "RESCHEDULE":
      return "I've prepared the move — please press “Confirm move” to finish.";
    default:
      return "I've prepared the cancellation — please press “Cancel appointment” to confirm.";
  }
}

function toProviderMessages(
  systemPrompt: string,
  history: HistoryMessage[]
): ChatCompletionMessageParam[] {
  return [
    { role: "system", content: systemPrompt },
    ...history.map<ChatCompletionMessageParam>((m) =>
      m.role === "assistant"
        ? { role: "assistant", content: m.content }
        : { role: "user", content: m.content }
    ),
  ];
}

function toolCalls(message: {
  tool_calls?: ChatCompletionMessageToolCall[] | null;
}): ChatCompletionMessageToolCall[] {
  return Array.isArray(message.tool_calls) ? message.tool_calls : [];
}

/**
 * Run one assistant turn: model → tools → model … (≤6 iterations).
 * Throws `AiUnavailableError` only when the provider is unusable; tool
 * problems are reported back to the model so it can explain them.
 */
export async function runAssistantTurn(input: ChatTurnInput): Promise<ChatTurnResult> {
  const messages = toProviderMessages(input.systemPrompt, input.history);
  let card: ConfirmationCard | null = null;
  let content = "";
  let iterations = 0;

  for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
    const lastIteration = i === MAX_TOOL_ITERATIONS - 1;
    const { completion } = await runChatCompletion(
      {
        messages,
        tools: TOOL_DEFINITIONS,
        // On the final step the model must answer in words, not call more tools.
        toolChoice: lastIteration ? "none" : "auto",
        temperature: 0.2,
        maxTokens: 4096,
      },
      { env: input.env }
    );
    iterations++;

    const choice = completion.choices?.[0];
    const message = choice?.message;
    if (!message) break;

    const calls = toolCalls(message);
    if (calls.length === 0) {
      content = (message.content ?? "").trim();
      if (content) break;
      // Empty answer with no tool calls — usually a truncated reasoning
      // budget. Retry within the iteration budget instead of giving up.
      continue;
    }

    messages.push({
      role: "assistant",
      content: message.content ?? "",
      tool_calls: calls,
    });

    for (const call of calls) {
      const name = call.function?.name ?? "";
      const rawArgs = call.function?.arguments ?? "{}";

      input.onProgress(
        progressTextFor(name, parseToolArguments(rawArgs), input.doctors)
      );

      const outcome = await executeTool(name, rawArgs, {
        db: input.db,
        patientId: input.patientId,
        doctors: input.doctors,
        clinicNow: input.clinicNow,
      });
      if (outcome.card) card = outcome.card;

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: toolResultJson(outcome),
      });
    }

    if (lastIteration) {
      // Loop budget exhausted after tool results: no text produced this turn.
      content = (message.content ?? "").trim();
    }
  }

  if (!content) content = fallbackContent(card);
  return { content, card, iterations };
}

export { AiUnavailableError };

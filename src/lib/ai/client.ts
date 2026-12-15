/**
 * OpenRouter (OpenAI-compatible) client — server-side only
 * (agent-backend-ai).
 *
 * Env contract (§3):
 *   OPENROUTER_BASE_URL  default https://openrouter.ai/api/v1
 *   OPENROUTER_API_KEY   required—missing/bad key must never crash a route
 *   OPENROUTER_MODEL     must support tool calling
 *
 * Optional resilience (never required):
 *   FALLBACK_AI_BASE_URL / FALLBACK_AI_KEY / FALLBACK_AI_MODEL
 *   → when configured, a rate-limit (429) or 5xx answer is retried ONCE with
 *     the fallback provider. When unset, fallback is skipped entirely.
 */
import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

export const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
export const DEFAULT_MODEL = "meta-llama/llama-3.3-70b-instruct:free";

/** User-facing text for any AI outage — never includes provider details. */
export const AI_UNAVAILABLE_MESSAGE =
  "The AI assistant is temporarily unavailable. Please try again in a moment, or call reception on 1122 for urgent help.";

export type Env = Record<string, string | undefined>;

export interface AiConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  label: "primary" | "fallback";
}

/** Error carrying a message that is safe to show to the patient. */
export class AiUnavailableError extends Error {
  readonly userMessage: string;
  readonly detail: string;
  constructor(userMessage: string, detail: string) {
    super(detail);
    this.name = "AiUnavailableError";
    this.userMessage = userMessage;
    this.detail = detail;
  }
}

function clean(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Primary AI configuration, or null when no key is configured. */
export function readPrimaryConfig(env: Env = process.env): AiConfig | null {
  const apiKey = clean(env.OPENROUTER_API_KEY);
  if (!apiKey) return null;
  return {
    baseURL: clean(env.OPENROUTER_BASE_URL) || DEFAULT_BASE_URL,
    apiKey,
    model: clean(env.OPENROUTER_MODEL) || DEFAULT_MODEL,
    label: "primary",
  };
}

/**
 * Fallback AI configuration. Only usable when all three values exist
 * (base URL, key and model) — otherwise the fallback is skipped, per contract.
 */
export function readFallbackConfig(env: Env = process.env): AiConfig | null {
  const apiKey = clean(env.FALLBACK_AI_KEY ?? env.FALLBACK_AI_API_KEY);
  const baseURL = clean(env.FALLBACK_AI_BASE_URL);
  const model = clean(env.FALLBACK_AI_MODEL);
  if (!apiKey || !baseURL || !model) return null;
  return { baseURL, apiKey, model, label: "fallback" };
}

/** HTTP status of an OpenAI SDK error, when present. */
export function errorStatus(error: unknown): number | null {
  if (error && typeof error === "object" && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

/** True for rate limits (429), timeouts and 5xx upstream failures. */
export function isRetryableAiError(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === 429) return true;
  if (status !== null && status >= 500) return true;
  if (status === 408) return true;
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";
  if (/APIConnectionTimeoutError|APIConnectionError|TimeoutError/i.test(name)) {
    return true;
  }
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(code);
}

/** Secret-free description for server logs. */
export function describeAiError(error: unknown): string {
  if (!error) return "unknown AI error";
  const status = errorStatus(error);
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "Error";
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : typeof error === "string"
        ? error
        : "";
  // Keep it short and never echo request headers/keys.
  return `${name}${status !== null ? ` (${status})` : ""}: ${message.slice(0, 300)}`;
}

export interface AiChatRequest {
  messages: ChatCompletionMessageParam[];
  tools: ChatCompletionTool[];
  toolChoice?: "auto" | "none";
  temperature?: number;
  maxTokens?: number;
}

function createClient(config: AiConfig): OpenAI {
  const headers: Record<string, string> = {
    "HTTP-Referer": "https://shifacare.example",
    "X-Title": "ShifaCare Clinic Assistant",
  };
  return new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 30_000,
    maxRetries: 0, // retry policy is explicit below
    defaultHeaders: headers,
  });
}

async function callOnce(
  config: AiConfig,
  request: AiChatRequest
): Promise<ChatCompletion> {
  const client = createClient(config);
  return client.chat.completions.create({
    model: config.model,
    messages: request.messages,
    tools: request.tools,
    tool_choice: request.toolChoice ?? "auto",
    temperature: request.temperature ?? 0.2,
    // Reasoning models (e.g. gpt-oss) count thinking tokens against this
    // budget — 700 truncated them mid-reasoning and broke tool calls.
    max_tokens: request.maxTokens ?? 4096,
  });
}

export interface AiCallOptions {
  env?: Env;
  /** Called with a reason when the primary attempt is being retried. */
  onRetry?: (reason: string) => void;
}

/**
 * One chat completion with the tool-calling loop's resilience policy:
 * primary attempt → (429/5xx and a fallback configured) → single fallback
 * attempt. Throws `AiUnavailableError` with a patient-safe message.
 */
export async function runChatCompletion(
  request: AiChatRequest,
  options: AiCallOptions = {}
): Promise<{ completion: ChatCompletion; config: AiConfig }> {
  const env = options.env ?? process.env;
  const primary = readPrimaryConfig(env);
  if (!primary) {
    throw new AiUnavailableError(
      AI_UNAVAILABLE_MESSAGE,
      "OPENROUTER_API_KEY is not configured"
    );
  }

  try {
    const completion = await callOnce(primary, request);
    return { completion, config: primary };
  } catch (primaryError) {
    const fallback = readFallbackConfig(env);
    if (!fallback || !isRetryableAiError(primaryError)) {
      throw new AiUnavailableError(
        AI_UNAVAILABLE_MESSAGE,
        `primary failed: ${describeAiError(primaryError)}`
      );
    }
    options.onRetry?.(describeAiError(primaryError));
    console.warn(
      `[ai] primary provider failed (${describeAiError(primaryError)}) — retrying once with the fallback provider`
    );
    try {
      const completion = await callOnce(fallback, request);
      return { completion, config: fallback };
    } catch (fallbackError) {
      throw new AiUnavailableError(
        AI_UNAVAILABLE_MESSAGE,
        `primary failed: ${describeAiError(primaryError)}; fallback failed: ${describeAiError(
          fallbackError
        )}`
      );
    }
  }
}

"use client";

import { getAccessToken } from "@/lib/supabase/browser";
import type { ApiErrorBody } from "@/lib/types";

/** Error thrown by api() — carries the server's code/message. */
export class ApiError extends Error {
  code: string;
  status: number;
  alternatives?: ApiErrorBody["error"]["alternatives"];
  constructor(status: number, body: ApiErrorBody["error"]) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.alternatives = body.alternatives;
  }
}

/**
 * Fetch wrapper for our API routes: attaches the Supabase access token,
 * sends/receives JSON, and throws ApiError on non-2xx.
 */
export async function api<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const err = (parsed as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, err ?? { code: "UNKNOWN", message: text || `Request failed (${res.status})` });
  }
  return parsed as T;
}

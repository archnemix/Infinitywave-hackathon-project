import { describe, it, expect } from "vitest";
import {
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  errorStatus,
  isRetryableAiError,
  readFallbackConfig,
  readPrimaryConfig,
} from "@/lib/ai/client";

describe("AI provider configuration (§3)", () => {
  it("returns null when no key is configured", () => {
    expect(readPrimaryConfig({})).toBeNull();
    expect(readPrimaryConfig({ OPENROUTER_API_KEY: "   " })).toBeNull();
  });

  it("falls back to the documented base URL and model", () => {
    const config = readPrimaryConfig({ OPENROUTER_API_KEY: "sk-test" });
    expect(config).not.toBeNull();
    expect(config?.baseURL).toBe(DEFAULT_BASE_URL);
    expect(config?.model).toBe(DEFAULT_MODEL);
    expect(config?.label).toBe("primary");
  });

  it("honours explicit env values", () => {
    const config = readPrimaryConfig({
      OPENROUTER_API_KEY: "sk-test",
      OPENROUTER_BASE_URL: "https://example.test/v1",
      OPENROUTER_MODEL: "vendor/model:free",
    });
    expect(config).toEqual({
      apiKey: "sk-test",
      baseURL: "https://example.test/v1",
      model: "vendor/model:free",
      label: "primary",
    });
  });

  it("only enables the fallback when base URL, key and model are all set", () => {
    expect(readFallbackConfig({})).toBeNull();
    expect(readFallbackConfig({ FALLBACK_AI_KEY: "k" })).toBeNull();
    expect(
      readFallbackConfig({ FALLBACK_AI_KEY: "k", FALLBACK_AI_BASE_URL: "https://f.test/v1" })
    ).toBeNull();
    expect(
      readFallbackConfig({
        FALLBACK_AI_KEY: "k",
        FALLBACK_AI_BASE_URL: "https://f.test/v1",
        FALLBACK_AI_MODEL: "m",
      })
    ).toEqual({
      apiKey: "k",
      baseURL: "https://f.test/v1",
      model: "m",
      label: "fallback",
    });
  });

  it("retries only on rate limits, timeouts and 5xx", () => {
    expect(isRetryableAiError({ status: 429 })).toBe(true);
    expect(isRetryableAiError({ status: 500 })).toBe(true);
    expect(isRetryableAiError({ status: 503 })).toBe(true);
    expect(isRetryableAiError({ status: 408 })).toBe(true);
    expect(isRetryableAiError({ status: 400 })).toBe(false);
    expect(isRetryableAiError({ status: 401 })).toBe(false);
    expect(isRetryableAiError({ name: "APIConnectionTimeoutError" })).toBe(true);
    expect(isRetryableAiError({ code: "ECONNRESET" })).toBe(true);
    expect(isRetryableAiError(null)).toBe(false);
    expect(isRetryableAiError("boom")).toBe(false);
  });

  it("reads the HTTP status of provider errors", () => {
    expect(errorStatus({ status: 502 })).toBe(502);
    expect(errorStatus({})).toBeNull();
    expect(errorStatus(undefined)).toBeNull();
  });
});

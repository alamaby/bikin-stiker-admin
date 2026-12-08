import { describe, expect, it } from "vitest";
import {
  LLM_CONFIG_LIST_COLUMNS,
  LLM_CONFIG_DETAIL_COLUMNS,
  sanitizeLlmConfigRow,
} from "@/lib/llm-config";

describe("LLM config column projections", () => {
  it("LLM_CONFIG_LIST_COLUMNS excludes api_key and includes all required list/grid columns", () => {
    const cols = LLM_CONFIG_LIST_COLUMNS.split(",");
    expect(cols).not.toContain("api_key");
    expect(LLM_CONFIG_LIST_COLUMNS).not.toMatch(/api_?key|secret|token/i);

    const required = [
      "id",
      "provider_name",
      "model_name",
      "label",
      "route_scope",
      "priority",
      "is_active",
      "timeout_ms",
      "fallback_policy",
      "base_url",
      "updated_at",
    ];
    for (const col of required) {
      expect(cols).toContain(col);
    }
  });

  it("LLM_CONFIG_DETAIL_COLUMNS excludes api_key and includes all required detail/form columns", () => {
    const cols = LLM_CONFIG_DETAIL_COLUMNS.split(",");
    expect(cols).not.toContain("api_key");
    expect(LLM_CONFIG_DETAIL_COLUMNS).not.toMatch(/api_?key|secret|token/i);

    const required = [
      "id",
      "provider_name",
      "model_name",
      "label",
      "route_scope",
      "priority",
      "is_active",
      "timeout_ms",
      "fallback_policy",
      "base_url",
      "notes",
      "request_options",
      "created_at",
      "updated_at",
    ];
    for (const col of required) {
      expect(cols).toContain(col);
    }
  });
});

describe("sanitizeLlmConfigRow", () => {
  it("strips api_key and credential-like fields without mutating the input and preserves safe fields", () => {
    const raw = {
      id: "cfg-123",
      provider_name: "openrouter",
      model_name: "flux-1",
      label: "Primary",
      route_scope: "default",
      priority: 1,
      is_active: true,
      timeout_ms: 30000,
      fallback_policy: "retryable_only",
      base_url: "https://example.invalid/v1",
      notes: "Test note",
      request_options: { temperature: 0.7 },
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
      api_key: "dummy-api-key-placeholder",
      webhook_secret: "dummy-secret-placeholder",
      access_token: "dummy-token-placeholder",
    };

    const sanitized = sanitizeLlmConfigRow(raw);

    expect("api_key" in sanitized).toBe(false);
    expect("webhook_secret" in sanitized).toBe(false);
    expect("access_token" in sanitized).toBe(false);

    expect(sanitized).toEqual({
      id: "cfg-123",
      provider_name: "openrouter",
      model_name: "flux-1",
      label: "Primary",
      route_scope: "default",
      priority: 1,
      is_active: true,
      timeout_ms: 30000,
      fallback_policy: "retryable_only",
      base_url: "https://example.invalid/v1",
      notes: "Test note",
      request_options: { temperature: 0.7 },
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    });

    // Original object remains unmutated
    expect(raw.api_key).toBe("dummy-api-key-placeholder");
  });
});

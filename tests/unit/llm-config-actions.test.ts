import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/auth-guard";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({ id: "11111111-1111-4111-8111-000000000001", email: "admin@example.com" })),
}));

const updateMock = vi.fn();
let capturedUpdate: Record<string, unknown> | null = null;

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      update: (payload: Record<string, unknown>) => {
        capturedUpdate = payload;
        return { eq: vi.fn(() => updateMock()) };
      },
    })),
  })),
}));

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const VALID = {
  id: "11111111-1111-4111-8111-111111111111",
  provider_name: "pixazo",
  route_scope: "default",
  model_name: "flux-1-schnell",
  base_url: "https://example.com",
  label: "Pixazo",
  priority: "2",
  timeout_ms: "90000",
  fallback_policy: "always",
  is_active: "on",
  notes: "n",
  request_options: '{"temperature":0.7}',
  api_key: "secret-key",
};

beforeEach(() => {
  vi.clearAllMocks();
  capturedUpdate = null;
  updateMock.mockResolvedValue({ error: null });
  vi.mocked(requireAdmin).mockResolvedValue({
    id: "11111111-1111-4111-8111-000000000001",
    email: "admin@example.com",
  } as never);
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret-key";
});

describe("updateLlmConfigWithState", () => {
  it("returns success, maps the payload, and revalidates page paths", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData(VALID));
    expect(res).toEqual({ success: true, message: "Konfigurasi berhasil disimpan" });
    expect(updateMock).toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/llm-config", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/llm-config/[id]", "page");
  });

  it("rejects invalid UUID id", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, id: "cfg-1" }));
    expect(res).toEqual({ success: false, message: "Invalid id" });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects invalid route_scope", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, route_scope: "nope" }));
    expect(res).toEqual({ success: false, message: "Invalid route_scope" });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects invalid fallback_policy", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, fallback_policy: "maybe" }));
    expect(res).toEqual({ success: false, message: "Invalid fallback_policy" });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects private or HTTP base_url", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    for (const badUrl of ["http://api.openai.com/v1", "https://127.0.0.1/v1", "https://169.254.169.254/latest"]) {
      const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, base_url: badUrl }));
      expect(res.success).toBe(false);
      expect(res.message).toContain("Invalid base_url");
    }
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("omits blank priority and timeout_ms instead of coercing to 0", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState(
      { success: false, message: "" },
      formData({ ...VALID, priority: "", timeout_ms: "  " }),
    );
    expect(res.success).toBe(true);
    expect(capturedUpdate).not.toBeNull();
    expect("priority" in (capturedUpdate ?? {})).toBe(false);
    expect("timeout_ms" in (capturedUpdate ?? {})).toBe(false);
  });

  it("clears notes to null when submitted empty", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, notes: "   " }));
    expect(res.success).toBe(true);
    expect(capturedUpdate?.notes).toBeNull();
  });

  it("rejects malformed or non-object request_options JSON", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const malformed = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, request_options: "{nope" }));
    expect(malformed).toEqual({ success: false, message: "request_options must be valid JSON" });

    const arrayJson = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, request_options: "[1,2]" }));
    expect(arrayJson.success).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("requires an id", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, id: "" }));
    expect(res).toEqual({ success: false, message: "Missing id" });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects unauthorized callers when requireAdmin throws", async () => {
    vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Unauthorized: Sesi tidak valid"));
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData(VALID));
    expect(res.success).toBe(false);
    expect(res.message).toContain("Unauthorized");
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("sanitizes Supabase errors without leaking raw message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    updateMock.mockResolvedValue({ error: { message: "db down" } });
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData(VALID));
    expect(res).toEqual({ success: false, message: "Gagal menyimpan konfigurasi" });
    expect(res.message).not.toContain("db down");
    errSpy.mockRestore();
  });

  it("omits empty api_key so the stored key is never blanked", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, api_key: "   " }));
    expect(res.success).toBe(true);
    expect(capturedUpdate).not.toBeNull();
    expect("api_key" in (capturedUpdate ?? {})).toBe(false);
  });

  it("accepts checkbox 'true' for is_active", async () => {
    const { updateLlmConfigWithState } = await import("@/app/[locale]/(admin)/llm-config/actions");
    const res = await updateLlmConfigWithState({ success: false, message: "" }, formData({ ...VALID, is_active: "true" }));
    expect(res.success).toBe(true);
    expect((capturedUpdate ?? {}).is_active).toBe(true);
  });
});

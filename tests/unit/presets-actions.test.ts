import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/auth-guard";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({ id: "11111111-1111-4111-8111-000000000001", email: "admin@example.com" })),
}));

// Chainable Supabase stub: .from() -> table builder whose terminal method
// resolves { error: null } (or a configured error).
const terminalMocks = {
  upsert: vi.fn(),
  delete: vi.fn(),
  update: vi.fn(),
};

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      upsert: terminalMocks.upsert,
      delete: () => ({ eq: vi.fn(() => terminalMocks.delete()) }),
      update: () => ({ eq: vi.fn(() => terminalMocks.update()) }),
    })),
  })),
}));

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const VALID = {
  id: "kawaii",
  label: "Kawaii",
  description: "Cute",
  emoji: "🎨",
  style_descriptor: "kawaii cute pastel",
  reasoning_guidance: "keep pastel",
  required_role: "free",
  sort_order: "10",
  is_active: "on",
  cost_override: "2",
  valid_from: "2026-09-01T00:00",
  valid_until: "2026-10-01T00:00",
};

beforeEach(() => {
  vi.clearAllMocks();
  terminalMocks.upsert.mockResolvedValue({ error: null });
  terminalMocks.delete.mockResolvedValue({ error: null });
  vi.mocked(requireAdmin).mockResolvedValue({
    id: "11111111-1111-4111-8111-000000000001",
    email: "admin@example.com",
  } as never);
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret-key";
});

describe("upsertPresetWithState", () => {
  it("returns success, maps the payload, and revalidates page paths", async () => {
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await upsertPresetWithState({ success: false, message: "" }, formData(VALID));
    expect(res).toEqual({ success: true, message: "Preset berhasil disimpan" });
    const payload = terminalMocks.upsert.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      id: "kawaii",
      label: "Kawaii",
      emoji: "🎨",
      required_role: "free",
      sort_order: 10,
      is_active: true,
      cost_override: 2,
    });
    expect(typeof payload.valid_from).toBe("string");
    expect(typeof payload.valid_until).toBe("string");
    expect(typeof payload.updated_at).toBe("string");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/presets", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/presets/[id]", "page");
  });

  it("nulls optional empties and defaults blank sort_order to 100 and whitespace cost_override to null", async () => {
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await upsertPresetWithState(
      { success: false, message: "" },
      formData({ id: "x", label: "X", style_descriptor: "s", sort_order: "", cost_override: "   " }),
    );
    expect(res.success).toBe(true);
    const payload = terminalMocks.upsert.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.emoji).toBeNull();
    expect(payload.reasoning_guidance).toBeNull();
    expect(payload.sort_order).toBe(100);
    expect(payload.is_active).toBe(false);
    expect(payload.cost_override).toBeNull();
    expect(payload.valid_from).toBeNull();
  });

  it("rejects non-numeric sort_order, non-numeric cost_override, and invalid required_role", async () => {
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");

    const badSort = await upsertPresetWithState(
      { success: false, message: "" },
      formData({ ...VALID, sort_order: "abc" }),
    );
    expect(badSort.success).toBe(false);

    const badCost = await upsertPresetWithState(
      { success: false, message: "" },
      formData({ ...VALID, cost_override: "abc" }),
    );
    expect(badCost.success).toBe(false);

    const badRole = await upsertPresetWithState(
      { success: false, message: "" },
      formData({ ...VALID, required_role: "admin" }),
    );
    expect(badRole.success).toBe(false);
    expect(terminalMocks.upsert).not.toHaveBeenCalled();
  });

  it("converts WIB local date (with and without seconds) to UTC ISO string properly", async () => {
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    await upsertPresetWithState(
      { success: false, message: "" },
      formData({ ...VALID, valid_from: "2026-09-01T07:00", valid_until: "2026-09-01T07:00:30" }),
    );
    const payload = terminalMocks.upsert.mock.calls[0][0] as Record<string, unknown>;
    // 07:00 WIB (+7) is 00:00 UTC
    expect(payload.valid_from).toBe("2026-09-01T00:00:00.000Z");
    expect(payload.valid_until).toBe("2026-09-01T00:00:30.000Z");
  });

  it("rejects valid_until <= valid_from", async () => {
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await upsertPresetWithState(
      { success: false, message: "" },
      formData({ ...VALID, valid_from: "2026-10-01T00:00", valid_until: "2026-09-01T00:00" }),
    );
    expect(res.success).toBe(false);
    expect(res.message).toContain("valid_until");
    expect(terminalMocks.upsert).not.toHaveBeenCalled();
  });

  it("returns failure when required fields are missing", async () => {
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await upsertPresetWithState({ success: false, message: "" }, formData({ id: "", label: "", style_descriptor: "" }));
    expect(res.success).toBe(false);
    expect(res.message).toContain("Missing required fields");
    expect(terminalMocks.upsert).not.toHaveBeenCalled();
  });

  it("rejects unauthorized callers when requireAdmin throws", async () => {
    vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Forbidden: Akun tidak memiliki hak akses admin"));
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await upsertPresetWithState({ success: false, message: "" }, formData(VALID));
    expect(res.success).toBe(false);
    expect(res.message).toContain("Forbidden");
    expect(terminalMocks.upsert).not.toHaveBeenCalled();
  });

  it("sanitizes Supabase errors without leaking raw DB message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    terminalMocks.upsert.mockResolvedValue({ error: { message: "db down" } });
    const { upsertPresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await upsertPresetWithState({ success: false, message: "" }, formData(VALID));
    expect(res).toEqual({ success: false, message: "Gagal menyimpan preset" });
    expect(res.message).not.toContain("db down");
    errSpy.mockRestore();
  });
});

describe("deletePresetWithState", () => {
  it("returns success, reports the id, and revalidates page paths", async () => {
    const { deletePresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await deletePresetWithState({ success: false, message: "" }, formData({ id: "kawaii" }));
    expect(res).toEqual({ success: true, message: 'Preset "kawaii" dihapus' });
    expect(terminalMocks.delete).toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/presets", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/presets/[id]", "page");
  });

  it("returns failure when id is missing or invalid", async () => {
    const { deletePresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const missing = await deletePresetWithState({ success: false, message: "" }, formData({ id: "" }));
    expect(missing.success).toBe(false);
    expect(missing.message).toContain("Missing id");

    const invalid = await deletePresetWithState({ success: false, message: "" }, formData({ id: "../etc/passwd" }));
    expect(invalid.success).toBe(false);
    expect(invalid.message).toBe("Invalid id");
  });

  it("sanitizes Supabase delete errors without leaking raw DB message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    terminalMocks.delete.mockResolvedValue({ error: { message: "db down" } });
    const { deletePresetWithState } = await import("@/app/[locale]/(admin)/presets/actions");
    const res = await deletePresetWithState({ success: false, message: "" }, formData({ id: "kawaii" }));
    expect(res).toEqual({ success: false, message: "Gagal menghapus preset" });
    expect(res.message).not.toContain("db down");
    errSpy.mockRestore();
  });
});

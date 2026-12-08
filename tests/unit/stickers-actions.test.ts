import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/auth-guard";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({ id: "11111111-1111-4111-8111-000000000001", email: "admin@example.com" })),
}));

// Mirrors Supabase chain: from(table).update(payload).eq(col, val) -> { error }
const fromMock = vi.fn();
const updateMock = vi.fn();
const eqMock = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: (...args: unknown[]) => fromMock(...args),
  })),
}));

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const STICKER_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.clearAllMocks();
  eqMock.mockResolvedValue({ error: null });
  updateMock.mockReturnValue({ eq: eqMock });
  fromMock.mockReturnValue({ update: updateMock });
  vi.mocked(requireAdmin).mockResolvedValue({
    id: "11111111-1111-4111-8111-000000000001",
    email: "admin@example.com",
  } as never);
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret-key";
});

describe("flagStickerWithState", () => {
  it("returns success, flags with reason, and revalidates page paths", async () => {
    const { flagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID, reason: "offensive content" }),
    );
    expect(res).toEqual({
      success: true,
      message: "Stiker ditandai tidak pantas",
    });
    expect(fromMock).toHaveBeenCalledWith("sticker_generations");
    expect(updateMock).toHaveBeenCalledOnce();
    const payload = updateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      is_flagged: true,
      flag_reason: "offensive content",
    });
    expect(typeof payload.flagged_at).toBe("string");
    expect(eqMock).toHaveBeenCalledWith("id", STICKER_ID);
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/stickers", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/stickers/[id]", "page");
  });

  it("returns success without reason when empty", async () => {
    const { flagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID }),
    );
    expect(res.success).toBe(true);
    const payload = updateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.flag_reason).toBeNull();
  });

  it("returns failure when id is missing or invalid UUID", async () => {
    const { flagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const missing = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: "" }),
    );
    expect(missing.success).toBe(false);
    expect(missing.message).toContain("Missing id");

    const invalid = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: "sticker-123" }),
    );
    expect(invalid).toEqual({ success: false, message: "Invalid id" });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("rejects reason longer than 500 characters", async () => {
    const { flagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID, reason: "x".repeat(501) }),
    );
    expect(res.success).toBe(false);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("rejects unauthorized callers when requireAdmin throws", async () => {
    vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Unauthorized: Sesi tidak valid"));
    const { flagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID, reason: "bad" }),
    );
    expect(res.success).toBe(false);
    expect(res.message).toContain("Unauthorized");
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("sanitizes Supabase errors without leaking raw DB message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    eqMock.mockResolvedValue({ error: { message: "db down" } });
    const { flagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await flagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID, reason: "bad" }),
    );
    expect(res).toEqual({ success: false, message: "Gagal menandai stiker" });
    expect(res.message).not.toContain("db down");
    errSpy.mockRestore();
  });
});

describe("unflagStickerWithState", () => {
  it("returns success, unflags, and revalidates page paths", async () => {
    const { unflagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await unflagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID }),
    );
    expect(res).toEqual({
      success: true,
      message: "Tanda tidak pantas dicabut",
    });
    const payload = updateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toEqual(
      expect.objectContaining({
        is_flagged: false,
        flagged_at: null,
        flag_reason: null,
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/stickers", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/stickers/[id]", "page");
  });

  it("rejects invalid UUID", async () => {
    const { unflagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await unflagStickerWithState(
      { success: false, message: "" },
      formData({ id: "not-a-uuid" }),
    );
    expect(res).toEqual({ success: false, message: "Invalid id" });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("sanitizes Supabase errors without leaking raw DB message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    eqMock.mockResolvedValue({ error: { message: "db down" } });
    const { unflagStickerWithState } = await import(
      "@/app/[locale]/(admin)/stickers/actions"
    );
    const res = await unflagStickerWithState(
      { success: false, message: "" },
      formData({ id: STICKER_ID }),
    );
    expect(res).toEqual({ success: false, message: "Gagal mencabut tanda" });
    expect(res.message).not.toContain("db down");
    errSpy.mockRestore();
  });
});

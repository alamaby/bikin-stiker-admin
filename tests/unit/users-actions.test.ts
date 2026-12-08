import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/auth-guard";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const updateUserByIdMock = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: {
      admin: {
        updateUserById: updateUserByIdMock,
      },
    },
  })),
}));

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TARGET_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let mockAdminUser: { id: string; email: string } = {
  id: ADMIN_ID,
  email: "admin@example.com",
};

vi.mock("@/lib/supabase/auth-guard", () => ({
  requireAdmin: vi.fn(async () => mockAdminUser),
}));

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  updateUserByIdMock.mockResolvedValue({ error: null });
  mockAdminUser = { id: ADMIN_ID, email: "admin@example.com" };
  vi.mocked(requireAdmin).mockImplementation(async () => mockAdminUser as never);
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-secret";
});

describe("suspendUser", () => {
  it("successfully suspends a target user and revalidates page paths", async () => {
    const { suspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const res = await suspendUser(
      { success: false, message: "" },
      formData({ id: TARGET_ID, reason: "Spamming" }),
    );
    expect(res).toEqual({ success: true, message: "Pengguna berhasil disuspend" });
    expect(updateUserByIdMock).toHaveBeenCalledWith(
      TARGET_ID,
      expect.objectContaining({
        ban_duration: "87600h",
        user_metadata: { suspend_reason: "Spamming" },
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/users/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/users", "page");
  });

  it("prevents admin from suspending their own account", async () => {
    const { suspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const res = await suspendUser(
      { success: false, message: "" },
      formData({ id: ADMIN_ID, reason: "Test self" }),
    );
    expect(res.success).toBe(false);
    expect(res.message).toContain("Tidak dapat men-suspend akun sendiri");
    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });

  it("fails when id is missing or invalid UUID", async () => {
    const { suspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const missing = await suspendUser(
      { success: false, message: "" },
      formData({ id: "" }),
    );
    expect(missing.success).toBe(false);
    expect(missing.message).toContain("Missing id");

    const invalid = await suspendUser(
      { success: false, message: "" },
      formData({ id: "target-user-456" }),
    );
    expect(invalid).toEqual({ success: false, message: "Invalid id" });
    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });

  it("rejects unauthorized callers when requireAdmin throws", async () => {
    vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Unauthorized: Sesi tidak valid"));
    const { suspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const res = await suspendUser(
      { success: false, message: "" },
      formData({ id: TARGET_ID, reason: "Spamming" }),
    );
    expect(res.success).toBe(false);
    expect(res.message).toContain("Unauthorized");
    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });

  it("sanitizes Auth errors without leaking raw message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    updateUserByIdMock.mockResolvedValue({ error: { message: "raw auth error" } });
    const { suspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const res = await suspendUser(
      { success: false, message: "" },
      formData({ id: TARGET_ID, reason: "Spamming" }),
    );
    expect(res).toEqual({ success: false, message: "Gagal suspend pengguna" });
    expect(res.message).not.toContain("raw auth error");
    errSpy.mockRestore();
  });
});

describe("unsuspendUser", () => {
  it("successfully unsuspends a user and revalidates page paths", async () => {
    const { unsuspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const res = await unsuspendUser(
      { success: false, message: "" },
      formData({ id: TARGET_ID }),
    );
    expect(res).toEqual({ success: true, message: "Suspend dicabut, pengguna aktif kembali" });
    expect(updateUserByIdMock).toHaveBeenCalledWith(
      TARGET_ID,
      expect.objectContaining({
        ban_duration: "none",
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/users/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/[locale]/users", "page");
  });

  it("fails when id is missing or invalid UUID", async () => {
    const { unsuspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const missing = await unsuspendUser(
      { success: false, message: "" },
      formData({ id: "" }),
    );
    expect(missing.success).toBe(false);
    expect(missing.message).toContain("Missing id");

    const invalid = await unsuspendUser(
      { success: false, message: "" },
      formData({ id: "not-a-uuid" }),
    );
    expect(invalid).toEqual({ success: false, message: "Invalid id" });
    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });

  it("sanitizes Auth errors without leaking raw message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    updateUserByIdMock.mockResolvedValue({ error: { message: "raw auth error" } });
    const { unsuspendUser } = await import("@/app/[locale]/(admin)/users/[id]/actions");
    const res = await unsuspendUser(
      { success: false, message: "" },
      formData({ id: TARGET_ID }),
    );
    expect(res).toEqual({ success: false, message: "Gagal mencabut suspend" });
    expect(res.message).not.toContain("raw auth error");
    errSpy.mockRestore();
  });
});

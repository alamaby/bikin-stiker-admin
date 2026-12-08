"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/auth-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { createAdminServiceClient } from "@/lib/supabase/admin-client";

export type ActionState = { success: boolean; message: string };

export async function suspendUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!id) return { success: false, message: "Missing id" };
  try {
    const adminUser = await requireAdmin();
    if (adminUser.id === id) {
      return { success: false, message: "Tidak dapat men-suspend akun sendiri" };
    }
    const supabase = await createServiceClient();
    // Ban for 10 years (87600h) as "suspend indefinitely"
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.auth.admin.updateUserById(id, { ban_duration: "87600h", user_metadata: { suspend_reason: reason || undefined } } as any);
    if (error) throw new Error(error.message);
    // Also mark profile? optional
    revalidatePath(`/[locale]/users/${id}`);
    revalidatePath("/[locale]/users");
    return { success: true, message: "Pengguna berhasil disuspend" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal suspend";
    return { success: false, message: msg };
  }
}

export async function unsuspendUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { success: false, message: "Missing id" };
  try {
    const supabase = await createAdminServiceClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.auth.admin.updateUserById(id, { ban_duration: "none" } as any);
    if (error) throw new Error(error.message);
    revalidatePath(`/[locale]/users/${id}`);
    revalidatePath("/[locale]/users");
    return { success: true, message: "Suspend dicabut, pengguna aktif kembali" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal unsuspend";
    return { success: false, message: msg };
  }
}

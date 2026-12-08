"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/auth-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { createAdminServiceClient } from "@/lib/supabase/admin-client";
import {
  ActionInternalError,
  handleActionError,
  parseOptionalReason,
  parseUuidOrThrow,
  type ActionState,
} from "@/lib/validation";

export type { ActionState } from "@/lib/validation";

export async function suspendUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const adminUser = await requireAdmin();
    const id = parseUuidOrThrow(formData.get("id"));
    const reason = parseOptionalReason(formData.get("reason"));
    if (adminUser.id === id) {
      return { success: false, message: "Tidak dapat men-suspend akun sendiri" };
    }
    const supabase = await createServiceClient();
    // Ban for 10 years (87600h) as "suspend indefinitely"
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.auth.admin.updateUserById(id, { ban_duration: "87600h", user_metadata: { suspend_reason: reason || undefined } } as any);
    if (error) {
      console.error("[users] suspend failed:", error.message);
      throw new ActionInternalError("Gagal suspend pengguna");
    }
    revalidatePath("/[locale]/users/[id]", "page");
    revalidatePath("/[locale]/users", "page");
    return { success: true, message: "Pengguna berhasil disuspend" };
  } catch (e) {
    return handleActionError(e, "[users] suspend failed:", "Gagal suspend pengguna");
  }
}

export async function unsuspendUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const supabase = await createAdminServiceClient();
    const id = parseUuidOrThrow(formData.get("id"));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.auth.admin.updateUserById(id, { ban_duration: "none" } as any);
    if (error) {
      console.error("[users] unsuspend failed:", error.message);
      throw new ActionInternalError("Gagal mencabut suspend");
    }
    revalidatePath("/[locale]/users/[id]", "page");
    revalidatePath("/[locale]/users", "page");
    return { success: true, message: "Suspend dicabut, pengguna aktif kembali" };
  } catch (e) {
    return handleActionError(e, "[users] unsuspend failed:", "Gagal mencabut suspend");
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { createAdminServiceClient } from "@/lib/supabase/admin-client";
import {
  ActionInternalError,
  handleActionError,
  parseOptionalReason,
  parseUuidOrThrow,
  type ActionState,
} from "@/lib/validation";

export type { ActionState } from "@/lib/validation";

export async function flagStickerWithState(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const supabase = await createAdminServiceClient();
    const id = parseUuidOrThrow(formData.get("id"));
    const reason = parseOptionalReason(formData.get("reason"));
    const { error } = await supabase
      .from("sticker_generations")
      .update({ is_flagged: true, flagged_at: new Date().toISOString(), flag_reason: reason })
      .eq("id", id);
    if (error) {
      console.error("[stickers] flag failed:", error.message);
      throw new ActionInternalError("Gagal menandai stiker");
    }
    revalidatePath("/[locale]/stickers", "page");
    revalidatePath("/[locale]/stickers/[id]", "page");
    return { success: true, message: "Stiker ditandai tidak pantas" };
  } catch (e) {
    return handleActionError(e, "[stickers] flag failed:", "Gagal menandai stiker");
  }
}

export async function unflagStickerWithState(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const supabase = await createAdminServiceClient();
    const id = parseUuidOrThrow(formData.get("id"));
    const { error } = await supabase
      .from("sticker_generations")
      .update({ is_flagged: false, flagged_at: null, flag_reason: null })
      .eq("id", id);
    if (error) {
      console.error("[stickers] unflag failed:", error.message);
      throw new ActionInternalError("Gagal mencabut tanda");
    }
    revalidatePath("/[locale]/stickers", "page");
    revalidatePath("/[locale]/stickers/[id]", "page");
    return { success: true, message: "Tanda tidak pantas dicabut" };
  } catch (e) {
    return handleActionError(e, "[stickers] unflag failed:", "Gagal mencabut tanda");
  }
}

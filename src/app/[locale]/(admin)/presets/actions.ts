"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminServiceClient } from "@/lib/supabase/admin-client";
import {
  ActionInternalError,
  ValidationError,
  handleActionError,
  optionalBoundedInt,
  parseWibToUtcIso,
  presetSlugSchema,
  type ActionState,
} from "@/lib/validation";

export type { ActionState } from "@/lib/validation";

const requiredRoleSchema = z.enum(["guest", "free", "plus"]);

async function doUpsert(formData: FormData) {
  const supabase = await createAdminServiceClient();
  const id = String(formData.get("id") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const emoji = String(formData.get("emoji") ?? "").trim() || null;
  const style_descriptor = String(formData.get("style_descriptor") ?? "").trim();
  const reasoning_guidance = String(formData.get("reasoning_guidance") ?? "").trim() || null;

  if (!id || !label || !style_descriptor) {
    throw new ValidationError("Missing required fields (id/label/style_descriptor)");
  }
  if (!presetSlugSchema.safeParse(id).success) {
    throw new ValidationError("Invalid id");
  }

  const required_role_raw = String(formData.get("required_role") ?? "free").trim() || "free";
  if (!requiredRoleSchema.safeParse(required_role_raw).success) {
    throw new ValidationError("Invalid required_role");
  }
  const required_role = required_role_raw;

  const sort_order = optionalBoundedInt(formData.get("sort_order"), 0, 10000, "sort_order") ?? 100;
  const is_active = formData.get("is_active") === "on";
  const cost_override = optionalBoundedInt(formData.get("cost_override"), 0, 1000, "cost_override") ?? null;

  const valid_from_raw = formData.get("valid_from");
  const valid_until_raw = formData.get("valid_until");
  const valid_from = parseWibToUtcIso(valid_from_raw ? String(valid_from_raw) : null);
  const valid_until = parseWibToUtcIso(valid_until_raw ? String(valid_until_raw) : null);
  if (valid_from && valid_until && new Date(valid_until).getTime() <= new Date(valid_from).getTime()) {
    throw new ValidationError("valid_until harus lebih besar dari valid_from");
  }

  const payload: Record<string, unknown> = {
    id,
    label,
    description: description || label,
    emoji,
    style_descriptor,
    reasoning_guidance,
    required_role,
    sort_order,
    is_active,
    cost_override,
    valid_from,
    valid_until,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("sticker_presets").upsert(payload, { onConflict: "id" });
  if (error) {
    console.error("[presets] upsert failed:", error.message);
    throw new ActionInternalError("Gagal menyimpan preset");
  }
  revalidatePath("/[locale]/presets", "page");
  revalidatePath("/[locale]/presets/[id]", "page");
}

export async function upsertPresetWithState(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await doUpsert(formData);
    return { success: true, message: "Preset berhasil disimpan" };
  } catch (e) {
    return handleActionError(e, "[presets] upsert failed:", "Gagal menyimpan preset");
  }
}

async function doDelete(id: string) {
  const supabase = await createAdminServiceClient();
  if (!id) throw new ValidationError("Missing id");
  if (!presetSlugSchema.safeParse(id).success) throw new ValidationError("Invalid id");
  const { error } = await supabase.from("sticker_presets").delete().eq("id", id);
  if (error) {
    console.error("[presets] delete failed:", error.message);
    throw new ActionInternalError("Gagal menghapus preset");
  }
  revalidatePath("/[locale]/presets", "page");
  revalidatePath("/[locale]/presets/[id]", "page");
}

export async function deletePresetWithState(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim();
  try {
    await doDelete(id);
    return { success: true, message: `Preset "${id}" dihapus` };
  } catch (e) {
    return handleActionError(e, "[presets] delete failed:", "Gagal menghapus preset");
  }
}

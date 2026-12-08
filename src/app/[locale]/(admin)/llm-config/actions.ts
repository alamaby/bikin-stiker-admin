"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminServiceClient } from "@/lib/supabase/admin-client";
import {
  ActionInternalError,
  ValidationError,
  handleActionError,
  isSafeExternalHttpsUrl,
  optionalBoundedInt,
  parseUuidOrThrow,
  type ActionState,
} from "@/lib/validation";

export type { ActionState } from "@/lib/validation";

const routeScopeSchema = z.enum(["default", "experiment", "reasoning"]);
const fallbackPolicySchema = z.enum(["retryable_only", "always", "never"]);

async function doUpdate(formData: FormData): Promise<void> {
  const supabase = await createAdminServiceClient();
  const id = parseUuidOrThrow(formData.get("id"));
  const priority = optionalBoundedInt(formData.get("priority"), 0, 1000, "priority");
  const is_active = formData.get("is_active") === "on" || formData.get("is_active") === "true";
  const timeout_ms = optionalBoundedInt(formData.get("timeout_ms"), 1000, 600000, "timeout_ms");

  const route_scope_raw = String(formData.get("route_scope") ?? "").trim();
  if (route_scope_raw && !routeScopeSchema.safeParse(route_scope_raw).success) {
    throw new ValidationError("Invalid route_scope");
  }
  const route_scope = route_scope_raw || undefined;

  const fallback_policy_raw = String(formData.get("fallback_policy") ?? "").trim();
  if (fallback_policy_raw && !fallbackPolicySchema.safeParse(fallback_policy_raw).success) {
    throw new ValidationError("Invalid fallback_policy");
  }
  const fallback_policy = fallback_policy_raw || undefined;

  const api_key = String(formData.get("api_key") ?? "").trim();
  const base_url = String(formData.get("base_url") ?? "").trim();
  if (base_url && !isSafeExternalHttpsUrl(base_url)) {
    throw new ValidationError("Invalid base_url: must be a public HTTPS URL");
  }

  const model_name = String(formData.get("model_name") ?? "").trim() || undefined;
  const provider_name = String(formData.get("provider_name") ?? "").trim() || undefined;
  const label = String(formData.get("label") ?? "").trim() || undefined;
  const notes = formData.has("notes")
    ? String(formData.get("notes") ?? "").trim() || null
    : undefined;

  let request_options: Record<string, unknown> | undefined;
  if (formData.has("request_options")) {
    const request_options_raw = String(formData.get("request_options") ?? "").trim();
    if (request_options_raw) {
      if (request_options_raw.length > 32 * 1024) {
        throw new ValidationError("request_options exceeds 32 KB limit");
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(request_options_raw);
      } catch {
        throw new ValidationError("request_options must be valid JSON");
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new ValidationError("request_options must be a JSON object");
      }
      request_options = parsed as Record<string, unknown>;
    }
  }

  const update: Record<string, unknown> = {
    priority,
    is_active,
    timeout_ms,
    fallback_policy,
    base_url: base_url || undefined,
    model_name,
    provider_name,
    route_scope,
    label,
    notes,
    request_options,
    updated_at: new Date().toISOString(),
  };
  if (api_key) update.api_key = api_key;
  Object.keys(update).forEach((k) => update[k] === undefined && delete update[k]);

  const { error } = await supabase.from("image_generation_configs").update(update).eq("id", id);
  if (error) {
    console.error("[llm-config] update failed:", error.message);
    throw new ActionInternalError("Gagal menyimpan konfigurasi");
  }
  revalidatePath("/[locale]/llm-config", "page");
  revalidatePath("/[locale]/llm-config/[id]", "page");
}

export async function updateLlmConfigWithState(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await doUpdate(formData);
    return { success: true, message: "Konfigurasi berhasil disimpan" };
  } catch (e) {
    return handleActionError(e, "[llm-config] update failed:", "Gagal menyimpan konfigurasi");
  }
}

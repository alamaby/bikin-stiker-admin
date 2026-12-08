// Replace-only credential policy: upstream provider `api_key` values in
// `image_generation_configs` are write-only from the admin UI. They must never
// be selected from the database, passed into RSC/client props, or rendered in DOM.

export const LLM_CONFIG_LIST_COLUMNS =
  "id,provider_name,model_name,label,route_scope,priority,is_active,timeout_ms,fallback_policy,base_url,updated_at" as const;

export const LLM_CONFIG_DETAIL_COLUMNS =
  "id,provider_name,model_name,label,route_scope,priority,is_active,timeout_ms,fallback_policy,base_url,notes,request_options,created_at,updated_at" as const;

export type SafeLlmConfigListItem = {
  id: string;
  provider_name: string;
  model_name: string;
  label: string | null;
  route_scope: string;
  priority: number;
  is_active: boolean;
  timeout_ms: number;
  fallback_policy: string;
  base_url: string | null;
  updated_at: string | null;
  api_key?: never;
};

export type SafeLlmConfigDetail = SafeLlmConfigListItem & {
  notes: string | null;
  request_options: Record<string, unknown> | null;
  created_at: string | null;
};

const SENSITIVE_KEY_PATTERN = /secret|api_?key|token/i;

/**
 * Defense-in-depth sanitizer that strips `api_key` (and any other credential-like
 * keys) before config rows are serialized to RSC payloads, client props, or DOM.
 */
export function sanitizeLlmConfigRow<T extends Record<string, unknown>>(row: T): Omit<T, "api_key"> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "api_key" || SENSITIVE_KEY_PATTERN.test(key)) continue;
    safe[key] = value;
  }
  return safe as Omit<T, "api_key">;
}

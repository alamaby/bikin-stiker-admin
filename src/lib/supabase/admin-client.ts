import "server-only";
import { requireAdmin } from "./auth-guard";
import { createServiceClient, tryCreateServiceClient } from "./server";

// Defense-in-depth: every service-role client (which bypasses Supabase RLS)
// must verify an authenticated, whitelisted admin session before creation.
export async function createAdminServiceClient() {
  await requireAdmin();
  return createServiceClient();
}

export async function tryCreateAdminServiceClient() {
  await requireAdmin();
  return tryCreateServiceClient();
}

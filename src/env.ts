import "server-only";
import { z } from "zod";
import { isAllowedAdminEmail, parseAdminEmails } from "@/lib/auth-helpers";

const envSchema = z.object({
  SUPABASE_URL: z.string().min(1, "SUPABASE_URL required").url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20).optional(),
  SUPABASE_ANON_KEY: z.string().min(20).optional(),
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  ADMIN_EMAILS: z.string().min(1, "ADMIN_EMAILS required"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20).optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20).optional(),
});

function getEnv() {
  const raw = {
    SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ADMIN_EMAILS: process.env.ADMIN_EMAILS,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    // In build time allow missing env for static generation – log only in dev
    if (process.env.NODE_ENV !== "production" || process.env.CI) {
      console.warn("Env validation warning:", parsed.error.flatten().fieldErrors);
    }
    // Fail-closed: never fall back to hardcoded admin emails when ADMIN_EMAILS is unset
    return {
      ...raw,
      SUPABASE_URL: raw.SUPABASE_URL ?? "https://placeholder.supabase.co",
      ADMIN_EMAILS: raw.ADMIN_EMAILS ?? "",
    } as z.infer<typeof envSchema>;
  }
  return parsed.data;
}

export const env = getEnv();

export function getAnonKey(): string {
  const k = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY ?? "";
  if (!k) throw new Error("Missing SUPABASE_PUBLISHABLE_KEY or SUPABASE_ANON_KEY");
  return k;
}

export function getServiceRoleKey(): string | null {
  return env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY ?? null;
}

export function getAdminEmails(): string[] {
  return parseAdminEmails(env.ADMIN_EMAILS);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return isAllowedAdminEmail(email, env.ADMIN_EMAILS);
}

// Business rule: fail closed on empty/unset allowlist and normalize case/whitespace
// so only explicitly whitelisted admin addresses can access the portal.
export function parseAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedAdminEmail(
  email: string | null | undefined,
  allowlistRaw: string | undefined,
): boolean {
  if (!email) return false;
  return parseAdminEmails(allowlistRaw).includes(email.trim().toLowerCase());
}

// Business rule: post-login `next` redirects must remain strictly same-origin relative
// paths to prevent open-redirect phishing after authentication succeeds.
export function sanitizeRedirectPath(
  target: string | null | undefined,
  fallback: string,
): string {
  const trimmed = (target ?? "").trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return trimmed;
}

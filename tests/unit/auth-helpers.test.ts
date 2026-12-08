import { describe, expect, it } from "vitest";
import {
  isAllowedAdminEmail,
  parseAdminEmails,
  sanitizeRedirectPath,
} from "@/lib/auth-helpers";

describe("parseAdminEmails & isAllowedAdminEmail", () => {
  it("returns empty array when allowlist is undefined or empty", () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails("")).toEqual([]);
    expect(parseAdminEmails("   ,  ")).toEqual([]);
  });

  it("normalizes whitespace and case", () => {
    expect(parseAdminEmails(" Admin@Example.com , OTHER@example.com ")).toEqual([
      "admin@example.com",
      "other@example.com",
    ]);
    expect(isAllowedAdminEmail("  ADMIN@example.com ", "admin@example.com")).toBe(true);
  });

  it("fails closed when allowlist is unset or email is missing/non-admin", () => {
    expect(isAllowedAdminEmail("admin@example.com", undefined)).toBe(false);
    expect(isAllowedAdminEmail("admin@example.com", "")).toBe(false);
    expect(isAllowedAdminEmail(null, "admin@example.com")).toBe(false);
    expect(isAllowedAdminEmail(undefined, "admin@example.com")).toBe(false);
    expect(isAllowedAdminEmail("stranger@example.com", "admin@example.com")).toBe(false);
  });
});

describe("sanitizeRedirectPath", () => {
  const fallback = "/id";

  it("accepts valid same-origin relative paths", () => {
    expect(sanitizeRedirectPath("/id/users", fallback)).toBe("/id/users");
    expect(sanitizeRedirectPath("/en/stickers?status=failed", fallback)).toBe(
      "/en/stickers?status=failed",
    );
    expect(sanitizeRedirectPath("  /id/presets/v1.0  ", fallback)).toBe("/id/presets/v1.0");
  });

  it("rejects external URLs, protocol-relative, backslashes, schemes, empties, and control chars", () => {
    expect(sanitizeRedirectPath("https://evil.com", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("//evil.com", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("/\\evil.com", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("javascript:alert(1)", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("   ", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath(null, fallback)).toBe(fallback);
    expect(sanitizeRedirectPath(undefined, fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("/id/users\nSet-Cookie: a=b", fallback)).toBe(fallback);
    expect(sanitizeRedirectPath("/id/users\x00", fallback)).toBe(fallback);
  });
});

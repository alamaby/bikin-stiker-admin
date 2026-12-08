import { describe, expect, it } from "vitest";
import {
  ValidationError,
  isSafeExternalHttpsUrl,
  optionalBoundedInt,
  parseWibToUtcIso,
  sanitizePostgrestSearch,
} from "@/lib/validation";

describe("sanitizePostgrestSearch", () => {
  it("strips PostgREST filter delimiters and LIKE wildcards", () => {
    expect(sanitizePostgrestSearch("cat,is_flagged.eq.true(%_*\\)")).toBe("catisflagged.eq.true");
  });

  it("collapses whitespace and caps length", () => {
    expect(sanitizePostgrestSearch("  hello    world  ", 8)).toBe("hello wo");
    expect(sanitizePostgrestSearch("a".repeat(150)).length).toBe(100);
  });

  it("returns empty string on punctuation-only or blank inputs", () => {
    expect(sanitizePostgrestSearch(",()\\*%_")).toBe("");
    expect(sanitizePostgrestSearch("   ")).toBe("");
  });
});

describe("isSafeExternalHttpsUrl", () => {
  it("accepts public HTTPS URLs", () => {
    expect(isSafeExternalHttpsUrl("https://api.openai.com/v1")).toBe(true);
    expect(isSafeExternalHttpsUrl("https://openrouter.ai/api/v1")).toBe(true);
  });

  it("rejects non-HTTPS, credentials, localhost, metadata, and private/loopback IPs", () => {
    const unsafe = [
      "http://api.openai.com",
      "https://localhost/v1",
      "https://sub.localhost/v1",
      "https://service.internal/v1",
      "https://printer.local/v1",
      "https://127.0.0.1/v1",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.1",
      "https://172.16.0.1",
      "https://192.168.1.1",
      "https://100.64.0.1",
      "https://0.0.0.0",
      "https://[::1]/",
      "https://[::]/",
      "https://[fc00::1]/",
      "https://[fe80::1]/",
      "https://[::ffff:127.0.0.1]/",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://user:pass@example.com",
      "not-a-url",
    ];
    for (const url of unsafe) {
      expect(isSafeExternalHttpsUrl(url), url).toBe(false);
    }
  });
});

describe("parseWibToUtcIso", () => {
  it("returns null for empty or whitespace inputs", () => {
    expect(parseWibToUtcIso(null)).toBeNull();
    expect(parseWibToUtcIso("")).toBeNull();
    expect(parseWibToUtcIso("   ")).toBeNull();
  });

  it("parses datetime-local without seconds as WIB (+07:00)", () => {
    expect(parseWibToUtcIso("2026-09-01T07:00")).toBe("2026-09-01T00:00:00.000Z");
  });

  it("parses datetime-local with seconds as WIB (+07:00)", () => {
    expect(parseWibToUtcIso("2026-09-01T07:00:30")).toBe("2026-09-01T00:00:30.000Z");
  });

  it("parses date-only string as WIB midnight (+07:00)", () => {
    expect(parseWibToUtcIso("2026-09-01")).toBe("2026-08-31T17:00:00.000Z");
  });

  it("preserves explicit UTC Z or offset timestamps", () => {
    expect(parseWibToUtcIso("2026-09-01T00:00:00Z")).toBe("2026-09-01T00:00:00.000Z");
    expect(parseWibToUtcIso("2026-09-01T07:00:00+07:00")).toBe("2026-09-01T00:00:00.000Z");
  });

  it("throws ValidationError for malformed dates", () => {
    expect(() => parseWibToUtcIso("not-a-date")).toThrow(ValidationError);
  });
});

describe("optionalBoundedInt", () => {
  it("returns undefined for null or blank inputs instead of 0", () => {
    expect(optionalBoundedInt(null, 0, 100, "priority")).toBeUndefined();
    expect(optionalBoundedInt("", 0, 100, "priority")).toBeUndefined();
    expect(optionalBoundedInt("   ", 0, 100, "priority")).toBeUndefined();
  });

  it("parses valid integers within bounds", () => {
    expect(optionalBoundedInt("0", 0, 100, "priority")).toBe(0);
    expect(optionalBoundedInt("42", 0, 100, "priority")).toBe(42);
  });

  it("throws ValidationError for non-integers or out-of-range values", () => {
    expect(() => optionalBoundedInt("abc", 0, 100, "priority")).toThrow(ValidationError);
    expect(() => optionalBoundedInt("1.5", 0, 100, "priority")).toThrow(ValidationError);
    expect(() => optionalBoundedInt("-1", 0, 100, "priority")).toThrow(ValidationError);
    expect(() => optionalBoundedInt("101", 0, 100, "priority")).toThrow(ValidationError);
  });
});

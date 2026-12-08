import { z } from "zod";

export type ActionState = { success: boolean; message: string };

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class ActionInternalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionInternalError";
  }
}

export const uuidSchema = z.string().uuid();
export const presetSlugSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/i);
export const reasonSchema = z.string().max(500);

/**
 * Strips PostgREST logic-tree delimiters and LIKE wildcards so user-supplied
 * search terms cannot inject filter predicates or cause query parse errors.
 */
export function sanitizePostgrestSearch(raw: string, maxLength = 100): string {
  return raw
    .replace(/[,()\\*%_]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

function isBlockedIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const octets = m.slice(1).map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIpv6(host: string): boolean {
  if (!host.includes(":")) return false;
  if (host === "::" || host === "::1") return true;
  if (host.startsWith("::ffff:") || host.startsWith("0:0:0:0:0:ffff:")) return true;

  const firstSegment = host.split(":")[0];
  if (firstSegment) {
    const firstHextet = parseInt(firstSegment, 16);
    if (!Number.isNaN(firstHextet)) {
      // fc00::/7 (unique local addresses)
      if ((firstHextet & 0xfe00) === 0xfc00) return true;
      // fe80::/10 (link-local addresses)
      if ((firstHextet & 0xffc0) === 0xfe80) return true;
      // ff00::/8 (multicast)
      if ((firstHextet & 0xff00) === 0xff00) return true;
    }
  }
  return false;
}

/**
 * Business rule: Edge Functions forward upstream LLM `api_key` credentials to
 * `base_url`, so untrusted, non-HTTPS, credentialed, or private/link-local
 * URLs risk SSRF and credential exfiltration.
 */
export function isSafeExternalHttpsUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }

  if (u.protocol !== "https:") return false;
  if (u.username !== "" || u.password !== "") return false;

  let host = u.hostname.toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }
  host = host.replace(/\.+$/, "");
  if (!host || host.includes("%")) return false;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return false;
  }

  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return false;
  if (isBlockedIpv4(host) || isBlockedIpv6(host)) return false;

  return true;
}

/**
 * Parses a WIB (`+07:00`) datetime-local/date string or explicit-offset ISO
 * timestamp into a canonical UTC ISO-8601 string.
 */
export function parseWibToUtcIso(input: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  let isoCandidate: string;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    isoCandidate = `${trimmed}:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(trimmed)) {
    isoCandidate = `${trimmed}+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    isoCandidate = `${trimmed}T00:00:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    isoCandidate = trimmed;
  } else {
    throw new ValidationError("Format tanggal tidak valid");
  }

  const d = new Date(isoCandidate);
  if (Number.isNaN(d.getTime())) {
    throw new ValidationError("Format tanggal tidak valid");
  }
  return d.toISOString();
}

export function optionalBoundedInt(
  raw: FormDataEntryValue | null,
  min: number,
  max: number,
  fieldName: string,
): number | undefined {
  if (raw == null) return undefined;
  const trimmed = String(raw).trim();
  if (trimmed === "") return undefined;

  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`Invalid ${fieldName}`);
  }
  return n;
}

export function parseUuidOrThrow(raw: FormDataEntryValue | null): string {
  const id = String(raw ?? "").trim();
  if (!id) throw new ValidationError("Missing id");
  if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid id");
  return id;
}

export function parseOptionalReason(raw: FormDataEntryValue | null): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;
  if (!reasonSchema.safeParse(trimmed).success) {
    throw new ValidationError("Alasan maksimal 500 karakter");
  }
  return trimmed;
}

export function handleActionError(e: unknown, logPrefix: string, fallbackMessage: string): ActionState {
  if (e instanceof ValidationError || e instanceof ActionInternalError) {
    return { success: false, message: e.message };
  }
  if (e instanceof Error && (e.message.startsWith("Unauthorized") || e.message.startsWith("Forbidden"))) {
    return { success: false, message: e.message };
  }
  console.error(logPrefix, e instanceof Error ? e.message : e);
  return { success: false, message: fallbackMessage };
}

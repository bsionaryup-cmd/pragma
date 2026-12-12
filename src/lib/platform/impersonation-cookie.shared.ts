/**
 * Edge-safe impersonation cookie HMAC helpers (usable from proxy/middleware).
 * Keep free of `server-only`, `next/headers`, and Prisma.
 */

import { createHmac, timingSafeEqual } from "crypto";

export const PLATFORM_IMPERSONATION_COOKIE_NAME =
  "pragma_platform_impersonation";

export function resolveImpersonationSigningSecret(): string | null {
  const secret =
    process.env.PLATFORM_IMPERSONATION_SECRET?.trim() ||
    process.env.CLERK_SECRET_KEY?.trim();
  return secret || null;
}

function signSessionId(sessionId: string, secret: string): string {
  return createHmac("sha256", secret).update(sessionId).digest("hex");
}

export function createImpersonationCookieValue(
  sessionId: string,
  secret = resolveImpersonationSigningSecret(),
): string {
  if (!secret) {
    throw new Error(
      "PLATFORM_IMPERSONATION_SECRET or CLERK_SECRET_KEY required",
    );
  }
  return `${sessionId}.${signSessionId(sessionId, secret)}`;
}

export function parseImpersonationCookieValue(
  value: string | undefined,
  secret = resolveImpersonationSigningSecret(),
): string | null {
  if (!value || !secret) return null;
  const [sessionId, signature] = value.split(".");
  if (!sessionId || !signature) return null;

  const expected = signSessionId(sessionId, secret);
  try {
    const a = Buffer.from(signature, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  return sessionId;
}

/** True when the request carries a cryptographically valid impersonation cookie. */
export function requestHasValidImpersonationCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  const name = PLATFORM_IMPERSONATION_COOKIE_NAME;
  const parts = cookieHeader.split(";").map((part) => part.trim());
  for (const part of parts) {
    if (!part.startsWith(`${name}=`)) continue;
    const raw = part.slice(name.length + 1);
    return Boolean(parseImpersonationCookieValue(raw));
  }
  return false;
}

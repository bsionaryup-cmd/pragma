import "server-only";

import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import {
  PLATFORM_IMPERSONATION_TTL_MS,
} from "@/lib/platform/constants";
import {
  PLATFORM_IMPERSONATION_COOKIE_NAME,
  createImpersonationCookieValue,
  parseImpersonationCookieValue,
} from "@/lib/platform/impersonation-cookie.shared";

export {
  createImpersonationCookieValue,
  parseImpersonationCookieValue,
} from "@/lib/platform/impersonation-cookie.shared";

/** @deprecated Prefer PLATFORM_IMPERSONATION_COOKIE_NAME from shared module */
export const PLATFORM_IMPERSONATION_COOKIE = PLATFORM_IMPERSONATION_COOKIE_NAME;

export async function readImpersonationSessionIdFromCookies(): Promise<
  string | null
> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(PLATFORM_IMPERSONATION_COOKIE_NAME)?.value;
  return parseImpersonationCookieValue(raw);
}

function impersonationCookieMaxAgeSeconds(): number {
  return Math.floor(
    Number(
      process.env.PLATFORM_IMPERSONATION_TTL_MS ?? PLATFORM_IMPERSONATION_TTL_MS,
    ) / 1000,
  );
}

/** Preferred App Router API: set cookie on the response object. */
export function applyImpersonationCookie(
  response: NextResponse,
  sessionId: string,
): void {
  const secure =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";
  response.cookies.set({
    name: PLATFORM_IMPERSONATION_COOKIE_NAME,
    value: createImpersonationCookieValue(sessionId),
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: impersonationCookieMaxAgeSeconds(),
  });
}

export function clearImpersonationCookie(response: NextResponse): void {
  const secure =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";
  response.cookies.set({
    name: PLATFORM_IMPERSONATION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: 0,
  });
}

/** @deprecated Prefer applyImpersonationCookie(response, sessionId) */
export function buildImpersonationSetCookieHeader(sessionId: string): string {
  const value = createImpersonationCookieValue(sessionId);
  const maxAge = impersonationCookieMaxAgeSeconds();
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${PLATFORM_IMPERSONATION_COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

/** @deprecated Prefer clearImpersonationCookie(response) */
export function buildImpersonationClearCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${PLATFORM_IMPERSONATION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

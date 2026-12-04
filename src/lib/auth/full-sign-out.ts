"use client";

import { APP_SIGNED_OUT_LOGIN_PATH } from "@/lib/auth/auth-paths";
import { clientUatExpireTargets } from "@/lib/auth/clerk-incomplete-session-bridge";
import { collectAuthResidueCookieNames } from "@/lib/auth/session-presence";

type SignOutFn = (opts?: { redirectUrl?: string }) => Promise<unknown>;

/**
 * Expire residual Clerk cookies readable from `document.cookie` after logout.
 * HttpOnly `__session` is owned by Clerk `signOut`; this clears UAT / client residue
 * that otherwise resurfaces as "Ya hay una sesión en este navegador".
 */
export function expireClientUatCookiesInBrowser(): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:";
  const hostname = window.location.hostname;
  const names = new Set(collectAuthResidueCookieNames(document.cookie));

  const expire = (name: string, domain?: string) => {
    const parts = [
      `${name}=`,
      "Path=/",
      "Max-Age=0",
      "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
      "SameSite=Lax",
    ];
    if (secure) parts.push("Secure");
    if (domain) parts.push(`Domain=${domain}`);
    document.cookie = parts.join("; ");
  };

  for (const name of names) {
    expire(name);
  }
  for (const target of clientUatExpireTargets(hostname)) {
    if (!target.domain) continue;
    for (const name of names) {
      expire(name, target.domain);
    }
  }
}

export async function performFullSignOut(
  signOut: SignOutFn,
  redirectUrl: string = APP_SIGNED_OUT_LOGIN_PATH,
): Promise<void> {
  // Clear residue before and after so settle-bridge / login banner cannot revive.
  expireClientUatCookiesInBrowser();
  try {
    await signOut({ redirectUrl });
  } finally {
    expireClientUatCookiesInBrowser();
  }
}

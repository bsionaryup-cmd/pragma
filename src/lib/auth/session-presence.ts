/**
 * Pure session-presence helpers (unit-testable, no React).
 * Keepalive must refresh even when the tab is backgrounded so short JWTs
 * do not expire while the browser stays open.
 */

/** Refresh before typical short session JWT (~60s) expires. */
export const CLERK_SESSION_KEEP_ALIVE_MS = 45_000;

/** Always refresh — background tabs must not let the JWT die. */
export function shouldRefreshClerkSessionWhileDocumentHidden(): boolean {
  return true;
}

/**
 * After explicit logout (`?signed_out=1` → clearStaleSession), never show the
 * "already signed in" banner even if Clerk client briefly still reports signed-in.
 */
export function shouldShowExistingBrowserSessionBanner(input: {
  serverSessionActive: boolean;
  isSignedIn: boolean;
  clearStaleSession: boolean;
}): boolean {
  if (input.clearStaleSession) return false;
  return input.serverSessionActive || input.isSignedIn;
}

/** Cookie names safe to expire from document.cookie after logout. */
export function collectAuthResidueCookieNames(cookieHeader: string): string[] {
  const names = new Set<string>(["__client_uat"]);
  for (const part of cookieHeader.split(";")) {
    const name = part.trim().split("=")[0]?.trim();
    if (!name) continue;
    if (
      name === "__client_uat" ||
      name.startsWith("__client_uat_") ||
      name.startsWith("__session") ||
      name.startsWith("__clerk") ||
      name === "clerk_active_context"
    ) {
      names.add(name);
    }
  }
  return [...names];
}

"use client";

import { useAuth, useClerk } from "@clerk/nextjs";
import { useEffect, useRef } from "react";
import {
  CLERK_SESSION_KEEP_ALIVE_MS,
  shouldRefreshClerkSessionWhileDocumentHidden,
} from "@/lib/auth/session-presence";

/**
 * Keeps the Clerk session cookie (`__session`) fresh while the browser stays open.
 * Without this, short JWTs expire, middleware triggers a handshake against the
 * broken custom FAPI host, cookies get wiped (`Expires=1970`), and it looks like
 * the system logged the user out.
 *
 * Refreshes even when the tab is hidden so backgrounding does not kill the session.
 * Does not call `signOut`. Logout remains explicit (UI / SignOutButton only).
 */
export function ClerkSessionKeepAlive() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { session } = useClerk();
  const inFlight = useRef(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    const refresh = async () => {
      if (inFlight.current) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden" &&
        !shouldRefreshClerkSessionWhileDocumentHidden()
      ) {
        return;
      }
      inFlight.current = true;
      try {
        const token = await getToken({ skipCache: true }).catch(() => null);
        await session?.touch?.().catch(() => null);
        if (token) {
          await fetch("/api/auth/establish-session", {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token }),
          }).catch(() => null);
        }
      } finally {
        inFlight.current = false;
      }
    };

    void refresh();
    const intervalId = window.setInterval(() => {
      void refresh();
    }, CLERK_SESSION_KEEP_ALIVE_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onFocus = () => {
      void refresh();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [getToken, isLoaded, isSignedIn, session]);

  return null;
}

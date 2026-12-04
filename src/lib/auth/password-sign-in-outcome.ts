import { incompleteSignInStatusMessage } from "@/lib/clerk-auth-errors";

export type PasswordSignInOutcome =
  | { action: "finalize" }
  | { action: "verification"; reason: "client_trust" | "second_factor" }
  | { action: "error"; message: string };

/**
 * Map Clerk SignInFuture status after a successful `password()` call
 * (no API error) to the next UI action.
 */
export function resolvePasswordSignInOutcome(
  status: string | null | undefined,
): PasswordSignInOutcome {
  if (status === "complete") {
    return { action: "finalize" };
  }
  if (status === "needs_client_trust") {
    return { action: "verification", reason: "client_trust" };
  }
  if (status === "needs_second_factor") {
    return { action: "verification", reason: "second_factor" };
  }
  if (status === "needs_new_password") {
    return {
      action: "error",
      message: "Debes restablecer tu contraseña antes de continuar.",
    };
  }
  return {
    action: "error",
    message: incompleteSignInStatusMessage(status),
  };
}

/** True when Clerk is asking for a post-password security step (not a bad password). */
export function isPasswordAcceptedPendingVerification(
  status: string | null | undefined,
): boolean {
  return status === "needs_client_trust" || status === "needs_second_factor";
}

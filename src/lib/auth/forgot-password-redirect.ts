import { APP_LOGIN_PATH, APP_POST_LOGIN_PATH } from "@/lib/auth/auth-paths";
import { sanitizeAuthRedirectPath } from "@/lib/auth/verification-flow";

/**
 * After a successful password reset, land on `/post-login` so the server
 * routes Owner → owner-dashboard and tenants → panel/billing.
 * Ignore auth-surface `next` values that would loop.
 */
export function resolveForgotPasswordRedirectPath(
  next: string | null | undefined,
): string {
  const sanitized = sanitizeAuthRedirectPath(next, APP_POST_LOGIN_PATH);
  if (
    sanitized === APP_LOGIN_PATH ||
    sanitized.startsWith(`${APP_LOGIN_PATH}?`) ||
    sanitized.startsWith("/forgot-password") ||
    sanitized.startsWith("/sign-in") ||
    sanitized.startsWith("/owner-login")
  ) {
    return APP_POST_LOGIN_PATH;
  }
  return sanitized;
}

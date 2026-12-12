import { NextResponse } from "next/server";
import { OWNER_DASHBOARD_PATH } from "@/lib/platform/constants";
import { requirePlatformOwnerUser } from "@/lib/platform/require-platform-owner";
import { applyImpersonationCookie } from "@/lib/platform/impersonation-cookie";
import { sanitizeInternalNextPath } from "@/lib/platform/safe-internal-path";
import { startTenantImpersonation } from "@/services/platform/tenant-impersonation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Browser-friendly Owner → tenant entry: start impersonation, set cookie,
 * redirect through the continue bridge into a tenant module (e.g. Web Builder).
 */
export async function GET(request: Request, context: RouteContext) {
  const url = new URL(request.url);
  try {
    const user = await requirePlatformOwnerUser();
    const { id } = await context.params;
    const next = sanitizeInternalNextPath(
      url.searchParams.get("next"),
      "/panel",
    );

    const result = await startTenantImpersonation(user, id);
    const continueUrl = new URL("/auth/impersonation/continue", url.origin);
    continueUrl.searchParams.set("next", next);

    const response = NextResponse.redirect(continueUrl);
    applyImpersonationCookie(response, result.sessionId);
    return response;
  } catch (error) {
    const message =
      error instanceof Error && error.message.trim()
        ? error.message
        : "impersonation_failed";
    const fail = new URL(OWNER_DASHBOARD_PATH, url.origin);
    fail.searchParams.set("impersonation_error", message.slice(0, 180));
    return NextResponse.redirect(fail);
  }
}

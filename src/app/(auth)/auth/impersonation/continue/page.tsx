import { redirect } from "next/navigation";
import { requireDbUser } from "@/lib/auth";
import { OWNER_DASHBOARD_PATH } from "@/lib/platform/constants";
import { readImpersonationSessionIdFromCookies } from "@/lib/platform/impersonation-cookie";
import { isSuperAdminOwner } from "@/lib/platform/platform-owner";
import { sanitizeInternalNextPath } from "@/lib/platform/safe-internal-path";
import { buildTenantContext } from "@/lib/platform/tenant-context";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Bridge after Owner "Impersonar": verify the HttpOnly impersonation cookie
 * before entering a tenant route so a missing cookie cannot open the Owner's
 * own tenant PMS.
 */
export default async function ImpersonationContinuePage({
  searchParams,
}: PageProps) {
  const user = await requireDbUser();
  if (!isSuperAdminOwner(user)) {
    redirect("/unauthorized");
  }

  const sessionId = await readImpersonationSessionIdFromCookies();
  if (!sessionId) {
    redirect(
      `${OWNER_DASHBOARD_PATH}?impersonation_error=${encodeURIComponent("cookie_missing")}`,
    );
  }

  const ctx = await buildTenantContext(user);
  if (!ctx.isImpersonating || !ctx.organizationId) {
    redirect(
      `${OWNER_DASHBOARD_PATH}?impersonation_error=${encodeURIComponent("session_inactive")}`,
    );
  }

  const params = (await searchParams) ?? {};
  const rawNext = params.next;
  const nextValue = Array.isArray(rawNext) ? rawNext[0] : rawNext;
  const next = sanitizeInternalNextPath(nextValue, "/panel");
  const sep = next.includes("?") ? "&" : "?";
  redirect(`${next}${sep}impersonating=1`);
}

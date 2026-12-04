/** Client-safe platform constants (no Prisma / server imports). */
export const PLATFORM_OWNER_EMAIL =
  process.env.NEXT_PUBLIC_PLATFORM_OWNER_EMAIL?.trim().toLowerCase() ||
  "bsionaryup@gmail.com";

export const OWNER_DASHBOARD_PATH = "/owner-dashboard";
/** Unified login (was /owner-login). */
export const OWNER_LOGIN_PATH = "/login";

/**
 * Pilot PMS tenant (URBA Nova Loft / urbanovaloft).
 * Used by ops/scripts and web-builder isolation — not as a global Owner nav entry.
 */
export const PILOT_PMS_ORGANIZATION_ID = "cmplxfg0a000105jrs0gqtwyc";

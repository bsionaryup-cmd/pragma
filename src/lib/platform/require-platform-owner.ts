import { auth } from "@clerk/nextjs/server";
import type { User } from "@prisma/client";
import { currentDbUser } from "@/lib/auth";
import { isSuperAdminOwner } from "@/lib/platform/platform-owner";
import {
  PlatformOwnerForbiddenError,
  PlatformOwnerUnauthorizedError,
} from "@/lib/platform/platform-owner-api-errors";
import {
  ensurePlatformOwnerTenancy,
  getUserByClerkId,
} from "@/services/users/user.service";

export {
  PlatformOwnerForbiddenError,
  PlatformOwnerUnauthorizedError,
  platformOwnerErrorResponse,
} from "@/lib/platform/platform-owner-api-errors";

/**
 * Owner APIs must not call requireDbUser() (it redirects to /login).
 * Resolve the DB user from the Clerk session, heal Owner identity, then
 * enforce platform role — same gates as the Owner Dashboard RSC path.
 */
export async function requirePlatformOwnerUser(): Promise<User> {
  const { userId } = await auth();
  if (!userId) {
    throw new PlatformOwnerUnauthorizedError();
  }

  let user = await currentDbUser();

  if (!user) {
    const raw = await getUserByClerkId(userId);
    if (!raw?.isActive) {
      throw new PlatformOwnerUnauthorizedError();
    }
    user = raw;
  }

  user = await ensurePlatformOwnerTenancy(user);

  if (!isSuperAdminOwner(user)) {
    throw new PlatformOwnerForbiddenError();
  }
  return user;
}

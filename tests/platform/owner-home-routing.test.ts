import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PlatformRole } from "@prisma/client";
import { isSuperAdminOwner } from "@/lib/platform/platform-owner";
import { resolvePlatformRoleForEmail } from "@/lib/platform/resolve-platform-role";
import { OWNER_DASHBOARD_PATH } from "@/lib/platform/constants";

describe("platform owner home routing", () => {
  it("maps canonical owner email to SUPER_ADMIN_OWNER role", () => {
    assert.equal(
      resolvePlatformRoleForEmail("bsionaryup@gmail.com"),
      PlatformRole.SUPER_ADMIN_OWNER,
    );
    assert.equal(resolvePlatformRoleForEmail("tenant@hotel.com"), PlatformRole.NONE);
  });

  it("recognizes SUPER_ADMIN_OWNER + canonical email", () => {
    assert.equal(
      isSuperAdminOwner({
        email: "bsionaryup@gmail.com",
        platformRole: PlatformRole.SUPER_ADMIN_OWNER,
      }),
      true,
    );
    assert.equal(
      isSuperAdminOwner({
        email: "admin@hotel.com",
        platformRole: PlatformRole.NONE,
      }),
      false,
    );
    assert.equal(
      isSuperAdminOwner({
        email: "bsionaryup@gmail.com",
        platformRole: PlatformRole.NONE,
      }),
      false,
    );
  });

  it("role-definitions home path for owner is /owner-dashboard", () => {
    const source = readFileSync(
      join(process.cwd(), "src/lib/auth/role-definitions.server.ts"),
      "utf8",
    );
    assert.match(source, /if \(isSuperAdminOwner\(user\)\)/);
    assert.match(source, new RegExp(`return ${OWNER_DASHBOARD_PATH.replace("/", "\\/")}|OWNER_DASHBOARD_PATH`));
  });
});

describe("owner escape hatch wiring", () => {
  it("heals owner identity inside requireDbUser", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/auth.ts"), "utf8");
    assert.match(source, /ensurePlatformOwnerTenancy/);
  });

  it("ensurePlatformOwnerTenancy restores SUPER_ADMIN_OWNER, ADMIN RBAC, and clears tenant org", () => {
    const source = readFileSync(
      join(process.cwd(), "src/services/users/user.service.ts"),
      "utf8",
    );
    assert.match(source, /platformRole:\s*desiredRole/);
    assert.match(source, /organizationId:\s*null/);
    assert.match(source, /isAccountOwner:\s*false/);
    assert.match(source, /role:\s*"ADMIN"/);
    assert.match(source, /user\.role !== "ADMIN"/);
  });

  it("PMS sidebar menu exposes Owner Dashboard for platform owners", () => {
    const menu = readFileSync(
      join(process.cwd(), "src/components/layout/sidebar-user-menu.tsx"),
      "utf8",
    );
    const layout = readFileSync(
      join(process.cwd(), "src/app/(dashboard)/layout.tsx"),
      "utf8",
    );
    assert.match(menu, /OWNER_DASHBOARD_PATH/);
    assert.match(menu, /isPlatformOwner/);
    assert.match(menu, /Owner Dashboard/);
    assert.match(layout, /isPlatformOwner:\s*isSuperAdminOwner\(user\)/);
  });
});
